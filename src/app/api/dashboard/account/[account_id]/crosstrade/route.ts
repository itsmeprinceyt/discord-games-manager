/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { initServer, db } from "../../../../../../lib/Database/main.db";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../../auth/[...nextauth]/route";
import { generateHexId } from "../../../../../../utils/Variables/generateHexID.util";
import { getCurrentDateTime } from "../../../../../../utils/Variables/getDateTime.util";
import { PoolConnection } from "mysql2/promise";
import { AuditActor } from "../../../../../../types/Admin/AuditLogger/auditLogger.type";
import { logAudit } from "../../../../../../utils/Variables/AuditLogger.util";
import { invalidateUserCache } from "../../../../../../utils/Redis/invalidateUserRedisData";
import { getRedis } from "../../../../../../lib/Redis/redis";
import getCrosstrades from "../../../../../../utils/Redis/getCrosstrades";
import { SINGLE_USER_CROSSTRADES_TTL } from "../../../../../../utils/Redis/redisTTL";
import { isUserBanned } from "../../../../../../utils/Variables/getUserBanned";

interface BotAssociated {
  id: string;
  name: string;
}

interface CrossTradeLog {
  id: string;
  bot_name: string;
  bot_currency_name: string;
  crosstrade_date: string;
  currency: "inr" | "usd";
  crosstrade_via: "upi" | "paypal" | "wise";
  amount_received: number;
  rate: string | null;
  conversion_rate: number | null;
  net_amount: number | null;
  traded_with: string | null;
  trade_with_name: string | null;
  trade_link: string | null;
  traded: boolean;
  paid: boolean;
  note: string | null;
  transaction_id: string | null;
  sold_currencies: number | null;
  created_at: string;
  updated_at: string;
}

export interface CombinedResponse {
  bot_associated: BotAssociated[];
  bot_account_name: string;
  cross_trade_logs: CrossTradeLog[];
}

export async function GET(
  request: Request,
  context: { params: Promise<{ account_id: string }> }
) {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized - Please log in" },
        { status: 401 }
      );
    }

    const { account_id } = await context.params;
    const accountId = account_id;

    await initServer();
    const redis = getRedis();
    const cacheKey = `${getCrosstrades()}:${session.user.id}:${accountId}`;

    const cached = await redis.get<CombinedResponse>(cacheKey);
    if (cached) {
      return NextResponse.json(
        { success: true, data: cached },
        { status: 200 }
      );
    }

    const pool = db();

    const [accountOwnership] = await pool.query<any[]>(
      `SELECT id, name FROM bot_accounts WHERE id = ? AND user_id = ?`,
      [accountId, session.user.id]
    );

    if (!Array.isArray(accountOwnership) || accountOwnership.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Bot account not found or you don't have permission to access it",
        },
        { status: 403 }
      );
    }

    const [selectedBots] = await pool.query<any[]>(
      `SELECT id, name FROM selected_bot WHERE bot_account_id = ? ORDER BY name ASC`,
      [accountId]
    );

    const [crossTrades] = await pool.query<any[]>(
      `SELECT
        ct.id,
        ct.crosstrade_date,
        ct.currency,
        ct.crosstrade_via,
        ct.amount_received,
        ct.rate,
        ct.conversion_rate,
        ct.net_amount,
        ct.traded_with,
        ct.trade_with_name,
        ct.trade_link,
        ct.traded,
        ct.paid,
        ct.note,
        ct.transaction_id,
        ct.sold_currencies,
        ct.created_at,
        ct.updated_at,
        sb.name AS bot_name,
        sb.currency_name AS bot_currency_name
       FROM crosstrades ct
       JOIN selected_bot sb ON ct.selected_bot_id = sb.id
       WHERE ct.bot_account_id = ? AND ct.user_id = ?
       ORDER BY ct.crosstrade_date DESC`,
      [accountId, session.user.id]
    );

    const botAssociated: BotAssociated[] = Array.isArray(selectedBots)
      ? selectedBots.map((bot) => ({ id: bot.id, name: bot.name }))
      : [];

    const crossTradeLogs: CrossTradeLog[] = Array.isArray(crossTrades)
      ? crossTrades.map((trade) => ({
          id: trade.id,
          crosstrade_date: trade.crosstrade_date,
          bot_name: trade.bot_name,
          bot_currency_name: trade.bot_currency_name,
          currency: trade.currency,
          crosstrade_via: trade.crosstrade_via,
          amount_received: Number(trade.amount_received),
          rate: trade.rate,
          conversion_rate: trade.conversion_rate
            ? Number(trade.conversion_rate)
            : null,
          net_amount: trade.net_amount ? Number(trade.net_amount) : null,
          traded_with: trade.traded_with,
          trade_with_name: trade.trade_with_name,
          trade_link: trade.trade_link,
          traded: Boolean(trade.traded),
          paid: Boolean(trade.paid),
          note: trade.note,
          transaction_id: trade.transaction_id ?? null,
          sold_currencies:
            trade.sold_currencies === null ||
            trade.sold_currencies === undefined
              ? null
              : Number(trade.sold_currencies),
          created_at: trade.created_at,
          updated_at: trade.updated_at,
        }))
      : [];

    const responseData: CombinedResponse = {
      bot_associated: botAssociated,
      bot_account_name: accountOwnership[0].name,
      cross_trade_logs: crossTradeLogs,
    };

    await redis.set(cacheKey, responseData, {
      ex: SINGLE_USER_CROSSTRADES_TTL,
    });

    return NextResponse.json(
      { success: true, data: responseData },
      { status: 200 }
    );
  } catch (error: unknown) {
    console.error("Error fetching admin data:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Internal server error",
        message: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

// TODO: put in the file
export interface CrossTradeRequestAPI {
  crosstrade_date: string;
  currency: "inr" | "usd";
  crosstrade_via: "upi" | "paypal" | "wise";
  amount_received: number;
  rate: string | null;
  conversion_rate: string | null;
  net_amount: number | null;
  traded_with: string | null;
  trade_with_name: string | null;
  trade_link: string | null;
  traded: boolean;
  paid: boolean;
  note: string | null;
  transaction_id?: string | null;
  sold_currencies?: number | null;
  deduct_from_wallet?: boolean;
  deducted_amount?: number | null;
  bypass_wallet_balance?: number | null;
  bot_id?: string;
  bot_account_id?: string;
}

export async function POST(request: NextRequest) {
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

    const body = await request.json();
    const {
      crosstrade_date,
      currency,
      crosstrade_via,
      amount_received,
      rate,
      conversion_rate,
      net_amount,
      traded_with,
      trade_with_name,
      trade_link,
      traded,
      paid,
      note,
      transaction_id,
      sold_currencies,
      bot_id,
      bot_account_id,
      deduct_from_wallet,
      deducted_amount,
      bypass_wallet_balance,
    } = body as CrossTradeRequestAPI & {
      bypass_wallet_balance?: number | null;
    };

    const requiredFields = [
      "crosstrade_date",
      "currency",
      "crosstrade_via",
      "amount_received",
      "bot_id",
      "bot_account_id",
    ];

    for (const field of requiredFields) {
      if (!body[field as keyof CrossTradeRequestAPI]) {
        console.error(`Missing required field: ${field}`);
        return NextResponse.json(
          { success: false, error: `Missing required field: ${field}` },
          { status: 400 }
        );
      }
    }

    await initServer();
    const pool = db();

    const [botValidation] = await pool.query<any[]>(
      `SELECT id, balance FROM selected_bot 
      WHERE id = ? AND bot_account_id = ?`,
      [bot_id, bot_account_id]
    );

    if (!Array.isArray(botValidation) || botValidation.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Bot not found or does not belong to the specified account",
        },
        { status: 404 }
      );
    }

    // Validate wallet deduction if enabled
    if (deduct_from_wallet) {
      // Check if deducted_amount is provided and valid
      if (!deducted_amount || deducted_amount <= 0) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Deducted amount must be a positive number when wallet deduction is enabled",
          },
          { status: 400 }
        );
      }

      // Check if deducted_amount is an integer
      if (!Number.isInteger(deducted_amount)) {
        return NextResponse.json(
          {
            success: false,
            error: "Deducted amount must be a whole number (integer)",
          },
          { status: 400 }
        );
      }

      if (
        bypass_wallet_balance !== undefined &&
        bypass_wallet_balance !== null
      ) {
        if (
          !Number.isInteger(bypass_wallet_balance) ||
          bypass_wallet_balance < 0
        ) {
          return NextResponse.json(
            {
              success: false,
              error: "Bypass wallet balance must be a non-negative integer",
            },
            { status: 400 }
          );
        }
      }

      const currentBalance = botValidation[0].balance || 0;

      if (
        bypass_wallet_balance === undefined ||
        bypass_wallet_balance === null
      ) {
        if (currentBalance < deducted_amount) {
          return NextResponse.json(
            {
              success: false,
              error: `Insufficient balance. Available: ${currentBalance}, Requested: ${deducted_amount}`,
            },
            { status: 400 }
          );
        }
      }
    }

    const [accountOwnership] = await pool.query<any[]>(
      `
      SELECT id, name as account_name FROM bot_accounts 
      WHERE id = ? AND user_id = ?
    `,
      [bot_account_id, session.user.id]
    );

    if (!Array.isArray(accountOwnership) || accountOwnership.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Bot account not found or you don't have permission to access it",
        },
        { status: 403 }
      );
    }

    const accountName = accountOwnership[0].account_name;

    const dateObj = new Date(crosstrade_date);
    if (isNaN(dateObj.getTime())) {
      console.error("Invalid date format:", crosstrade_date);
      return NextResponse.json(
        { success: false, error: "Invalid date format" },
        { status: 400 }
      );
    }

    if (typeof amount_received !== "number" || amount_received <= 0) {
      console.error("Invalid amount_received:", amount_received);
      return NextResponse.json(
        { success: false, error: "Amount received must be a positive number" },
        { status: 400 }
      );
    }

    if (
      net_amount !== null &&
      (typeof net_amount !== "number" || net_amount <= 0)
    ) {
      console.error("Invalid net_amount:", net_amount);
      return NextResponse.json(
        {
          success: false,
          error: "Net amount must be a positive number or null",
        },
        { status: 400 }
      );
    }

    if (
      currency === "usd" &&
      (!conversion_rate ||
        typeof Number(conversion_rate) !== "number" ||
        Number(conversion_rate) <= 0)
    ) {
      console.error("Invalid conversion_rate for USD:", conversion_rate);
      return NextResponse.json(
        {
          success: false,
          error: "Conversion rate is required and must be positive for USD",
        },
        { status: 400 }
      );
    }

    // DECIMAL(24,16) only holds 8 integer digits; anything larger would be
    // rejected by TiDB with 1264 (out of range) instead of a clean 400.
    const normalizedConversionRate =
      conversion_rate === undefined ||
      conversion_rate === null ||
      (conversion_rate as unknown) === ""
        ? null
        : Number(conversion_rate);

    if (
      normalizedConversionRate !== null &&
      (!Number.isFinite(normalizedConversionRate) ||
        normalizedConversionRate <= 0 ||
        normalizedConversionRate >= 1e8)
    ) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Conversion rate must be greater than 0 and smaller than 100000000",
        },
        { status: 400 }
      );
    }

    const normalizedRate = rate
      ? rate
          .replace(/\s*:\s*/g, ":")
          .replace(/\s+/g, " ")
          .trim()
      : null;

    if (normalizedRate && normalizedRate.length > 10) {
      console.error("Rate too long:", normalizedRate.length);

      return NextResponse.json(
        {
          success: false,
          error: "Rate must be 10 characters or less",
        },
        { status: 400 }
      );
    }

    if (traded_with && traded_with.length > 36) {
      console.error("Traded_with too long:", traded_with.length);
      return NextResponse.json(
        { success: false, error: "Trader ID must be 36 characters or less" },
        { status: 400 }
      );
    }

    if (trade_with_name && trade_with_name.length > 50) {
      return NextResponse.json(
        {
          success: false,
          error: "Trade with name must be 50 characters or less",
        },
        { status: 400 }
      );
    }

    if (trade_link && trade_link.length > 100) {
      console.error("Trade link too long:", trade_link.length);
      return NextResponse.json(
        { success: false, error: "Trade link must be 100 characters or less" },
        { status: 400 }
      );
    }

    if (note && note.length > 250) {
      console.error("Note too long:", note.length);
      return NextResponse.json(
        { success: false, error: "Note must be 250 characters or less" },
        { status: 400 }
      );
    }

    const normalizedTransactionId =
      typeof transaction_id === "string" && transaction_id.trim()
        ? transaction_id.trim()
        : null;

    if (normalizedTransactionId && normalizedTransactionId.length > 100) {
      console.error("Transaction ID too long:", normalizedTransactionId.length);
      return NextResponse.json(
        {
          success: false,
          error: "Transaction ID must be 100 characters or less",
        },
        { status: 400 }
      );
    }

    // INT holds whole bot-currency units only; an out-of-range value must be a
    // clean 400 instead of a TiDB 1264 (out of range) error.
    const soldCurrenciesRaw = sold_currencies as
      | string
      | number
      | null
      | undefined;

    const normalizedSoldCurrencies =
      soldCurrenciesRaw === undefined ||
      soldCurrenciesRaw === null ||
      soldCurrenciesRaw === ""
        ? null
        : Number(soldCurrenciesRaw);

    if (
      normalizedSoldCurrencies !== null &&
      (!Number.isInteger(normalizedSoldCurrencies) ||
        normalizedSoldCurrencies <= 0 ||
        normalizedSoldCurrencies > 2147483647)
    ) {
      console.error(
        "Invalid sold_currencies:",
        normalizedSoldCurrencies
      );
      return NextResponse.json(
        {
          success: false,
          error: "Currency amount must be a positive whole number",
        },
        { status: 400 }
      );
    }

    // The amount deducted from the wallet is the amount sold, so it is the
    // fallback when a client does not send sold_currencies explicitly.
    const soldCurrenciesValue =
      normalizedSoldCurrencies ??
      (deduct_from_wallet && deducted_amount ? Number(deducted_amount) : null);

    const crosstradeId = generateHexId(12);
    const now = getCurrentDateTime();

    connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      const insertCrosstradeQuery = `
        INSERT INTO crosstrades (
          id, user_id, bot_account_id, selected_bot_id,
          crosstrade_date, currency, crosstrade_via, amount_received,
          rate, conversion_rate, net_amount, traded_with, trade_with_name,
          trade_link, traded, paid, note, transaction_id, sold_currencies,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      await connection.query(insertCrosstradeQuery, [
        crosstradeId,
        session.user.id,
        bot_account_id,
        bot_id,
        crosstrade_date,
        currency,
        crosstrade_via,
        amount_received,
        normalizedRate,
        normalizedConversionRate,
        net_amount ?? null,
        traded_with ?? null,
        trade_with_name ?? null,
        trade_link ?? null,
        traded ?? true,
        paid ?? true,
        note,
        normalizedTransactionId,
        soldCurrenciesValue,
        now,
        now,
      ]);

      // Update wallet balance if deduction is enabled
      if (deduct_from_wallet && deducted_amount) {
        // NEW: Check if bypass wallet balance is provided
        if (
          bypass_wallet_balance !== undefined &&
          bypass_wallet_balance !== null
        ) {
          // Use bypass balance directly instead of deducting
          const [updateResult] = await connection.query(
            `
            UPDATE selected_bot 
            SET balance = ?,
                updated_at = ?
            WHERE id = ? AND bot_account_id = ?
            `,
            [bypass_wallet_balance, now, bot_id, bot_account_id]
          );

          const result = updateResult as any;
          if (result.affectedRows === 0) {
            throw new Error(
              `Failed to update wallet balance with bypass value.`
            );
          }

          console.log(
            `Wallet bypass successful: Balance set to ${bypass_wallet_balance} for bot ${bot_id}`
          );
        } else {
          // Normal deduction logic
          const [updateResult] = await connection.query(
            `
            UPDATE selected_bot 
            SET balance = GREATEST(balance - ?, 0),
                updated_at = ?
            WHERE id = ? AND bot_account_id = ? AND balance >= ?
            `,
            [deducted_amount, now, bot_id, bot_account_id, deducted_amount]
          );

          // Check if the update was successful
          const result = updateResult as any;
          if (result.affectedRows === 0) {
            throw new Error(
              `Failed to deduct from wallet. The balance might have changed or insufficient funds.`
            );
          }

          console.log(
            `Wallet deduction successful: ${deducted_amount} deducted from bot ${bot_id}`
          );
        }
      }

      // Find the latest crosstrade date for this bot
      const [latestCrosstrade] = await connection.query<any[]>(
        `
        SELECT MAX(crosstrade_date) as latest_date 
        FROM crosstrades 
        WHERE selected_bot_id = ? AND bot_account_id = ?
      `,
        [bot_id, bot_account_id]
      );

      const latestDate =
        Array.isArray(latestCrosstrade) &&
        latestCrosstrade.length > 0 &&
        latestCrosstrade[0].latest_date
          ? latestCrosstrade[0].latest_date
          : null;

      // Update if we found a latest date
      if (latestDate) {
        await connection.query(
          `
          UPDATE selected_bot 
            SET last_crosstraded_at = ?,
                updated_at = ?
          WHERE id = ? AND bot_account_id = ?`,
          [latestDate, now, bot_id, bot_account_id]
        );
      } else {
        // If no crosstrades exist (shouldn't happen after insert, but for safety)
        await connection.query(
          `
          UPDATE selected_bot 
            SET updated_at = ?
          WHERE id = ? AND bot_account_id = ?`,
          [now, bot_id, bot_account_id]
        );
      }

      await connection.commit();
      await invalidateUserCache(session.user.id);

      const actor: AuditActor = {
        user_id: session.user.id,
        email: session.user.email,
        name: session.user.username,
      };

      await logAudit(
        actor,
        "crosstrade_entry",
        `@${
          actor.name
        } inserted a new crosstrade in account (${accountName} - #${bot_account_id})${
          deduct_from_wallet
            ? bypass_wallet_balance !== undefined &&
              bypass_wallet_balance !== null
              ? ` with wallet bypass to ${bypass_wallet_balance}`
              : ` with wallet deduction of ${deducted_amount}`
            : ""
        }`,
        {
          crosstrade_id: crosstradeId,
          transaction_id: normalizedTransactionId,
          sold_currencies: soldCurrenciesValue,
          wallet_deduction: deduct_from_wallet ? deducted_amount : null,
          wallet_bypass: deduct_from_wallet ? bypass_wallet_balance : null,
        }
      );

      return NextResponse.json(
        {
          success: true,
          message: "Cross trade created successfully",
        },
        { status: 201 }
      );
    } catch (dbError: unknown) {
      if (connection) {
        await connection.rollback();
      }
      console.error("Database error:", dbError);
      throw dbError;
    }
  } catch (error: unknown) {
    console.error("Error processing cross trade:", error);

    return NextResponse.json(
      {
        success: false,
        error: "Internal server error",
        message: error instanceof Error ? error.message : "Unknown error",
        details: error instanceof Error ? error.stack : undefined,
      },
      { status: 500 }
    );
  } finally {
    if (connection) {
      try {
        connection.release();
      } catch (releaseError) {
        console.error("Error releasing connection:", releaseError);
      }
    }
  }
}
