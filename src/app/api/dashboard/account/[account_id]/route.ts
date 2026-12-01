/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from "next/server";
import { initServer, db } from "../../../../../lib/Database/main.db";
import { getServerSession } from "next-auth";
import { authOptions } from "../../../auth/[...nextauth]/route";
import { getRedis } from "../../../../../lib/Redis/redis";
import { SINGLE_USER_DASHBOARD_TTL } from "../../../../../utils/Redis/redisTTL";
import getUserSingleAccountDashboardRedisKey from "../../../../../utils/Redis/getUserSingleAccountDashboardRedisKey";

export interface BotAccountResponse {
  id: string;
  name: string;
  account_uid: string | null;
  created_at: string;
  updated_at: string;
  selected_bots: SelectedBotResponse[];
  trade_count: number;
}

interface SelectedBotResponse {
  name: string;
  currency_name: string;
  balance: number;
  last_crosstraded_at: string | null;
  last_currency_crosstraded_at: string | null;
  voted_at: string | null;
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

    if (!accountId) {
      return NextResponse.json(
        { error: "Account ID is required" },
        { status: 400 }
      );
    }

    await initServer();
    const redis = getRedis();
    const cacheKey = `${getUserSingleAccountDashboardRedisKey()}:${
      session.user.id
    }:${accountId}`;

    const cached = await redis.get<BotAccountResponse>(cacheKey);
    if (cached) {
      return NextResponse.json(
        { success: true, data: cached },
        { status: 200 }
      );
    }

    const pool = db();

    // First, get the bot account details
    const [accountResults] = await pool.execute<any[]>(
      `SELECT 
        ba.id,
        ba.name,
        ba.account_uid,
        ba.created_at,
        ba.updated_at
       FROM bot_accounts ba
       WHERE ba.user_id = ? AND ba.id = ?`,
      [session.user.id, accountId]
    );

    if (!Array.isArray(accountResults) || accountResults.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Account not found or you don't have permission to access it",
        },
        { status: 404 }
      );
    }

    // Then, get only NON-blacklisted selected bots
    const [botResults] = await pool.execute<any[]>(
      `SELECT 
        sb.name as selected_bot_name,
        sb.currency_name,
        sb.balance,
        sb.last_crosstraded_at,
        sb.last_currency_crosstraded_at,
        sb.voted_at
       FROM selected_bot sb
       WHERE sb.bot_account_id = ? AND (sb.blacklisted = FALSE OR sb.blacklisted IS NULL)
       ORDER BY sb.name ASC`,
      [accountId]
    );

    // Get trade count
    const [tradeCountResult] = await pool.execute<any[]>(
      `SELECT COUNT(*) as total_trades FROM crosstrades WHERE bot_account_id = ?`,
      [accountId]
    );

    const trade_count =
      tradeCountResult && Array.isArray(tradeCountResult) && tradeCountResult[0]
        ? Number(tradeCountResult[0].total_trades) || 0
        : 0;

    // Build the account object
    const account: BotAccountResponse = {
      id: accountResults[0].id,
      name: accountResults[0].name,
      account_uid: accountResults[0].account_uid,
      created_at: accountResults[0].created_at,
      updated_at: accountResults[0].updated_at,
      selected_bots: [],
      trade_count,
    };

    // Add only non-blacklisted bots
    if (Array.isArray(botResults)) {
      botResults.forEach((row) => {
        if (row.selected_bot_name) {
          account.selected_bots.push({
            name: row.selected_bot_name,
            currency_name: row.currency_name,
            balance: row.balance || 0,
            last_crosstraded_at: row.last_crosstraded_at,
            last_currency_crosstraded_at: row.last_currency_crosstraded_at,
            voted_at: row.voted_at,
          });
        }
      });
    }

    await redis.set(cacheKey, account, { ex: SINGLE_USER_DASHBOARD_TTL });

    return NextResponse.json({ success: true, data: account }, { status: 200 });
  } catch (error: unknown) {
    console.error("Error fetching bot account:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
