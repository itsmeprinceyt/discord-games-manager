/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { initServer, db } from "../../../../lib/Database/main.db";
import bcrypt from "bcryptjs";
import { getCurrentDateTime } from "../../../../utils/Variables/getDateTime.util";
import { logAudit } from "../../../../utils/Variables/AuditLogger.util";
import { AuditActor } from "../../../../types/Admin/AuditLogger/auditLogger.type";
import { getServerSession } from "next-auth";
import { getToken } from "next-auth/jwt";
import { authOptions } from "../../auth/[...nextauth]/route";
import { isUserBanned } from "../../../../utils/Variables/getUserBanned";
import { isValidEmail } from "../../../../utils/Validator/NextAuth.util";
import { PASSWORD_REGEX } from "../../../../utils/Validator/Password.util";
import { revokeAllUserSessions } from "../../../../utils/Auth/UserSession.util";

const USER_COLUMNS = `
  id,
  username,
  email,
  is_admin,
  is_banned,
  created_at,
  updated_at,
  failed_login_attempts,
  login_locked_until
`;

/** Shared guard: session, admin role, ban check. Returns a response to send or null. */
async function guard() {
  const session = await getServerSession(authOptions);

  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized - Please log in" },
      { status: 401 },
    );
  }

  if (!session.user.is_admin) {
    return NextResponse.json(
      { error: "Forbidden - Admin access required" },
      { status: 403 },
    );
  }

  const banned = await isUserBanned();
  if (banned) {
    return NextResponse.json(
      { error: "You are banned. Contact admin" },
      { status: 403 },
    );
  }

  return { session };
}

/** Looks the user up by email, case-insensitively (utf8mb4_bin => use LOWER()). */
async function findUserByEmail(email: string) {
  await initServer();
  const pool = db();

  const [rows] = await pool.execute<any[]>(
    `SELECT ${USER_COLUMNS} FROM users WHERE LOWER(email) = ? LIMIT 1`,
    [email],
  );

  if (!Array.isArray(rows) || rows.length === 0) {
    return null;
  }

  return rows[0];
}

/**
 * @brief GET /api/admin/reset-password?email=...
 *
 * Returns the account an admin is about to reset (username, email, status).
 */
export async function GET(request: NextRequest) {
  try {
    const guarded = await guard();
    if (guarded instanceof NextResponse) return guarded;

    const { session } = guarded;
    const email = request.nextUrl.searchParams
      .get("email")
      ?.trim()
      .toLowerCase();

    if (!email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    if (!isValidEmail(email)) {
      return NextResponse.json(
        { error: "Invalid email format" },
        { status: 400 },
      );
    }

    const user = await findUserByEmail(email);

    if (!user) {
      return NextResponse.json(
        { error: "No user found with this email" },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: { ...user, is_self: user.id === session.user.id },
      },
      { status: 200 },
    );
  } catch (error: unknown) {
    console.error("Reset password lookup error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

/**
 * @brief POST /api/admin/reset-password  { email, password }
 *
 * Replaces the password immediately and clears any login cooldown so the
 * user can sign in with the new password right away.
 */
export async function POST(request: NextRequest) {
  try {
    const guarded = await guard();
    if (guarded instanceof NextResponse) return guarded;

    const { session } = guarded;
    const body = await request.json();
    const { email, password } = body as {
      email?: string;
      password?: string;
    };

    const trimmedEmail = email?.trim().toLowerCase();
    const trimmedPassword = password?.trim();

    if (!trimmedEmail || !trimmedPassword) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 },
      );
    }

    if (trimmedPassword.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long" },
        { status: 400 },
      );
    }

    if (!PASSWORD_REGEX.test(trimmedPassword)) {
      return NextResponse.json(
        { error: "Password must contain at least one letter and one number" },
        { status: 400 },
      );
    }

    const user = await findUserByEmail(trimmedEmail);

    if (!user) {
      return NextResponse.json(
        { error: "No user found with this email" },
        { status: 404 },
      );
    }

    const isSelf = user.id === session.user.id;

    // An admin may change their own password here. Keep this device signed
    // in; every other session of theirs is still revoked.
    let currentSessionId: string | undefined;
    if (isSelf) {
      const token = await getToken({
        req: request,
        secret: process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET,
      });
      if (typeof token?.sid === "string") currentSessionId = token.sid;
    }

    await initServer();
    const pool = db();
    const now = getCurrentDateTime();
    const passwordHash = await bcrypt.hash(trimmedPassword, 10);

    await pool.execute(
      `UPDATE users
          SET password_hash = ?,
              updated_at = ?,
              failed_login_attempts = 0,
              login_locked_until = NULL,
              last_failed_login_at = NULL
        WHERE id = ?`,
      [passwordHash, now, user.id],
    );

    // A reset signs out every device, except the admin's own device when
    // they are the account being changed.
    const revokedSessions = await revokeAllUserSessions(
      pool,
      user.id,
      "admin_password_reset",
      currentSessionId,
    );

    const actor: AuditActor = {
      user_id: session.user.id,
      email: session.user.email,
      name: session.user.username,
    };

    await logAudit(
      actor,
      "admin_action",
      isSelf
        ? `@${actor.name} changed their own password`
        : `@${actor.name} reset the password for @${user.username}`,
      {
        target_user_id: user.id,
        target_username: user.username,
        is_self: isSelf,
        sessions_revoked: revokedSessions,
      },
    );

    return NextResponse.json(
      {
        success: true,
        message: isSelf
          ? "Your password has been updated. Other devices have been signed out."
          : `Password updated for @${user.username}`,
        data: {
          ...user,
          updated_at: now,
          failed_login_attempts: 0,
          login_locked_until: null,
          is_self: isSelf,
          sessions_revoked: revokedSessions,
        },
      },
      { status: 200 },
    );
  } catch (error: unknown) {
    console.error("Reset password error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
