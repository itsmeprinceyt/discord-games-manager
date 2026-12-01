/**
 * Pagination helpers for TiDB.
 *
 * TiDB rejects `LIMIT ?` / `OFFSET ?` bind parameters with
 * `1210 Incorrect arguments to LIMIT`: mysql2's `execute()` encodes every JS number as
 * MYSQL_TYPE_DOUBLE and TiDB requires an integer datum.
 *
 * Page values coming from the request are therefore validated, clamped, and inlined as
 * integer literals (see `README_KEEP_IN_MIND_TIDB_DB.md` §5.1).
 */

export interface PageParams {
  page: number;
  limit: number;
  offset: number;
}

export interface PaginationOptions {
  defaultLimit?: number;
  maxLimit?: number;
}

const DEFAULT_LIMIT = 20;
const DEFAULT_MAX_LIMIT = 100;

/**
 * @brief Normalises a raw query-string value into a positive integer.
 * Anything that is not a plain positive integer collapses to the fallback, so `NaN`,
 * `0`, negatives and `"10abc"` can never reach a LIMIT/OFFSET clause.
 */
function toPositiveInt(raw: string | null, fallback: number): number {
  if (raw === null) return fallback;

  const trimmed = raw.trim();
  if (!/^[0-9]+$/.test(trimmed)) return fallback;

  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * @brief Reads `page` / `limit` from the query string and returns safe page values.
 */
export function parsePagination(
  searchParams: URLSearchParams,
  options: PaginationOptions = {}
): PageParams {
  const defaultLimit = options.defaultLimit ?? DEFAULT_LIMIT;
  const maxLimit = options.maxLimit ?? DEFAULT_MAX_LIMIT;

  const page = toPositiveInt(searchParams.get("page"), 1);
  const requestedLimit = toPositiveInt(searchParams.get("limit"), defaultLimit);
  const limit = Math.min(requestedLimit, maxLimit);

  return { page, limit, offset: (page - 1) * limit };
}

/**
 * @brief Returns a validated integer safe to inline into a SQL string.
 * Throws rather than emitting something that is not a plain integer.
 */
export function sqlInt(value: number): string {
  const safe = Math.trunc(Number(value));

  if (!Number.isSafeInteger(safe) || safe < 0) {
    throw new Error(`[SQL] Refusing to inline non-integer value: ${value}`);
  }

  return String(safe);
}
