/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Pool } from "mysql2/promise";
import { CREDENTIALS_SESSION_TTL, FIVE_MINUTES } from "../TTL";
import { generateHexId } from "../Variables/generateHexID.util";
import { getCurrentDateTime } from "../Variables/getDateTime.util";

/** How long a row stays trusted when it is not touched. Mirrors the JWT maxAge. */
export const USER_SESSION_TTL_SECONDS = CREDENTIALS_SESSION_TTL;

/** `last_seen_at` is only rewritten when it is at least this old (seconds). */
export const USER_SESSION_TOUCH_INTERVAL_SECONDS = FIVE_MINUTES;

/** Why a session row was revoked - stored for auditing and debugging. */
export type UserSessionRevokeReason =
  | "logout"
  | "password_change"
  | "admin_password_reset";

/** Browser / client details captured once, at sign-in. */
export interface UserSessionMeta {
  userAgent?: string | null;
  ipAddress?: string | null;
}

/** A row of the `user_sessions` table. */
export interface UserSessionRow {
  id: string;
  user_id: string;
  user_agent: string | null;
  ip_address: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  revoked_at: string | null;
  revoked_reason: string | null;
}

/**
 * @brief Thrown from the NextAuth `jwt` callback when the token's session row
 * is missing, revoked or expired.
 *
 * NextAuth treats a throw from that callback as an invalid token: `/api/auth/session`
 * clears the cookie and returns `{}`, and every `getServerSession()` call returns
 * `null`, so the user is logged out on the very next request.
 */
export class SessionRevokedError extends Error {
  constructor(message = "Session is no longer valid") {
    super(message);
    this.name = "SessionRevokedError";
  }
}

/** @brief ISO date `ttlSeconds` from now - the same shape as every other date column. */
export function getSessionExpiry(
  ttlSeconds = USER_SESSION_TTL_SECONDS,
): string {
  return new Date(Date.now() + ttlSeconds * 1000).toISOString();
}

function truncate(value: string | null | undefined, maxLength: number) {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

function getClientIp(headers: Record<string, string | string[] | undefined>) {
  const forwarded = headers["x-forwarded-for"];
  const rawForwarded = Array.isArray(forwarded) ? forwarded[0] : forwarded;

  const candidates = [
    rawForwarded?.split(",")[0],
    headers["x-real-ip"],
    headers["cf-connecting-ip"],
  ];

  for (const candidate of candidates) {
    const value = Array.isArray(candidate) ? candidate[0] : candidate;
    const trimmed = value?.trim();
    if (trimmed) return trimmed.slice(0, 45);
  }

  return null;
}

/**
 * @brief Reads the browser/IP details from the sign-in request headers.
 * Both values are cosmetic only - validation never relies on them.
 */
export function getUserSessionMetaFromHeaders(
  headers: Record<string, string | string[] | undefined>,
): UserSessionMeta {
  const userAgent = headers["user-agent"];

  return {
    userAgent: truncate(
      Array.isArray(userAgent) ? userAgent[0] : userAgent,
      255,
    ),
    ipAddress: getClientIp(headers),
  };
}

/**
 * @brief Inserts one row for one successful sign-in.
 * Every device gets its own row (and its own JWT), which is what makes
 * "log in on the phone without logging out the PC" work.
 */
export async function createUserSession(
  pool: Pool,
  userId: string,
  meta: UserSessionMeta = {},
): Promise<UserSessionRow> {
  const id = generateHexId(12);
  const now = getCurrentDateTime();
  const expiresAt = getSessionExpiry();

  await pool.execute(
    `INSERT INTO user_sessions
        (id, user_id, user_agent, ip_address, created_at, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      meta.userAgent ?? null,
      meta.ipAddress ?? null,
      now,
      now,
      expiresAt,
    ],
  );

  return {
    id,
    user_id: userId,
    user_agent: meta.userAgent ?? null,
    ip_address: meta.ipAddress ?? null,
    created_at: now,
    last_seen_at: now,
    expires_at: expiresAt,
    revoked_at: null,
    revoked_reason: null,
  };
}

/**
 * @brief Returns the row only while it is still usable (not revoked, not expired).
 * Expired rows are left for `purgeExpiredUserSessions` - this is a read path.
 */
export async function findActiveUserSession(
  pool: Pool,
  sessionId: string,
): Promise<UserSessionRow | null> {
  const [rows] = await pool.execute<any[]>(
    `SELECT id, user_id, user_agent, ip_address, created_at, last_seen_at,
            expires_at, revoked_at, revoked_reason
       FROM user_sessions
      WHERE id = ?
      LIMIT 1`,
    [sessionId],
  );

  const session = Array.isArray(rows) ? rows[0] : null;
  if (!session) return null;
  if (session.revoked_at) return null;

  const expiresAt = Date.parse(session.expires_at);
  if (Number.isNaN(expiresAt) || expiresAt <= Date.now()) return null;

  return session as UserSessionRow;
}

/**
 * @brief Sliding expiry: bumps `last_seen_at` and `expires_at` on activity.
 *
 * Writing on every request would turn every page view into an extra UPDATE, so
 * the write is throttled to one per `USER_SESSION_TOUCH_INTERVAL_SECONDS`.
 */
export async function touchUserSession(
  pool: Pool,
  session: UserSessionRow,
): Promise<void> {
  const lastSeen = Date.parse(session.last_seen_at);
  const isStale =
    Number.isNaN(lastSeen) ||
    Date.now() - lastSeen >= USER_SESSION_TOUCH_INTERVAL_SECONDS * 1000;

  if (!isStale) return;

  await pool.execute(
    `UPDATE user_sessions
        SET last_seen_at = ?, expires_at = ?
      WHERE id = ? AND revoked_at IS NULL`,
    [getCurrentDateTime(), getSessionExpiry(), session.id],
  );
}

/** @brief Revokes a single session (one device). */
export async function revokeUserSession(
  pool: Pool,
  sessionId: string,
  reason: UserSessionRevokeReason,
): Promise<number> {
  const [result] = await pool.execute<any>(
    `UPDATE user_sessions
        SET revoked_at = ?, revoked_reason = ?
      WHERE id = ? AND revoked_at IS NULL`,
    [getCurrentDateTime(), reason, sessionId],
  );

  return Number(result?.affectedRows ?? 0);
}

/**
 * @brief Revokes every active session of a user, on every device.
 *
 * Used when the password changes. Pass `exceptSessionId` to keep the device
 * that made the change signed in; admin resets omit it and revoke everything.
 */
export async function revokeAllUserSessions(
  pool: Pool,
  userId: string,
  reason: UserSessionRevokeReason,
  exceptSessionId?: string,
): Promise<number> {
  const params: string[] = [getCurrentDateTime(), reason, userId];
  let sql = `UPDATE user_sessions
        SET revoked_at = ?, revoked_reason = ?
      WHERE user_id = ? AND revoked_at IS NULL`;

  if (exceptSessionId) {
    sql += " AND id <> ?";
    params.push(exceptSessionId);
  }

  const [result] = await pool.execute<any>(sql, params);
  return Number(result?.affectedRows ?? 0);
}

/**
 * @brief Deletes rows that can never be valid again.
 * Revoked rows keep their original `expires_at`, so the same condition removes
 * them once the original session lifetime is over.
 */
export async function purgeExpiredUserSessions(pool: Pool): Promise<number> {
  const [result] = await pool.execute<any>(
    "DELETE FROM user_sessions WHERE expires_at < ?",
    [getCurrentDateTime()],
  );

  return Number(result?.affectedRows ?? 0);
}
