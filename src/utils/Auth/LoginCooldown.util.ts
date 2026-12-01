/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Pool } from "mysql2/promise";
import { getCurrentDateTime } from "../Variables/getDateTime.util";

/** Wrong passwords allowed before the account is locked. */
export const MAX_FAILED_LOGIN_ATTEMPTS = 5;

/** How long an account stays locked once the limit is reached. */
export const LOGIN_LOCK_DURATION_MS = 24 * 60 * 60 * 1000;

/**
 * @brief Thrown by the credentials provider while an account is cooling down.
 *
 * The provider's catch-all block masks every other error, so this one must be
 * re-thrown untouched: NextAuth puts `error.message` into the `error` query
 * parameter, which is exactly what the login page displays.
 */
export class LoginCooldownError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LoginCooldownError";
  }
}

export interface LoginLockState {
  locked: boolean;
  remainingMs: number;
  attemptsRemaining: number;
}

/**
 * @brief Milliseconds left on a lock; `0` when there is none or it expired.
 * A lock in the past is simply ignored, so an expired lock needs no cleanup.
 */
export function getLockRemainingMs(
  lockedUntil: string | null | undefined
): number {
  if (!lockedUntil) return 0;

  const until = Date.parse(lockedUntil);
  if (Number.isNaN(until)) return 0;

  return Math.max(0, until - Date.now());
}

/** @brief Human readable countdown: `23h 41m`, `4m 12s`, `38s`. */
export function formatLockRemaining(ms: number): string {
  const totalSeconds = Math.max(1, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/** @brief The message shown on the login page while an account is locked. */
export function getLockMessage(remainingMs: number): string {
  return `Too many failed login attempts. Please try again in ${formatLockRemaining(
    remainingMs
  )}.`;
}

/** @brief Cooldown state derived from a `users` row. */
export function getLoginLockState(user: {
  login_locked_until?: string | null;
  failed_login_attempts?: number | null;
}): LoginLockState {
  const remainingMs = getLockRemainingMs(user.login_locked_until);

  return {
    locked: remainingMs > 0,
    remainingMs,
    attemptsRemaining: Math.max(
      0,
      MAX_FAILED_LOGIN_ATTEMPTS - Number(user.failed_login_attempts ?? 0)
    ),
  };
}

/**
 * @brief Records one wrong password, locking the account on the 5th failure.
 *
 * The counter and the lock are written in a **single** statement so that two
 * concurrent attempts cannot both read the same `failed_login_attempts` value
 * and hand the attacker a fresh budget. The counter is reset to `0` at the
 * moment the lock is applied, which is what gives the user 5 new attempts once
 * the 24 hours are over.
 */
export async function recordFailedLogin(
  pool: Pool,
  userId: string
): Promise<LoginLockState> {
  const now = getCurrentDateTime();
  const lockedUntil = new Date(
    Date.now() + LOGIN_LOCK_DURATION_MS
  ).toISOString();

  await pool.execute(
    `UPDATE users
        SET last_failed_login_at = ?,
            login_locked_until = CASE
              WHEN failed_login_attempts + 1 >= ? THEN ?
              ELSE login_locked_until
            END,
            failed_login_attempts = CASE
              WHEN failed_login_attempts + 1 >= ? THEN 0
              ELSE failed_login_attempts + 1
            END
      WHERE id = ?`,
    [
      now,
      MAX_FAILED_LOGIN_ATTEMPTS,
      lockedUntil,
      MAX_FAILED_LOGIN_ATTEMPTS,
      userId,
    ]
  );

  const [rows] = await pool.execute<any[]>(
    "SELECT failed_login_attempts, login_locked_until FROM users WHERE id = ?",
    [userId]
  );

  const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;

  return {
    locked: row?.login_locked_until === lockedUntil,
    remainingMs: row?.login_locked_until === lockedUntil ? LOGIN_LOCK_DURATION_MS : 0,
    attemptsRemaining: Math.max(
      0,
      MAX_FAILED_LOGIN_ATTEMPTS - Number(row?.failed_login_attempts ?? 0)
    ),
  };
}
