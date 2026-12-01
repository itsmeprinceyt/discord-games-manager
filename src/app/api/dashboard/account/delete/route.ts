/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { initServer, db } from "../../../../../lib/Database/main.db";
import { logAudit } from "../../../../../utils/Variables/AuditLogger.util";
import { AuditActor } from "../../../../../types/Admin/AuditLogger/auditLogger.type";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../auth/[...nextauth]/route";
import { isUserBanned } from "../../../../../utils/Variables/getUserBanned";
import type { PoolConnection } from "mysql2/promise";

export async function DELETE(request: NextRequest) {
  let connection: PoolConnection | null = null;

  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized - Please log in" },
        { status: 401 }
      );
    }

    const banned = await isUserBanned();
    if (banned) {
      return NextResponse.json(
        { error: "You are banned. Contact admin" },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const botAccountId = searchParams.get("id");

    if (!botAccountId) {
      return NextResponse.json(
        { error: "Bot account ID is required" },
        { status: 400 }
      );
    }

    if (botAccountId.length !== 12) {
      return NextResponse.json(
        { error: "Invalid bot account ID format" },
        { status: 400 }
      );
    }

    await initServer();
    const pool = db();

    const [botAccount] = await pool.execute<any[]>(
      "SELECT id, name, user_id FROM bot_accounts WHERE id = ? AND user_id = ?",
      [botAccountId, session.user.id]
    );

    if (!Array.isArray(botAccount) || botAccount.length === 0) {
      return NextResponse.json(
        {
          error:
            "Bot account not found or you don't have permission to delete it",
        },
        { status: 404 }
      );
    }

    const botAccountName = botAccount[0].name;

    // Never rely on ON DELETE CASCADE: TiDB only enforces foreign keys from
    // v6.6 with `foreign_key_checks = 1` (README §8), so every child row is
    // deleted explicitly inside one short transaction (README §9).
    connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      await connection.execute(
        "DELETE FROM crosstrades WHERE bot_account_id = ?",
        [botAccountId]
      );

      await connection.execute(
        `DELETE FROM currency_crosstrades
         WHERE from_bot_account_id = ? OR to_bot_account_id = ?`,
        [botAccountId, botAccountId]
      );

      await connection.execute(
        "DELETE FROM selected_bot WHERE bot_account_id = ?",
        [botAccountId]
      );

      const [result] = await connection.execute<any>(
        "DELETE FROM bot_accounts WHERE id = ? AND user_id = ?",
        [botAccountId, session.user.id]
      );

      if (result.affectedRows === 0) {
        await connection.rollback();
        return NextResponse.json(
          { error: "Failed to delete bot account" },
          { status: 500 }
        );
      }

      await connection.commit();
    } catch (dbError: unknown) {
      await connection.rollback();
      throw dbError;
    } finally {
      connection.release();
      connection = null;
    }

    const actor: AuditActor = {
      user_id: session.user.id,
      email: session.user.email,
      name: session.user.username,
    };

    await logAudit(
      actor,
      "game_account_delete",
      `@${actor.name} deleted (${botAccountName} - #${botAccountId}) successfully`,
      {
        bot_account_id: botAccountId,
      }
    );

    return NextResponse.json(
      {
        success: true,
        message: "Bot account deleted successfully",
        deletedId: botAccountId,
      },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error("Bot account deletion error:", error);

    // Match the numeric errno, not the message text (README §14).
    if (error instanceof Error) {
      if ((error as { errno?: number }).errno === 1451) {
        return NextResponse.json(
          { error: "Cannot delete bot account due to existing references" },
          { status: 409 }
        );
      }
    }

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
