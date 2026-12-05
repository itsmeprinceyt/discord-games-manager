# TiDB — Keep in Mind (General Instructions)

> **Portable, project-agnostic rulebook for any codebase that talks to TiDB.**
> Nothing in this file belongs to one application: copy it into `src/assets/doc/` (or `docs/`)
> of the next project and point your AI assistant or a new teammate at it _before_ they write SQL.

---

## 0. How to use this file

**Humans:** read §3 (TL;DR) and §4 (verify the cluster). Skim the rest now, come back when you hit
something odd — every section is written to be read on its own.

**AI assistants:** treat §3 as hard rules and §4–§15 as the justification behind them. Before you
answer, ask whether the task touches any of:

1. parameter binding / `LIMIT` / `OFFSET` (§5)
2. collation, case sensitivity, unique keys, `LIKE` (§6)
3. column types, sizes, defaults (§7)
4. `FOREIGN KEY` / `ON DELETE CASCADE` (§8)
5. transactions, locking, batch writes (§9)
6. stored procedures, triggers, `FULLTEXT`, `SPATIAL`, `CHECK` (§10)
7. DDL / migrations / index bootstrap (§11)
8. pagination, `COUNT(*)`, sorting by expression, `EXPLAIN` (§12)
9. pool config, TLS, connection drops, cloud quotas (§13)
10. error handling and retries (§14)

If yes, apply the rule and say which one you applied. When a behaviour is **version-dependent**, do
not guess — ask for the output of the checks in §4 and say what would change the answer.

**Rules for editing this file:** keep it generic. No table names, no file paths, no incident
stories from a specific product — those belong in the project-specific companion file. If a fact is
true only for one deployment (a plan tier, a region, a version), mark it as such.

---

## 1. Mental model: what you are actually talking to

MySQL on a single box: one process, one storage engine, local transaction, cheap commits, collation
picked once by the server, cascades enforced, `LIMIT` coerced silently.

TiDB: a stateless **SQL layer** + **PD** (placement driver: metadata, TSO clock) + **TiKV** (data
sharded into regions, replicated by Raft). Consequences:

| Because of…               | You get…                                                                |
| ------------------------- | ----------------------------------------------------------------------- |
| Distributed 2PC commit    | every autocommit statement is its own transaction — loops are expensive |
| TSO timestamps            | global ordering, but commit latency above single-node MySQL             |
| Regions + coprocessor     | scans fan out; large `OFFSET`, `COUNT(*)`, `%like%` cost real work      |
| Online DDL                | `ALTER` does not block writes, but it is a real distributed job         |
| MySQL compatibility layer | most SQL works; a few things are parsed-but-ignored or absent           |

TiDB ships its **own defaults**, chosen for a distributed system: binary collation, integer-typed
`LIMIT` arguments, no procedures/triggers, `explicit_defaults_for_timestamp = ON`. A MySQL
application moved to TiDB usually breaks on one of four things: **wire types in parameters**,
**collation**, **cascade assumptions**, or **long/oversized transactions**.

---

## 2. Compatibility in one paragraph

TiDB implements the MySQL wire protocol and most of the SQL surface, so existing MySQL drivers,
ORMs and migration tools connect unchanged. It is _not_ MySQL: the storage engine is TiKV, the
optimizer is a different cost model, some syntax is accepted but has no effect (index hints,
`ALGORITHM=INSTANT`, descending indexes), and some features are simply not implemented. Treat
"compatible" as "will connect and mostly work", never as "identical semantics".

---

## 3. TL;DR rules

| #   | Rule                                                                                                                                                                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Never bind `LIMIT` / `OFFSET` as `?`.** Validate and inline them as integers. Node's `mysql2` sends JS numbers as `DOUBLE`, which TiDB rejects with `1210 Incorrect arguments to LIMIT`.  |
| 2   | **Know your collation.** TiDB's server default is `utf8mb4_bin` — case-**sensitive** — unlike MySQL 8's `utf8mb4_0900_ai_ci`. `=`, `LIKE`, `ORDER BY` and `UNIQUE` keys all change meaning. |
| 3   | **Declare collation in DDL** for every column whose case behaviour matters. Do not inherit the server default silently.                                                                     |
| 4   | **Foreign keys and cascades are version- and variable-dependent.** Check `@@foreign_key_checks`; never make correctness depend on `ON DELETE CASCADE`.                                      |
| 5   | **Every write is a distributed transaction.** Batch writes; do not loop autocommit per row.                                                                                                 |
| 6   | **Keep transactions short and small**: row ≤ 6 MiB, transaction ≤ 100 MB, and on TiDB Cloud Starter/Essential ≤ 30 minutes. Never hold one across an external API call or user interaction. |
| 7   | **Assume transient failures** (PD/TiKV timeout, busy region, write conflict, schema change). Retry idempotent work with backoff, outside the transaction.                                   |
| 8   | **Match `errno` / `sqlState`, never message text.** Many TiDB errors surface as generic `1105 (HY000)`.                                                                                     |
| 9   | **No stored procedures, functions, triggers, events, UDFs, `FULLTEXT`, `SPATIAL`.** Plan around them from day one.                                                                          |
| 10  | **Do not port MySQL tuning advice.** `optimizer_switch` is read-only, index hints are advisory, descending indexes are not built.                                                           |
| 11  | **`COUNT(*)` and deep `OFFSET` are scans.** Cache counts, cap pages, prefer keyset pagination.                                                                                              |
| 12  | **Cloud connections get recycled** (~30 min lifetime, 340 s idle on some public endpoints). The pool must tolerate `PROTOCOL_CONNECTION_LOST` / `ECONNRESET`.                               |
| 13  | **Use UTC everywhere.** `TIMESTAMP` magic is off (`explicit_defaults_for_timestamp = ON`) and the cluster timezone is usually UTC.                                                          |
| 14  | **No `GET_LOCK` / `RELEASE_LOCK` / `SKIP LOCKED`.** Lock with a `SELECT … FOR UPDATE` row or an external store.                                                                             |
| 15  | **`CHECK` constraints are parsed, not enforced** by default. Validate in the application.                                                                                                   |
| 16  | **Pagination, counts, search and reports are the usual hot spots.** Design them for a distributed scan from the start.                                                                      |

---

## 4. Verify the cluster before you trust anything

Run this on a new database, after every TiDB upgrade, and whenever an assumption starts failing.
Keep the output next to your `.env` — half the surprises below are answered by these lines.

```sql
-- identity and defaults
SELECT VERSION(), @@version_comment;
SELECT @@collation_server, @@collation_database, @@character_set_server;
SELECT @@sql_mode, @@time_zone, @@system_time_zone, @@autocommit;
SELECT @@tidb_txn_mode, @@foreign_key_checks, @@tidb_enable_check_constraint;

-- what the optimizer sees (index inventory)
SELECT table_name, index_name, GROUP_CONCAT(column_name ORDER BY seq_in_index) AS cols
FROM information_schema.statistics
WHERE table_schema = DATABASE()
GROUP BY table_name, index_name
ORDER BY table_name, index_name;

-- does this build support the function you plan to use?
SHOW BUILTINS LIKE 'GET_LOCK';

-- timezone sanity: stored values vs. what the server thinks now is
SELECT NOW(), UTC_TIMESTAMP(), @@time_zone;
```

Record: TiDB version, plan tier (Starter / Essential / Dedicated / self-hosted), region, and the
output above. Every "it depends" in this document resolves against those four facts.

---

## 5. Parameters and wire types — the #1 gotcha

### 5.1 `LIMIT ?` / `OFFSET ?`

Symptom:

```
code: 'ER_WRONG_ARGUMENTS', errno: 1210, sqlState: 'HY000'
sqlMessage: 'Incorrect arguments to LIMIT'
```

Cause: `mysql2`'s `execute()` (server-side prepared statements) encodes **every JavaScript
`number` as `MYSQL_TYPE_DOUBLE`**. MySQL coerces that into `LIMIT`; TiDB requires an **integer**
datum and raises 1210. The query text looks perfectly fine — the _wire type_ is wrong.

Fix: validate and inline.

```ts
// Bad on TiDB — binds DOUBLE:
(`... ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);

// Good — literal, validated integers:
const safeLimit = Math.max(1, Math.trunc(Number(limit)) || 1);
const safeOffset = Math.max(0, Math.trunc((page - 1) * safeLimit) || 0);
(`... ORDER BY created_at DESC LIMIT ${safeLimit} OFFSET ${safeOffset}`,
  params);
```

Interpolation is only safe because the value is **derived from `parseInt` + clamping** — a number
by construction, where every `NaN` / negative / zero collapses to `1` / `0`. Never interpolate a raw
request value this way.

Notes:

- `query()` (text protocol) is **not** affected — the client-side escaper writes numbers as literals.
  The bug only appears with `execute()` + `?` in `LIMIT`/`OFFSET`.
- Newer `mysql2` (≥ 3.24) accepts typed parameters that send an integer wire type instead of
  `DOUBLE`. Try that before abandoning placeholders:

```ts
import { TypedParameter } from "mysql2";
(`... LIMIT ? OFFSET ?`,
  [...params, TypedParameter.BIGINT.unsigned(safeLimit)]);
```

- Do **not** "fix" this with `LIMIT CAST(? AS UNSIGNED)` or by switching the whole query to
  `query()`. Both hide the real problem and change the behaviour of the rest of the statement.
- Any pagination query copied from another project must be re-checked.

### 5.2 Other parameter rules

| Topic                  | Behaviour                                                                                                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `undefined` parameter  | `mysql2` throws `TypeError: Bind parameters must not contain undefined` before reaching the server. Coalesce (`?? null`) or drop the clause.                            |
| `NULL` inside `IN (?)` | Expand arrays explicitly; a single `NULL` bind is not `IS NULL`.                                                                                                        |
| `Date` objects         | Formatted using the client's `timezone` option (default `local`). The cluster is usually UTC — pass ISO-8601 UTC strings for comparisons and convert only at the edges. |
| Booleans               | Arrive as `1`/`0`. `TINYINT(1)` is not a boolean type.                                                                                                                  |
| Big integers           | `BIGINT` above 2^53 loses precision as a JS `number`; use `supportBigNumbers` + `bigNumberStrings`, or store ULID/UUID strings.                                         |
| `multipleStatements`   | Works, but only through `query()`, never `execute()`. Never enable it on a pool that serves user input (it is an SQL-injection amplifier).                              |
| Prepared statements    | Session-scoped; fine with a bounded pool. Keep `execute()` for `WHERE`/`SET` parameters.                                                                                |

### 5.3 Other drivers (same class of bug)

The problem is "driver sends a non-integer type where the server wants an integer", which is not
unique to Node:

- **Go `database/sql` + `go-sql-driver/mysql`**: pass `int`, not `float64`, into `LIMIT ?`.
- **Java JDBC**: use `setInt` / `setLong`, not `setBigDecimal` / `setDouble`.
- **Python `pymysql` / `mysqlclient`**: `%s` with a Python `int` is fine; `Decimal`/`float` is not.
- **Any ORM that builds pagination itself**: verify its generated SQL on TiDB. Many ORMs bind
  pagination and will hit 1210 as soon as you page past the first page.

---

## 6. Collation and case sensitivity — the silent behaviour change

|                          | MySQL 8 (typical)                       | TiDB (default)                                           |
| ------------------------ | --------------------------------------- | -------------------------------------------------------- |
| Default charset          | `utf8mb4`                               | `utf8mb4`                                                |
| Default collation        | `utf8mb4_0900_ai_ci` (case-insensitive) | **`utf8mb4_bin`** (case-sensitive)                       |
| `'ABC' = 'abc'`          | true                                    | **false**                                                |
| `LIKE '%abc%'`           | case-insensitive                        | **case-sensitive**                                       |
| `ORDER BY` on text       | language-aware                          | **binary order**                                         |
| `UNIQUE` on text         | `Card` and `card` collide               | **two distinct rows**                                    |
| `lower_case_table_names` | 0/1 depending on OS                     | **only `2`**; table names are case-insensitive on lookup |

What actually breaks:

1. **Unique keys silently loosen.** A key that used to prevent `card`/`Card` duplicates now allows
   both. Existing data may already contain case-variant duplicates that no constraint will catch.
2. **Search stops matching.** `LIKE '%term%'` against mixed-case data returns fewer rows. A common
   patch is to search both `%term%` and `%TERM%` (or `UPPER(col) LIKE ?`) — that only works while
   the data is stored in one canonical case.
3. **Sorting changes.** UI lists ordered by text reorder themselves.
4. **Join / `GROUP BY` keys stop merging** rows that differ only in case.

Pick **one** strategy and write it down:

- **Schema-level:** declare the collation you mean on the column, e.g.
  `code VARCHAR(255) NOT NULL COLLATE utf8mb4_general_ci`. `general_ci` is the safest
  case-insensitive choice on TiDB; `utf8mb4_0900_ai_ci` works on recent versions but verify on the
  target build before depending on it.
- **Application-level:** store a canonical form (`code_normalized`, `email_lower`) and compare on
  that, with the unique index on the normalized column.

Do **not** mix both, and do not rely on a session-level `SET NAMES` / `collation_connection` for
correctness — it does not change how the index was built.

After any MySQL → TiDB move, audit case-variant duplicates against every unique key:

```sql
SELECT LOWER(code), owner_id, COUNT(*) FROM items GROUP BY 1, 2 HAVING COUNT(*) > 1;
```

---

## 7. Types, limits and defaults

| Item                              | TiDB limit / default                                                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `VARCHAR`                         | 16383 characters max                                                                                                                        |
| `CHAR`                            | 255 characters max                                                                                                                          |
| `TEXT` / `BLOB`                   | 65535 bytes each (use `MEDIUMTEXT`/`LONGTEXT` beyond that)                                                                                  |
| `VARBINARY`                       | 65535 bytes                                                                                                                                 |
| Single row                        | 6 MiB (`txn-entry-size-limit`, tunable)                                                                                                     |
| Single transaction                | 100 MB (`txn-total-size-limit`)                                                                                                             |
| Index                             | ≤ 3072 bytes, ≤ 16 columns (a `utf8mb4` index therefore tops out near 768 characters)                                                       |
| Columns per table                 | 1017 (default)                                                                                                                              |
| Indexes per table                 | 64 (default)                                                                                                                                |
| Partitions                        | 8192                                                                                                                                        |
| Identifiers                       | 64 characters                                                                                                                               |
| `AUTO_INCREMENT`                  | Unique and increasing **per server**, not contiguous; hotspot risk on large tables — prefer `AUTO_RANDOM` or client-side IDs (ULID/UUIDv7). |
| `explicit_defaults_for_timestamp` | Always `ON`. Give every timestamp an explicit `DEFAULT`; MySQL's zero-date / auto-init magic is gone.                                       |
| `TIMESTAMP` range                 | 1970–2038. Use `DATETIME` for anything outside.                                                                                             |
| `ENUM`                            | Supported; changing the value list is effectively add-only, and strict mode rejects unknown values.                                         |
| JSON                              | Supported, but it is a column type, not an indexable document store — generated columns + indexes for hot paths.                            |
| Default `sql_mode`                | Includes `ONLY_FULL_GROUP_BY`, `STRICT_TRANS_TABLES`, `NO_ZERO_DATE`. Truncation is an error, not a warning.                                |

Practical defaults that survive TiDB: ULID/UUID strings for primary keys of small tables,
`AUTO_RANDOM` for high-volume append-only tables, `DATETIME(3)` stored in UTC, and `utf8mb4` with
an explicit collation on every text column that is compared or uniquely indexed.

---

## 8. Foreign keys and `ON DELETE CASCADE`

- `FOREIGN KEY` support arrived in **v6.6.0** and became **GA in v8.5.0**. Older builds parse the
  syntax and do nothing.
- Enforcement follows `foreign_key_checks`, and its default has changed across releases.
  **Always check:** `SELECT @@foreign_key_checks, VERSION();`
- If it is `OFF`, `ON DELETE CASCADE` / `RESTRICT` are **parsed but not enforced**: deleting a
  parent leaves orphaned children, silently.
- Even when `ON`, TiDB restricts FKs: no FK on partitioned tables, on `TEXT`/`BLOB` columns, or on
  virtual generated columns; parent and child columns must share type, charset and collation, plus
  there must be an index on the parent side.

**Rule of thumb:** never make application correctness depend on a cascade. If a delete must clean
children, delete them explicitly inside the same transaction — that is the only version of the code
that works on every TiDB build, on every other MySQL-compatible engine, and behind a feature flag.

You may still _declare_ the keys for documentation, tooling and (where supported) referential
integrity. Just keep the application honest without them.

---

## 9. Transactions, locking and write volume

- **Pessimistic transactions have been the default since 3.0.8** — `SELECT … FOR UPDATE` behaves as
  you expect. Confirm: `SELECT @@tidb_txn_mode;` → `pessimistic`.
- **Size limits:** row ≤ 6 MiB, transaction ≤ 100 MB. Batch large inserts/updates in chunks
  (200–500 rows is a sane starting point) and use multi-row `INSERT`.
- **Duration limits:** TiDB Cloud Starter/Essential caps a transaction at 30 minutes. Never span an
  external API call, a payment provider, a file upload or a user interaction with an open transaction.
- **Optimistic mode** (if you ever enable it) caps statements per transaction (5000 with auto
  retry) and turns conflicts into commit-time failures.
- **No advisory locks:** `GET_LOCK` / `RELEASE_LOCK` are not implemented. Use a lock row
  (`SELECT … FOR UPDATE`), a `UNIQUE` insert as a mutex, or Redis.
- **`SKIP LOCKED` is not supported.** `FOR UPDATE NOWAIT` support is version-dependent.
- **GC pressure:** long-running reads can fail with `9006 GC life time is shorter than transaction
duration`. That is a signal to shorten the transaction, not to raise `gc_life_time`.
- **Contention** shows up as `9007 write conflict` / `9004 resolve lock timeout` — retry the whole
  transaction from the start.

### Autocommit-per-row is the classic performance bug

Each autocommit statement is its own distributed transaction (2PC + TSO + commit). A loop that
writes N rows is N round trips and N commits — dramatically slower than on single-node MySQL.
Correct shape:

```ts
for (const chunk of chunks(rows, 300)) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query("INSERT INTO items (a, b) VALUES ?", [
      chunk.map((r) => [r.a, r.b]),
    ]);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
```

---

## 10. Unsupported MySQL features — never design around them

Not implemented (or only partially, per plan tier and region):

- Stored procedures and stored functions, triggers, events, user-defined functions
- `FULLTEXT` indexes (some Starter/Essential regions only; Dedicated and self-managed parse but
  cannot use them) — use an external search engine
- `SPATIAL` / GIS functions, data types and indexes
- Character sets other than `ascii`, `latin1`, `binary`, `utf8`, `utf8mb4`, `gbk`, `gb18030`
- Optimizer trace, XML functions, X Protocol, column-level privileges, `XA` syntax
- `CREATE TABLE … AS SELECT`
- `CHECK TABLE`, `CHECKSUM TABLE`, `REPAIR TABLE`, `OPTIMIZE TABLE`, `HANDLER`
- `CREATE TABLESPACE`, `SELECT … INTO @var`, `SELECT … INTO OUTFILE` (Cloud)
- **Descending indexes** — parsed, but no descending index is built. `ORDER BY col DESC` still works
  through a reverse scan, so the clause is harmless and useless.
- `SKIP LOCKED`, lateral derived tables, `JOIN … ON (subquery)`
- InnoDB-only knobs: `optimizer_switch` is read-only and inert; index hints are parsed but promise
  nothing; `ENGINE=InnoDB` in DDL is cosmetic.

Parsed but **not enforced** by default: `CHECK` constraints (enable with `SET SESSION
tidb_enable_check_constraint = ON`, v7.2.0+) and FK cascades (§8). Validate in the application.

---

## 11. DDL, migrations and index bootstrap

- Supported DDL is **online**: `CREATE INDEX` does not block reads or writes. It is still a
  distributed job — slow on big tables, and on TiDB Cloud it burns Request Units.
- `ALGORITHM=` / `LOCK=` are assertions only; they do not select an algorithm.
- You cannot touch the same column or index twice in one `ALTER TABLE` — TiDB errors with
  `Unsupported operate same column/index`. Split the statements.
- Some type changes are rejected outright (`Unsupported modify column`). Recreate the table and
  copy the data instead.
- `AUTO_INCREMENT` cannot be added to an existing column, and once removed cannot be restored.
- Dumps from MySQL usually carry `ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`
  and `DEFINER=…`. Strip `DEFINER`, and verify every collation name exists on the target.
- **DDL implies an implicit commit.** A failing migration leaves partial state — so make migrations
  idempotent (`CREATE TABLE IF NOT EXISTS`, guarded `ALTER`, existence checks before `CREATE INDEX`).
- Index-bootstrap code that `DROP`s and re-`CREATE`s on every boot is a pile of online DDL and, on
  Cloud, Request Units. Gate it behind an explicit flag whenever the target is a remote cluster.
- `performance_schema` is **mostly empty on TiDB** — index-usage tooling built on it returns
  nothing meaningful. TiDB v8.0+ instead exposes `INFORMATION_SCHEMA.TIDB_INDEX_USAGE` (per node)
  and `CLUSTER_TIDB_INDEX_USAGE` (all nodes); both are in-memory, reset on restart and lag by up to
  five minutes, so "0 accesses" only ever means "0 since the last restart". Never drop an index on
  that signal, and do not build an unused-index report on it.
- Cloud users typically lack `SUPER`: `SET GLOBAL …` is refused, session scope only. `CREATE
DATABASE` works; server-level administration does not.

---

## 12. Query planning and performance

- `EXPLAIN` output, format and privileges differ from MySQL. Plans are cost-based across regions; a
  missing index appears as `TableFullScan` plus a coprocessor task list. Read plans against your
  release, not from blog posts.
- **`COUNT(*)` is a real scan** — no InnoDB metadata shortcut. Every list endpoint that returns a
  total runs a second full query. Cache counts, cap the maximum page, or switch to "load more" with
  no total.
- **Deep `OFFSET` is scan-and-discard.** `LIMIT 20 OFFSET 20000` reads at least 20 020 rows. For
  deep pagination use keyset/cursor pagination:

```sql
WHERE sort_at < ? ORDER BY sort_at DESC LIMIT 100
```

- **Ordering by an expression cannot use an index.** `ORDER BY COALESCE(a, b) DESC` sorts the whole
  filtered set. Fix it with a stored generated column plus an index:

```sql
ALTER TABLE items
  ADD COLUMN sort_at DATETIME AS (COALESCE(finished_at, created_at)) STORED,
  ADD INDEX idx_owner_sort (owner_id, sort_at DESC);
-- the DESC is ignored by TiDB; the index is still usable in both directions
```

- **`LIKE '%term%'` never uses an index**, on any engine — and on TiDB it also scans across regions.
  Keep search endpoints paginated, filtered and cached; for real search use an external index.
- **`ANALYZE TABLE` rebuilds statistics** and is far heavier than in MySQL. Never run it in a request
  path or on an application timer.
- **Hot-row contention:** a counter row updated by every request becomes a bottleneck. Shard the
  counter or aggregate asynchronously.
- **Mind RU/quota cost** on TiDB Cloud: a query you "optimize" by scanning twice costs twice.

---

## 13. Connections, TLS, pooling, cloud quotas

Baseline pool settings that behave well against TiDB Cloud:

```ts
mysql.createPool({
  uri,
  connectionLimit: 10, // Starter/Essential allows up to 400 total connections
  waitForConnections: true,
  queueLimit: 0, // queue, never error, when saturated
  enableKeepAlive: true,
  ssl: { minVersion: "TLSv1.2" },
  timezone: "Z", // treat and send everything as UTC
});
```

- **TLS is mandatory on TiDB Cloud.** Keep `rejectUnauthorized` at its default (`true`); the gateway
  presents a public CA certificate.
- **Connections get terminated.** Cloud clusters recycle connections after roughly 30 minutes, and
  some public endpoints close idle TCP after ~340 s with no keep-alive. Mitigate with keep-alive, a
  modest `idleTimeout`/`maxIdle`, and code that treats `PROTOCOL_CONNECTION_LOST` / `ECONNRESET` as
  "retryable, possibly before the query ran".
- **`waitForConnections` + `queueLimit: 0`** makes requests queue rather than fail when saturated —
  watch p99 latency before raising `connectionLimit`; more connections usually make it worse.
- **Quota exhaustion on Starter/Essential** refuses _new connections_ until the monthly RU budget
  resets or is raised. It surfaces as a connection error, not a SQL error — do not debug it as SQL.
- **No VPC peering** on the lower tiers (public or private endpoint only), and no managed backups,
  changefeeds, DM or audit logging. Do not build features that require them.
- **One pool per process, initialised once.** Serverless/edge runtimes multiply pools: limits are per
  instance, and every cold start pays the TLS handshake.

---

## 14. Errors, retries and logging

| Code        | Meaning                                                          | Retry?                                |
| ----------- | ---------------------------------------------------------------- | ------------------------------------- |
| 1210        | Incorrect arguments to `LIMIT` — non-integer bind (§5)           | no, fix the SQL                       |
| 9001        | PD server timeout                                                | yes, with backoff                     |
| 9002        | TiKV server timeout                                              | yes                                   |
| 9003        | TiKV server is busy                                              | yes                                   |
| 9004        | Resolve lock timeout (heavy contention)                          | yes                                   |
| 9005        | Region unavailable                                               | yes                                   |
| 9006        | GC lifetime shorter than transaction                             | no, shorten the transaction           |
| 9007        | Write conflict                                                   | yes — retry the **whole** transaction |
| 8022        | Commit failed, transaction rolled back                           | yes, safe to retry                    |
| 8027        | Schema version outdated (DDL in flight)                          | yes, retry the statement              |
| 8028        | Schema changed during the transaction                            | yes, restart the transaction          |
| 1213        | Deadlock                                                         | yes, retry the transaction            |
| 1062        | Duplicate entry                                                  | no — handle as a business case        |
| 1451 / 1452 | FK constraint (only when enforcement is on)                      | no                                    |
| 1105        | Generic `HY000` "unknown error" — TiDB hides many internals here | depends: read the message             |

Rules:

1. **Log `err.code`, `err.errno`, `err.sqlState` and `err.sql`** — never only `err.message`. Without
   the numeric code a TiDB `1105` is undebuggable.
2. **Retries belong outside the transaction**: begin a fresh one. Retry only idempotent work, or
   guard with an idempotency key.
3. **Never retry** `1210`, `1054`, `1064`, `1146`, `1062` — those are bugs or business outcomes.
4. Policy: exponential backoff with jitter, 3–5 attempts, a hard cap on total time. On a
   connection-level error, distinguish "never sent" from "sent, outcome unknown".
5. One log line per failure with route/operation context, so a migration between engines (or a
   server upgrade) shows up in the logs instead of being swallowed.

---

## 15. Moving data: MySQL → TiDB checklist

1. **Dump** with `mysqldump --no-tablespaces --set-gtid-purged=OFF --no-create-db` (8.0 options).
   `--skip-definer` exists only in `mysqlpump`, so strip `DEFINER=` manually.
2. **Scrub the dump**: remove `DEFINER=…`, `FULLTEXT`/`SPATIAL` indexes, stored procedures,
   triggers, `CREATE TABLESPACE`, and any collation the target does not know.
3. **Schema first, then data.** If FKs are enforced, load parents before children, or
   `SET SESSION foreign_key_checks = 0;` (GLOBAL is refused for normal Cloud users).
4. **Re-verify everything collation used to decide for you**: unique keys, case-variant duplicates,
   `LIKE` search, text sorting.
5. **Verify structure**: primary keys, `AUTO_INCREMENT` state, and that every index your bootstrap
   code guarantees actually exists.
6. **Confirm session defaults** on the new cluster: `@@sql_mode`, `@@time_zone`,
   `@@collation_server`, `@@foreign_key_checks`, `@@tidb_txn_mode`, `VERSION()`.
7. **Sanity-check time logic**: `SELECT NOW(), UTC_TIMESTAMP(), @@time_zone;` — every date comparison
   is only correct if stored values and the server agree on UTC.
8. **Re-run the hot paths** (paginated lists, search, dashboards) and watch the logs for 1210, 9007,
   8027 and connection-reset noise.
9. **Load-test the write paths**: bulk import and any per-row loop will be the slowest thing you own.
10. **Keep the old cluster read-only for a week.** Rollback is cheaper than a re-import.

---

## 16. Debugging playbook

| Symptom                                  | Most likely cause                              | Look at                                                     |
| ---------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------- |
| `1210 Incorrect arguments to LIMIT`      | `?` bound as `DOUBLE`                          | §5 — inline validated integers                              |
| Unique key lets "duplicates" through     | binary collation                               | §6 — `COLLATE` on the column, or normalise                  |
| Search returns fewer rows than on MySQL  | case-sensitive `LIKE`                          | §6                                                          |
| Deleting a parent leaves orphan rows     | cascades not enforced                          | §8 — `@@foreign_key_checks`                                 |
| Import / bulk write 10–100× slower       | autocommit per row                             | §9 — chunk + transaction                                    |
| `9007` / `1213` under load               | hot rows, no retry policy                      | §9, §14                                                     |
| `9006` on a long report                  | transaction outlived GC                        | §9 — shorten or split the read                              |
| Page 500 slow, page 1 fine               | deep `OFFSET`                                  | §12 — keyset pagination                                     |
| Sudden connection errors, SQL looks fine | quota / idle timeout / recycle                 | §13                                                         |
| `1105` with a useless message            | TiDB masks the internal error                  | §14 — log `errno` + `sqlState`                              |
| Migration half-applied                   | DDL implicit commit                            | §11 — make migrations idempotent                            |
| "Unused index" report errors or is empty | `performance_schema` has no such table on TiDB | §11 — use `TIDB_INDEX_USAGE` (v8.0+) or structural analysis |
| `ORDER BY` on a long list is slow        | expression ordering cannot use an index        | §12 — generated column                                      |

---

## 17. New-project pre-flight (paste-ready)

Before the first commit that touches TiDB:

- [ ] Ran §4 and recorded version, tier, region, `sql_mode`, collation, timezone, `tidb_txn_mode`
- [ ] Pool config reviewed (§13): TLS, keep-alive, UTC, `connectionLimit` sized to the tier
- [ ] Every paginated query uses inlined, validated `LIMIT` / `OFFSET` (§5)
- [ ] Every text column that is compared or uniquely indexed has an explicit `COLLATE` (§6)
- [ ] No correctness depends on `ON DELETE CASCADE` (§8)
- [ ] Writes are batched; no autocommit loop outside small admin paths (§9)
- [ ] Transactions never span an external API call, and all have a duration budget (§9)
- [ ] No stored procedures / triggers / `FULLTEXT` / `SPATIAL` in the design (§10)
- [ ] Migrations are idempotent and split into single-operation `ALTER`s (§11)
- [ ] Error handling matches `errno` / `sqlState`, logs `sql`, and retries only idempotent work (§14)
- [ ] Dates are UTC end to end and `TIMESTAMP` columns have explicit defaults (§7)
- [ ] List endpoints have a count strategy, a page cap, or cursor pagination (§12)
- [ ] A `README_PROJECT_SPECIFIC_DB_INSTRUCTIONS.md` exists for the facts unique to this project

---

## 18. Sources

PingCAP documentation, consulted for the facts above. Check the version selector on each page — TiDB
moves quickly:

- MySQL Compatibility — <https://docs.pingcap.com/tidb/stable/mysql-compatibility>
- TiDB Limitations — <https://docs.pingcap.com/tidb/stable/tidb-limitations>
- Transaction Overview — <https://docs.pingcap.com/tidb/stable/transaction-overview>
- `FOREIGN KEY` constraints — <https://docs.pingcap.com/tidb/stable/foreign-key>
- Character Set and Collation — <https://docs.pingcap.com/tidb/stable/character-set-collations>
- Error Codes — <https://docs.pingcap.com/tidb/stable/error-codes>
- TiDB Cloud limitations and quotas — <https://docs.pingcap.com/tidbcloud/>
- `mysql2` parameter encoding — `node_modules/mysql2/lib/packets/encode_parameter.js`

Where this document says "version-dependent", treat the docs as a starting point and the cluster as
the truth. Run §4, paste the output into the project-specific file, and only then decide.

---

## 19. One-paragraph recap

TiDB is MySQL-compatible enough to migrate to in a day and different enough to break you in a week.
Parameter wire types, collation, cascade assumptions and transaction size are the four failure
families; pagination, counts, search and per-row writes are the four performance families. Verify the
cluster instead of assuming MySQL defaults, declare collation explicitly, keep transactions short and
small, and log numeric error codes rather than messages.
