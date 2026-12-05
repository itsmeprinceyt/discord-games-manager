/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { initServer, db } from "../../../../lib/Database/main.db";
import bcrypt from "bcryptjs";
import { getCurrentDateTime } from "../../../../utils/Variables/getDateTime.util";
import { logAudit } from "../../../../utils/Variables/AuditLogger.util";
import { AuditActor } from "../../../../types/Admin/AuditLogger/auditLogger.type";
import { getServerSession } from "next-auth";
import { getToken } from "next-auth/jwt";
import { authOptions } from "../[...nextauth]/route";
import { PASSWORD_REGEX } from "../../../../utils/Validator/Password.util";
import { revokeAllUserSessions } from "../../../../utils/Auth/UserSession.util";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { currentPassword, newPassword } = body;

    // Check if both passwords are provided
    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { error: "Current password and new password are required" },
        { status: 400 }
      );
    }

    const trimmedCurrentPassword = currentPassword.trim();
    const trimmedNewPassword = newPassword.trim();

    if (!trimmedCurrentPassword || !trimmedNewPassword) {
      return NextResponse.json(
        { error: "Current password and new password are required" },
        { status: 400 }
      );
    }

    // Validate new password
    if (trimmedNewPassword.length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters long" },
        { status: 400 }
      );
    }

    if (!PASSWORD_REGEX.test(trimmedNewPassword)) {
      return NextResponse.json(
        {
          error: "New password must contain at least one letter and one number",
        },
        { status: 400 }
      );
    }

    const user = await getServerSession(authOptions);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // The JWT points at this device's row, so the change can keep this session
    // alive while revoking every other device.
    const token = await getToken({
      req: request,
      secret: process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET,
    });
    const currentSessionId =
      typeof token?.sid === "string" ? token.sid : undefined;

    await initServer();
    const pool = db();
    const now = getCurrentDateTime();

    const [users] = await pool.execute<any[]>(
      "SELECT id, username, email, password_hash FROM users WHERE id = ?",
      [user.user.id]
    );

    if (!Array.isArray(users) || users.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const dbUser = users[0];

    const isPasswordValid = await bcrypt.compare(
      trimmedCurrentPassword,
      dbUser.password_hash
    );
    if (!isPasswordValid) {
      return NextResponse.json(
        { error: "Current password is incorrect" },
        { status: 401 }
      );
    }

    const isSamePassword = await bcrypt.compare(
      trimmedNewPassword,
      dbUser.password_hash
    );
    if (isSamePassword) {
      return NextResponse.json(
        { error: "New password must be different from current password" },
        { status: 400 }
      );
    }

    const saltRounds = 10;
    const newPasswordHash = await bcrypt.hash(trimmedNewPassword, saltRounds);

    await pool.execute(
      "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
      [newPasswordHash, now, dbUser.id]
    );

    // Every device that was signed in with the old password loses access, but
    // the device that made the change stays signed in.
    const revokedSessions = await revokeAllUserSessions(
      pool,
      dbUser.id,
      "password_change",
      currentSessionId
    );

    const auditActor: AuditActor = {
      user_id: dbUser.id,
      email: dbUser.email,
      name: dbUser.username,
    };

    await logAudit(
      auditActor,
      "user_update",
      `@${dbUser.username} changed their password`,
      { sessions_revoked: revokedSessions }
    );

    return NextResponse.json(
      {
        success: true,
        message: currentSessionId
          ? "Password changed successfully. Other devices have been signed out."
          : "Password changed successfully",
        sessions_revoked: revokedSessions,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error("Password change error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
