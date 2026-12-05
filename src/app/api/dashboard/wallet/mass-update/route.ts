/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { initServer, db } from "../../../../../lib/Database/main.db";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../auth/[...nextauth]/route";
import { logAudit } from "../../../../../utils/Variables/AuditLogger.util";
import { AuditActor } from "../../../../../types/Admin/AuditLogger/auditLogger.type";
import { invalidateUserCache } from "../../../../../utils/Redis/invalidateUserRedisData";
import { isUserBanned } from "../../../../../utils/Variables/getUserBanned";

/** Hard ceiling so a single request can never rewrite an unbounded number of rows. */
const MAX_TOTAL_UPDATES = 500;
const MAX_BALANCE = 999999999999;

interface BotUpdate {
  bot_id: string;
  balance: number;
}

interface AccountUpdates {
  account_id: string;
  updates: BotUpdate[];
}

interface MassUpdateRequest {
  accounts: AccountUpdates[];
}

/**
 * @brief Updates bot balances across every one of the user's accounts atomically.
 *
 * Every change is applied inside a single transaction: if any bot fails to save
 * (missing, not owned, blacklisted, bad balance, or DB error) the whole batch is
 * rolled back and no account is touched.
 */
export async function PUT(request: Request) {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized - Please log in" },
        { status: 401 },
      );
    }

    const banned = await isUserBanned();
    if (banned) {
      return NextResponse.json(
        { error: "You are banned. Contact admin" },
        { status: 403 },
      );
    }

    const body: MassUpdateRequest = await request.json();
    const { accounts } = body ?? {};

    if (!accounts || !Array.isArray(accounts) || accounts.length === 0) {
      return NextResponse.json(
        { error: "Accounts array is required" },
        { status: 400 },
      );
    }

    // Flatten while validating the payload shape.
    const validationErrors: string[] = [];
    const requested: {
      accountId: string;
      botId: string;
      balance: number;
    }[] = [];
    const seenBotIds = new Set<string>();

    accounts.forEach((account, accountIndex) => {
      if (!account?.account_id || typeof account.account_id !== "string") {
        validationErrors.push(
          `Account ${accountIndex + 1}: Account ID is required`,
        );
        return;
      }

      if (!Array.isArray(account.updates) || account.updates.length === 0) {
        validationErrors.push(
          `Account ${accountIndex + 1}: No updates provided`,
        );
        return;
      }

      account.updates.forEach((update, index) => {
        const label = `Account ${accountIndex + 1}, update ${index + 1}`;

        if (!update?.bot_id || typeof update.bot_id !== "string") {
          validationErrors.push(
            `${label}: Bot ID is required and must be a string`,
          );
          return;
        }

        if (seenBotIds.has(update.bot_id)) {
          validationErrors.push(`${label}: Bot appears more than once`);
          return;
        }

        if (
          typeof update.balance !== "number" ||
          !Number.isFinite(update.balance)
        ) {
          validationErrors.push(`${label}: Balance must be a valid number`);
          return;
        }

        if (!Number.isInteger(update.balance)) {
          validationErrors.push(`${label}: Balance must be a whole number`);
          return;
        }

        if (update.balance < 0) {
          validationErrors.push(`${label}: Balance cannot be negative`);
          return;
        }

        if (update.balance > MAX_BALANCE) {
          validationErrors.push(`${label}: Balance is too large`);
          return;
        }

        seenBotIds.add(update.bot_id);
        requested.push({
          accountId: account.account_id,
          botId: update.bot_id,
          balance: update.balance,
        });
      });
    });

    if (validationErrors.length > 0) {
      return NextResponse.json(
        { error: "Validation failed", details: validationErrors },
        { status: 400 },
      );
    }

    if (requested.length > MAX_TOTAL_UPDATES) {
      return NextResponse.json(
        { error: `Cannot update more than ${MAX_TOTAL_UPDATES} bots at once` },
        { status: 400 },
      );
    }

    await initServer();
    const pool = db();

    const accountIds = Array.from(
      new Set(requested.map((item) => item.accountId)),
    );
    const botIds = requested.map((item) => item.botId);

    const botPlaceholders = botIds.map(() => "?").join(",");
    const [verificationResults] = await pool.execute<any[]>(
      `SELECT
        sb.id,
        sb.bot_account_id,
        sb.name,
        sb.balance AS current_balance,
        sb.blacklisted,
        ba.user_id,
        ba.name AS account_name
       FROM selected_bot sb
       INNER JOIN bot_accounts ba ON sb.bot_account_id = ba.id
       WHERE sb.id IN (${botPlaceholders}) AND ba.user_id = ?`,
      [...botIds, session.user.id],
    );

    const rows: any[] = Array.isArray(verificationResults)
      ? verificationResults
      : [];
    const rowsById = new Map<string, any>(rows.map((row) => [row.id, row]));

    const missingBotIds = botIds.filter((id) => !rowsById.has(id));
    if (missingBotIds.length > 0) {
      return NextResponse.json(
        {
          error: "Some bots were not found or you don't have permission",
          missing_bot_ids: missingBotIds,
        },
        { status: 404 },
      );
    }

    // The bot must live inside the account the client claims it belongs to.
    const mismatched = requested.filter(
      (item) => rowsById.get(item.botId)?.bot_account_id !== item.accountId,
    );
    if (mismatched.length > 0) {
      return NextResponse.json(
        {
          error: "Some bots do not belong to the account they were sent with",
          mismatched_bot_ids: mismatched.map((item) => item.botId),
        },
        { status: 403 },
      );
    }

    const blacklistedBots = requested.filter((item) => {
      const row = rowsById.get(item.botId);
      return row?.blacklisted === true || row?.blacklisted === 1;
    });
    if (blacklistedBots.length > 0) {
      return NextResponse.json(
        {
          error: "Cannot update blacklisted bots",
          details: "Blacklisted bots cannot be modified",
          blacklisted_bot_ids: blacklistedBots.map((item) => item.botId),
          blacklisted_bot_names: blacklistedBots.map(
            (item) => rowsById.get(item.botId)?.name,
          ),
        },
        { status: 403 },
      );
    }

    const updatedAt = new Date().toISOString();
    const updateResults: {
      account_id: string;
      account_name: string;
      bot_id: string;
      bot_name: string;
      old_balance: number;
      new_balance: number;
    }[] = [];

    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      for (const item of requested) {
        const row = rowsById.get(item.botId)!;

        const [updateResult] = await connection.execute<any[]>(
          `UPDATE selected_bot
           SET balance = ?, updated_at = ?
           WHERE id = ? AND bot_account_id = ?`,
          [item.balance, updatedAt, item.botId, item.accountId],
        );

        const affected = (updateResult as any)?.affectedRows;

        // affectedRows is 0 either when the row vanished or when the balance
        // was already equal to the new value; only the former is a failure.
        if (affected === 0 && Number(row.current_balance) !== item.balance) {
          throw new Error(`Failed to update balance of bot "${row.name}"`);
        }

        updateResults.push({
          account_id: item.accountId,
          account_name: row.account_name,
          bot_id: item.botId,
          bot_name: row.name,
          old_balance: row.current_balance,
          new_balance: item.balance,
        });
      }

      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    await invalidateUserCache(session.user.id);

    const actor: AuditActor = {
      user_id: session.user.id,
      email: session.user.email,
      name: session.user.username,
    };

    await logAudit(
      actor,
      "wallet_update",
      `@${actor.name} performed mass balance update on ${accountIds.length} account(s) / ${updateResults.length} bot(s)`,
    );

    return NextResponse.json(
      {
        success: true,
        message: `Successfully updated ${updateResults.length} bot(s) across ${accountIds.length} account(s)`,
        data: {
          updated_bots: updateResults,
          total_updated: updateResults.length,
          total_accounts: accountIds.length,
        },
      },
      { status: 200 },
    );
  } catch (error: unknown) {
    console.error("Error performing mass balance update:", error);

    if (error instanceof Error && error.message.includes("JSON")) {
      return NextResponse.json(
        { error: "Invalid request body format" },
        { status: 400 },
      );
    }

    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Mass update failed. No balances were changed.",
        rolled_back: true,
      },
      { status: 500 },
    );
  }
}
