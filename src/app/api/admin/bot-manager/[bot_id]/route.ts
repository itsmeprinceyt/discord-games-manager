/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { initServer, db } from "../../../../../lib/Database/main.db";
import { getCurrentDateTime } from "../../../../../utils/Variables/getDateTime.util";
import { logAudit } from "../../../../../utils/Variables/AuditLogger.util";
import { AuditActor } from "../../../../../types/Admin/AuditLogger/auditLogger.type";
import { BotFormData } from "../../../../../types/Admin/BotManager/BotManager.type";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../auth/[...nextauth]/route";
import { isUserBanned } from "../../../../../utils/Variables/getUserBanned";

/**
 * @brief Updates an existing bot (name, currency, vote links, day counts).
 *
 * Renames need extra care: `selected_bot.name` and `selected_bot.currency_name`
 * reference `bots.name` / `bots.currency_name` with ON DELETE CASCADE and no
 * ON UPDATE CASCADE, so a plain UPDATE of the parent is rejected with errno
 * 1451 as soon as one game account still uses the bot. In that case the
 * rename is propagated by hand inside the same transaction.
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ bot_id: string }> },
) {
  try {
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

    const { bot_id } = await context.params;
    if (!bot_id) {
      return NextResponse.json(
        { error: "Bot id is required" },
        { status: 400 },
      );
    }

    const body = await request.json();
    const {
      name,
      currency_name,
      vote_link,
      vote_link_alternate,
      normal_days,
      weekend_days,
    } = body as BotFormData;

    if (
      !name ||
      !currency_name ||
      !vote_link ||
      normal_days === undefined ||
      weekend_days === undefined
    ) {
      return NextResponse.json(
        {
          error:
            "Required fields: name, currency_name, vote_link, normal_days, weekend_days",
        },
        { status: 400 },
      );
    }

    const trimmedName = name.trim();
    const trimmedCurrencyName = currency_name.trim();
    const trimmedVoteLink = vote_link.trim();
    const trimmedVoteLinkAlternate = vote_link_alternate
      ? vote_link_alternate.trim()
      : "";

    if (!trimmedName || !trimmedCurrencyName || !trimmedVoteLink) {
      return NextResponse.json(
        { error: "Bot name, currency name, and vote link are required" },
        { status: 400 },
      );
    }

    if (trimmedName.length > 30) {
      return NextResponse.json(
        { error: "Bot name must be 30 characters or less" },
        { status: 400 },
      );
    }

    if (trimmedCurrencyName.length > 30) {
      return NextResponse.json(
        { error: "Currency name must be 30 characters or less" },
        { status: 400 },
      );
    }

    try {
      new URL(trimmedVoteLink);
    } catch {
      return NextResponse.json(
        { error: "Invalid vote link URL format" },
        { status: 400 },
      );
    }

    if (trimmedVoteLink.length > 100) {
      return NextResponse.json(
        { error: "Vote link must be 100 characters or less" },
        { status: 400 },
      );
    }

    if (trimmedVoteLinkAlternate) {
      try {
        new URL(trimmedVoteLinkAlternate);
      } catch {
        return NextResponse.json(
          { error: "Invalid alternate vote link URL format" },
          { status: 400 },
        );
      }
      if (trimmedVoteLinkAlternate.length > 100) {
        return NextResponse.json(
          { error: "Alternate vote link must be 100 characters or less" },
          { status: 400 },
        );
      }
    }

    // JSON bodies can carry strings or null here; a non-integer would reach
    // TiDB as a double/NULL and fail the INT NOT NULL column.
    const parsedNormalDays = Number(normal_days);
    const parsedWeekendDays = Number(weekend_days);

    if (
      !Number.isInteger(parsedNormalDays) ||
      parsedNormalDays < 1 ||
      parsedNormalDays > 30
    ) {
      return NextResponse.json(
        { error: "Normal days must be an integer between 1 and 30" },
        { status: 400 },
      );
    }

    if (
      !Number.isInteger(parsedWeekendDays) ||
      parsedWeekendDays < 0 ||
      parsedWeekendDays > 7
    ) {
      return NextResponse.json(
        { error: "Weekend days must be an integer between 0 and 7" },
        { status: 400 },
      );
    }

    await initServer();
    const pool = db();
    const now = getCurrentDateTime();

    const [botRows] = await pool.execute<any[]>(
      "SELECT id, name, currency_name FROM bots WHERE id = ?",
      [bot_id],
    );

    if (!Array.isArray(botRows) || botRows.length === 0) {
      return NextResponse.json({ error: "Bot not found" }, { status: 404 });
    }

    const current = botRows[0];
    const nameChanged = trimmedName !== current.name;
    const currencyChanged = trimmedCurrencyName !== current.currency_name;

    const [existingNames] = await pool.execute<any[]>(
      "SELECT id FROM bots WHERE name = ? AND id <> ?",
      [trimmedName, bot_id],
    );

    if (Array.isArray(existingNames) && existingNames.length > 0) {
      return NextResponse.json(
        { error: "A bot with this name already exists" },
        { status: 409 },
      );
    }

    const [existingVoteLinks] = await pool.execute<any[]>(
      "SELECT id FROM bots WHERE vote_link = ? AND id <> ?",
      [trimmedVoteLink, bot_id],
    );

    if (Array.isArray(existingVoteLinks) && existingVoteLinks.length > 0) {
      return NextResponse.json(
        { error: "A bot with this vote link already exists" },
        { status: 409 },
      );
    }

    if (trimmedVoteLinkAlternate) {
      const [existingAlternateVoteLinks] = await pool.execute<any[]>(
        "SELECT id FROM bots WHERE vote_link_alternate = ? AND id <> ?",
        [trimmedVoteLinkAlternate, bot_id],
      );

      if (
        Array.isArray(existingAlternateVoteLinks) &&
        existingAlternateVoteLinks.length > 0
      ) {
        return NextResponse.json(
          { error: "A bot with this alternate vote link already exists" },
          { status: 409 },
        );
      }
    }

    const connection = await pool.getConnection();
    let fkChecksDisabled = false;

    try {
      await connection.beginTransaction();

      if (nameChanged || currencyChanged) {
        const [dependents] = await connection.execute<any[]>(
          "SELECT COUNT(*) AS count FROM selected_bot WHERE name = ? OR currency_name = ?",
          [current.name, current.currency_name],
        );

        const dependentCount = Number(dependents?.[0]?.count ?? 0);

        if (dependentCount > 0) {
          // The FK has no ON UPDATE CASCADE, so the parent row cannot be
          // renamed while children still point at the old value. Drop the
          // check for this connection and repair the children by hand below;
          // the flag is restored in `finally`.
          await connection.query("SET FOREIGN_KEY_CHECKS = 0");
          fkChecksDisabled = true;
        }
      }

      await connection.execute(
        `UPDATE bots
            SET name = ?,
                currency_name = ?,
                vote_link = ?,
                vote_link_alternate = ?,
                normal_days = ?,
                weekend_days = ?,
                updated_at = ?
          WHERE id = ?`,
        [
          trimmedName,
          trimmedCurrencyName,
          trimmedVoteLink,
          trimmedVoteLinkAlternate || null,
          parsedNormalDays,
          parsedWeekendDays,
          now,
          bot_id,
        ],
      );

      if (fkChecksDisabled) {
        if (nameChanged) {
          await connection.execute(
            "UPDATE selected_bot SET name = ? WHERE name = ?",
            [trimmedName, current.name],
          );
        }

        if (currencyChanged) {
          await connection.execute(
            "UPDATE selected_bot SET currency_name = ? WHERE currency_name = ?",
            [trimmedCurrencyName, current.currency_name],
          );
        }
      }

      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      if (fkChecksDisabled) {
        await connection.query("SET FOREIGN_KEY_CHECKS = 1");
      }
      connection.release();
    }

    const actor: AuditActor = {
      user_id: session.user.id,
      email: session.user.email,
      name: session.user.username,
    };

    await logAudit(
      actor,
      "admin_action",
      `@${actor.name} updated "${trimmedName}" bot successfully`,
      {
        bot_id,
        previous_name: current.name,
        previous_currency_name: current.currency_name,
      },
    );

    return NextResponse.json(
      {
        success: true,
        message: "Bot updated successfully",
      },
      { status: 200 },
    );
  } catch (error: unknown) {
    console.error("Bot update error:", error);

    if (error instanceof Error) {
      if (error.message.includes("Duplicate entry")) {
        return NextResponse.json(
          { error: "Bot with this name or vote link already exists" },
          { status: 409 },
        );
      }

      if (error.message.includes("foreign key")) {
        return NextResponse.json(
          {
            error: "This bot is in use, and the name could not be changed",
          },
          { status: 409 },
        );
      }
    }

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
