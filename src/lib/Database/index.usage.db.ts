/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Pool } from "mysql2/promise";

/**
 * Portable index audit for the MySQL family (MySQL, Percona, MariaDB, TiDB, Aurora, Vitess-less
 * MySQL-compatible services).
 *
 * The original implementation joined `performance_schema.table_io_waits_summary_by_index_usage`
 * directly. That table does not exist on TiDB (and is missing when MySQL runs with
 * `performance_schema=OFF`), so the whole check failed with:
 *
 *   Table 'performance_schema.table_io_waits_summary_by_index_usage' doesn't exist
 *
 * Here every statistics source is probed with a real column list and the first one the server can
 * actually serve is used:
 *
 *   1. performance_schema.table_io_waits_summary_by_index_usage   MySQL 5.6+, MariaDB with P_S
 *   2. information_schema.CLUSTER_TIDB_INDEX_USAGE                TiDB v8.0+ (all nodes)
 *   3. information_schema.TIDB_INDEX_USAGE                        TiDB v8.0+ (this node)
 *   4. information_schema.INDEX_STATISTICS                        MariaDB (userstat=ON)
 *
 * With no source at all it degrades to a **structural** analysis that needs no statistics: indexes
 * fully covered by a longer index on the same table are reported as redundant. That works on every
 * MySQL-compatible server, including TiDB releases older than 8.0.
 *
 * Guarantees: never throws out of `reportIndexUsage`, every query is time-boxed, the report is
 * advisory (nothing is dropped), and usage is never claimed when the statistics source is empty.
 */

export type IndexUsageProvider =
  | "performance_schema"
  | "tidb_cluster_index_usage"
  | "tidb_index_usage"
  | "mariadb_userstat";

export type IndexAuditStatus = "reported" | "no_data" | "unsupported";

export interface SchemaIndex {
  tableName: string;
  indexName: string;
  unique: boolean;
  indexType: string;
  columns: string[];
}

export interface IndexUsageCounter {
  tableName: string;
  indexName: string;
  usageCount: number;
  lastAccessedAt: Date | null;
}

export interface UnusedIndex extends SchemaIndex {
  usageCount: number;
  lastAccessedAt: Date | null;
}

export interface RedundantIndex {
  tableName: string;
  indexName: string;
  coveredBy: string;
  columns: string[];
}

export interface IndexAudit {
  server: string;
  provider: IndexUsageProvider | null;
  providerLabel: string;
  status: IndexAuditStatus;
  indexes: SchemaIndex[];
  usage: IndexUsageCounter[];
  unused: UnusedIndex[];
  redundant: RedundantIndex[];
  notes: string[];
}

/** Keeps a hung metadata query from blocking application boot. */
const QUERY_TIMEOUT_MS = 10_000;

/** Counter windows shorter than this are probably a recent restart, not real usage. */
const MIN_STATS_WINDOW_SECONDS = 3_600;

/** Protect the log from schemas with hundreds of indexes. */
const MAX_LINES_PER_SECTION = 20;

const DISABLED_VALUES = new Set(["off", "false", "0", "no"]);

/** Probe order. `CLUSTER_` precedes the node view so a multi-node TiDB reports every node. */
const PROVIDER_ORDER: IndexUsageProvider[] = [
  "performance_schema",
  "tidb_cluster_index_usage",
  "tidb_index_usage",
  "mariadb_userstat",
];

/** The exact column set each provider's query depends on. Used to probe support for real. */
const PROVIDER_PROBES: Record<IndexUsageProvider, string> = {
  performance_schema:
    "SELECT OBJECT_SCHEMA, OBJECT_NAME, INDEX_NAME, COUNT_STAR FROM performance_schema.table_io_waits_summary_by_index_usage LIMIT 0",
  tidb_cluster_index_usage:
    "SELECT TABLE_SCHEMA, TABLE_NAME, INDEX_NAME, QUERY_TOTAL, LAST_ACCESS_TIME FROM information_schema.CLUSTER_TIDB_INDEX_USAGE LIMIT 0",
  tidb_index_usage:
    "SELECT TABLE_SCHEMA, TABLE_NAME, INDEX_NAME, QUERY_TOTAL, LAST_ACCESS_TIME FROM information_schema.TIDB_INDEX_USAGE LIMIT 0",
  mariadb_userstat:
    "SELECT TABLE_SCHEMA, TABLE_NAME, INDEX_NAME, ROWS_READ FROM information_schema.INDEX_STATISTICS LIMIT 0",
};

const PROVIDER_LABELS: Record<IndexUsageProvider, string> = {
  performance_schema: "performance_schema.table_io_waits_summary_by_index_usage",
  tidb_cluster_index_usage: "information_schema.CLUSTER_TIDB_INDEX_USAGE",
  tidb_index_usage: "information_schema.TIDB_INDEX_USAGE",
  mariadb_userstat: "information_schema.INDEX_STATISTICS (userstat)",
};

interface ProviderDetection {
  provider: IndexUsageProvider | null;
  label: string;
  server: string;
  notes: string[];
}

const providerCache = new WeakMap<Pool, Promise<ProviderDetection>>();

const indexKey = (tableName: string, indexName: string) =>
  `${tableName}\u0000${indexName}`;

function withTimeout<T>(work: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${QUERY_TIMEOUT_MS}ms`)),
      QUERY_TIMEOUT_MS,
    );
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/** Runs a statement only to prove the server supports it; missing table, column or privilege = false. */
async function canRun(pool: Pool, sql: string, what: string): Promise<boolean> {
  try {
    await withTimeout(pool.query(sql), what);
    return true;
  } catch {
    return false;
  }
}

async function readSingle(pool: Pool, sql: string, label: string): Promise<any | null> {
  try {
    const [rows] = await withTimeout(pool.query(sql), label);
    return (rows as any[])[0] ?? null;
  } catch {
    return null;
  }
}

async function readServer(pool: Pool): Promise<string> {
  const row = await readSingle(
    pool,
    "SELECT @@version AS version, @@version_comment AS comment",
    "server version",
  );
  if (!row) return "unknown";
  const comment = row.comment ? ` (${String(row.comment).slice(0, 60)})` : "";
  return `${row.version ?? "unknown"}${comment}`;
}

async function isTiDB(pool: Pool): Promise<boolean> {
  const row = await readSingle(pool, "SELECT @@version_comment AS comment", "server version");
  return /tidb/i.test(String(row?.comment ?? ""));
}

async function readUptimeSeconds(pool: Pool): Promise<number | null> {
  const row = await readSingle(pool, "SHOW GLOBAL STATUS LIKE 'Uptime'", "uptime");
  const value = Number(row?.Value);
  return Number.isFinite(value) ? value : null;
}

async function performanceSchemaEnabled(pool: Pool): Promise<boolean> {
  const row = await readSingle(pool, "SELECT @@performance_schema AS enabled", "p_s flag");
  // MariaDB can expose the table without exposing the variable; trust the table in that case.
  return row === null ? true : Number(row.enabled) !== 0;
}

async function userstatEnabled(pool: Pool): Promise<boolean> {
  const row = await readSingle(pool, "SHOW VARIABLES LIKE 'userstat'", "userstat flag");
  return row === null ? true : String(row.Value).toLowerCase() === "on";
}

/**
 * Picks the first usage source this server can really serve, with a note explaining its caveats.
 * Cached per pool so a long-running process probes once.
 */
async function detectProvider(pool: Pool): Promise<ProviderDetection> {
  const cached = providerCache.get(pool);
  if (cached) return cached;

  const detection = (async (): Promise<ProviderDetection> => {
    const server = await readServer(pool);
    const tidb = await isTiDB(pool);
    const notes: string[] = [];

    for (const provider of PROVIDER_ORDER) {
      if (!(await canRun(pool, PROVIDER_PROBES[provider], `${provider} probe`))) continue;

      if (provider === "performance_schema") {
        if (!(await performanceSchemaEnabled(pool))) {
          notes.push("performance_schema exists but is disabled, so its counters stay at zero");
          continue;
        }
        const uptime = await readUptimeSeconds(pool);
        if (uptime !== null && uptime < MIN_STATS_WINDOW_SECONDS) {
          notes.push(
            `server restarted ${Math.round(uptime / 60)} min ago, so counters cover only that window`,
          );
        }
        return { provider, label: PROVIDER_LABELS[provider], server, notes };
      }

      if (provider === "tidb_cluster_index_usage" || provider === "tidb_index_usage") {
        notes.push(
          "TiDB counters are in-memory and cleared on restart, lag by up to 5 min, and cover only nodes that served queries",
        );
        return { provider, label: PROVIDER_LABELS[provider], server, notes };
      }

      if (provider === "mariadb_userstat") {
        if (!(await userstatEnabled(pool))) {
          notes.push("information_schema.INDEX_STATISTICS is empty while userstat=OFF");
          return { provider: null, label: "none (MariaDB userstat disabled)", server, notes };
        }
        notes.push("MariaDB counters reset on server restart and on FLUSH INDEX_STATISTICS");
        return { provider, label: PROVIDER_LABELS[provider], server, notes };
      }
    }

    notes.push(
      tidb
        ? "this TiDB build exposes no index-usage statistics (TIDB_INDEX_USAGE needs v8.0+)"
        : "no index-usage statistics available (performance_schema disabled or unavailable)",
    );
    return { provider: null, label: "none", server, notes };
  })();

  providerCache.set(pool, detection);
  return detection;
}

/**
 * Reads the schema's indexes from `information_schema.statistics`, which exists on every
 * MySQL-compatible server. Functional indexes (MySQL 8) may have a NULL column name; those are kept
 * with an empty label and skipped by the redundancy analysis.
 */
async function readSchemaIndexes(pool: Pool): Promise<SchemaIndex[]> {
  const [rows] = await withTimeout(
    pool.query(
      `SELECT TABLE_NAME AS table_name,
              INDEX_NAME AS index_name,
              NON_UNIQUE AS non_unique,
              INDEX_TYPE AS index_type,
              COLUMN_NAME AS column_name,
              SEQ_IN_INDEX AS seq_in_index
       FROM information_schema.statistics
       WHERE TABLE_SCHEMA = DATABASE()
       ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`,
    ),
    "schema indexes",
  );

  const byKey = new Map<string, SchemaIndex>();
  for (const row of rows as any[]) {
    const tableName = String(row.table_name ?? "");
    const indexName = String(row.index_name ?? "");
    if (!tableName || !indexName) continue;

    const existing = byKey.get(indexKey(tableName, indexName));
    if (existing) {
      existing.columns.push(String(row.column_name ?? ""));
      continue;
    }
    byKey.set(indexKey(tableName, indexName), {
      tableName,
      indexName,
      unique: Number(row.non_unique) === 0,
      indexType: String(row.index_type ?? ""),
      columns: [String(row.column_name ?? "")],
    });
  }

  return Array.from(byKey.values());
}

async function readUsage(
  pool: Pool,
  provider: IndexUsageProvider,
): Promise<IndexUsageCounter[]> {
  const toCounter = (row: any): IndexUsageCounter => ({
    tableName: String(row.table_name ?? ""),
    indexName: String(row.index_name ?? ""),
    usageCount: Number(row.usage_count ?? 0),
    lastAccessedAt: row.last_access_time ? new Date(row.last_access_time) : null,
  });

  switch (provider) {
    case "performance_schema": {
      const [rows] = await withTimeout(
        pool.query(
          `SELECT OBJECT_NAME AS table_name,
                  INDEX_NAME AS index_name,
                  COUNT_STAR AS usage_count
           FROM performance_schema.table_io_waits_summary_by_index_usage
           WHERE OBJECT_SCHEMA = DATABASE()
             AND INDEX_NAME IS NOT NULL`,
        ),
        "performance_schema usage",
      );
      return (rows as any[]).map(toCounter);
    }
    case "tidb_cluster_index_usage": {
      const [rows] = await withTimeout(
        pool.query(
          `SELECT TABLE_NAME AS table_name,
                  INDEX_NAME AS index_name,
                  SUM(QUERY_TOTAL) AS usage_count,
                  MAX(LAST_ACCESS_TIME) AS last_access_time
           FROM information_schema.CLUSTER_TIDB_INDEX_USAGE
           WHERE TABLE_SCHEMA = DATABASE()
           GROUP BY TABLE_NAME, INDEX_NAME`,
        ),
        "cluster index usage",
      );
      return (rows as any[]).map(toCounter);
    }
    case "tidb_index_usage": {
      const [rows] = await withTimeout(
        pool.query(
          `SELECT TABLE_NAME AS table_name,
                  INDEX_NAME AS index_name,
                  QUERY_TOTAL AS usage_count,
                  LAST_ACCESS_TIME AS last_access_time
           FROM information_schema.TIDB_INDEX_USAGE
           WHERE TABLE_SCHEMA = DATABASE()`,
        ),
        "index usage",
      );
      return (rows as any[]).map(toCounter);
    }
    case "mariadb_userstat": {
      const [rows] = await withTimeout(
        pool.query(
          `SELECT TABLE_NAME AS table_name,
                  INDEX_NAME AS index_name,
                  ROWS_READ AS usage_count
           FROM information_schema.INDEX_STATISTICS
           WHERE TABLE_SCHEMA = DATABASE()`,
        ),
        "index statistics",
      );
      return (rows as any[]).map(toCounter);
    }
  }
}

/**
 * Reads usage from the preferred provider and falls back to any other supported one if the query
 * fails (for example a cluster view that requires a privilege this account does not have).
 */
async function readUsageWithFallback(
  pool: Pool,
  preferred: IndexUsageProvider,
): Promise<{ provider: IndexUsageProvider; usage: IndexUsageCounter[] }> {
  const order = [preferred, ...PROVIDER_ORDER.filter((p) => p !== preferred)];
  let lastError: unknown = null;

  for (const provider of order) {
    if (!(await canRun(pool, PROVIDER_PROBES[provider], `${provider} probe`))) continue;
    try {
      return { provider, usage: await readUsage(pool, provider) };
    } catch (err) {
      lastError = err;
    }
  }

  if (lastError) throw lastError;
  return { provider: preferred, usage: [] };
}

/**
 * Structural analysis: an index is redundant when another index on the same table starts with its
 * columns (identical column list = duplicate). A UNIQUE index is only redundant against another
 * UNIQUE index on exactly the same columns, because it also carries a constraint.
 */
export function findRedundantIndexes(indexes: SchemaIndex[]): RedundantIndex[] {
  const byTable = new Map<string, SchemaIndex[]>();
  for (const index of indexes) {
    const list = byTable.get(index.tableName) ?? [];
    list.push(index);
    byTable.set(index.tableName, list);
  }

  const redundant: RedundantIndex[] = [];

  for (const [tableName, tableIndexes] of byTable) {
    for (const candidate of tableIndexes) {
      if (candidate.indexName === "PRIMARY") continue;
      if (/FULLTEXT|SPATIAL/i.test(candidate.indexType)) continue;
      if (candidate.columns.length === 0 || candidate.columns.some((c) => !c)) continue;

      const covered = tableIndexes.find((other) => {
        if (other.indexName === candidate.indexName) return false;
        if (/FULLTEXT|SPATIAL/i.test(other.indexType)) return false;
        if (other.columns.length < candidate.columns.length) return false;

        const isPrefix = candidate.columns.every(
          (column, position) => other.columns[position] === column,
        );
        if (!isPrefix) return false;

        const sameColumns = other.columns.length === candidate.columns.length;

        // Dropping a UNIQUE index removes a constraint, so only an identical UNIQUE index covers it.
        if (candidate.unique && !(other.unique && sameColumns)) return false;

        // Exact duplicates: report one of the two (keep the alphabetically first as the survivor).
        if (sameColumns) return other.indexName < candidate.indexName;
        return true;
      });

      if (covered) {
        redundant.push({
          tableName,
          indexName: candidate.indexName,
          coveredBy: covered.indexName,
          columns: candidate.columns,
        });
      }
    }
  }

  return redundant;
}

function unusedFromUsage(
  indexes: SchemaIndex[],
  usage: IndexUsageCounter[],
): UnusedIndex[] {
  const counters = new Map<string, IndexUsageCounter>();
  for (const counter of usage) {
    counters.set(indexKey(counter.tableName, counter.indexName), counter);
  }

  return indexes
    .filter((index) => index.indexName !== "PRIMARY")
    .map((index) => {
      const counter = counters.get(indexKey(index.tableName, index.indexName));
      return {
        ...index,
        usageCount: counter?.usageCount ?? 0,
        lastAccessedAt: counter?.lastAccessedAt ?? null,
      };
    })
    .filter((index) => index.usageCount === 0);
}

/**
 * Collects the full audit without printing. Safe for scripts and admin routes: it picks whatever
 * source exists and reports `status: "unsupported"` instead of failing when none does.
 */
export async function auditIndexUsage(pool: Pool): Promise<IndexAudit> {
  const notes: string[] = [];
  const detection = await detectProvider(pool);
  notes.push(...detection.notes);

  const indexes = await readSchemaIndexes(pool);
  const redundant = findRedundantIndexes(indexes);

  if (!detection.provider) {
    return {
      server: detection.server,
      provider: null,
      providerLabel: detection.label,
      status: "unsupported",
      indexes,
      usage: [],
      unused: [],
      redundant,
      notes,
    };
  }

  const { provider, usage } = await readUsageWithFallback(pool, detection.provider);
  const providerLabel = PROVIDER_LABELS[provider];

  // No counters at all on a schema that has indexes means the source is empty, not that every index
  // is unused. Never turn that into a false "everything is unused" report.
  const status: IndexAuditStatus =
    usage.length === 0 && indexes.length > 0 ? "no_data" : "reported";

  if (status === "no_data") {
    notes.push(
      provider === "performance_schema"
        ? "performance_schema has no rows yet (instrumentation disabled, or the server just started)"
        : "no usage rows recorded yet; counters reset on restart and lag by up to 5 minutes",
    );
  }

  return {
    server: detection.server,
    provider,
    providerLabel,
    status,
    indexes,
    usage,
    unused: status === "reported" ? unusedFromUsage(indexes, usage) : [],
    redundant,
    notes,
  };
}

function logSection(title: string, entries: string[]): void {
  if (entries.length === 0) return;
  console.warn(`[INDEX - USAGE] ${title} (${entries.length})`);
  for (const entry of entries.slice(0, MAX_LINES_PER_SECTION)) {
    console.warn(`[INDEX - USAGE]   - ${entry}`);
  }
  if (entries.length > MAX_LINES_PER_SECTION) {
    console.warn(
      `[INDEX - USAGE]   ... and ${entries.length - MAX_LINES_PER_SECTION} more`,
    );
  }
}

/**
 * Boot-time audit. Swallows every error, so a database without statistics can never stop the app
 * from starting; `INDEX_USAGE_REPORT=off` disables it entirely.
 */
export async function reportIndexUsage(pool: Pool): Promise<void> {
  if (DISABLED_VALUES.has(String(process.env.INDEX_USAGE_REPORT ?? "").toLowerCase())) {
    console.log("[INDEX - USAGE] Skipped: INDEX_USAGE_REPORT is disabled.");
    return;
  }

  try {
    const audit = await auditIndexUsage(pool);

    console.log(`[INDEX - USAGE] Server: ${audit.server}`);
    console.log(`[INDEX - USAGE] Source: ${audit.providerLabel}`);
    console.log(
      `[INDEX - USAGE] ${audit.indexes.length} index(es) in schema, ${audit.usage.length} with usage data`,
    );
    for (const note of audit.notes) {
      console.log(`[INDEX - USAGE] Note: ${note}`);
    }

    if (audit.status === "reported") {
      logSection(
        "Indexes with zero recorded usage (advisory - confirm with EXPLAIN before dropping)",
        audit.unused.map((index) => {
          const last = index.lastAccessedAt
            ? `, last used ${index.lastAccessedAt.toISOString()}`
            : "";
          return `${index.tableName}.${index.indexName} (${index.columns.join(", ")}) -> 0 accesses${last}`;
        }),
      );
      if (audit.unused.length === 0) {
        console.log("[INDEX - USAGE] Every index has recorded usage.");
      }
    } else if (audit.status === "unsupported") {
      console.log(
        "[INDEX - USAGE] No index-usage statistics on this server; reporting structural analysis only.",
      );
    } else {
      console.log(
        "[INDEX - USAGE] Usage statistics are empty; not reporting unused indexes this run.",
      );
    }

    logSection(
      "Structurally redundant indexes (fully covered by a longer index on the same table)",
      audit.redundant.map(
        (index) =>
          `${index.tableName}.${index.indexName} (${index.columns.join(", ")}) is covered by ${index.coveredBy}`,
      ),
    );
    if (audit.redundant.length === 0) {
      console.log("[INDEX - USAGE] No structurally redundant indexes.");
    }
  } catch (err: any) {
    console.warn(
      "[INDEX - USAGE] Index audit skipped:",
      err?.code ? `${err.code} ${err.message}` : (err?.message ?? err),
    );
  }
}
