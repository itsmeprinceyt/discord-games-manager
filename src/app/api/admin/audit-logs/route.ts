/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { initServer, db } from "../../../../lib/Database/main.db";
import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]/route";
import { parsePagination } from "../../../../utils/Variables/pagination.util";

/**
 * Admins type what they see: "@jhunjhun" for a username (stored bare in
 * actor_name), mixed case, stray spaces. Normalising here keeps the search box
 * free of rules the user would have to remember.
 */
function normalizeSearch(raw: string | null): string {
  if (!raw) return "";
  return raw.trim().replace(/^[@#]+/, "").replace(/\s+/g, " ").toLowerCase();
}

/** LIKE treats % and _ as wildcards, so a search for "50%" must not match everything. */
function escapeLike(term: string): string {
  return term.replace(/([\\%_])/g, "\\$1");
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);

    if (!session) {
      return NextResponse.json(
        { error: "Unauthorized - Please log in" },
        { status: 401 }
      );
    }

    if (!session.user.is_admin) {
      return NextResponse.json(
        { error: "Forbidden - Admin access required" },
        { status: 403 }
      );
    }

    const searchParams = request.nextUrl.searchParams;
    // TiDB rejects `LIMIT ?` / `OFFSET ?` (1210) — page values are clamped and inlined.
    const {
      page: currentPage,
      limit: itemsPerPage,
      offset,
    } = parsePagination(searchParams);
    const userId = searchParams.get("userId");
    const email = searchParams.get("email");
    const username = searchParams.get("username");
    const action = searchParams.get("action");
    const fromDate = searchParams.get("fromDate");
    const toDate = searchParams.get("toDate");
    const search = searchParams.get("q");


    await initServer();
    const pool = db();

    const whereConditions: string[] = [];
    const queryParams: any[] = [];

    // audit_logs has no `user_id` column: the actor and the target are stored
    // separately (actor_user_id / target_user_id).
    if (userId) {
      whereConditions.push("(actor_user_id = ? OR target_user_id = ?)");
      queryParams.push(userId, userId);
    }

    // TiDB's default collation is utf8mb4_bin: LOWER() preserves the MySQL
    // case-insensitive search behaviour.
    //
    // One free-text box matching everything worth typing: the "@name" that is
    // shown in the UI, an email, an action, a description, or a user id.
    const searchTerm = normalizeSearch(search);
    if (searchTerm) {
      const like = `%${escapeLike(searchTerm)}%`;
      whereConditions.push(
        `(LOWER(actor_name) LIKE ?
          OR LOWER(actor_email) LIKE ?
          OR LOWER(description) LIKE ?
          OR LOWER(action_type) LIKE ?
          OR LOWER(COALESCE(actor_user_id, '')) LIKE ?
          OR LOWER(COALESCE(target_user_id, '')) LIKE ?)`
      );
      queryParams.push(like, like, like, like, like, like);
    }

    // Column-specific params are still honoured for callers that filter on one
    // field, and get the same "@" normalisation as the free-text search.
    const usernameTerm = normalizeSearch(username);
    if (usernameTerm) {
      whereConditions.push("LOWER(actor_name) LIKE ?");
      queryParams.push(`%${escapeLike(usernameTerm)}%`);
    }

    const emailTerm = email?.trim().toLowerCase();
    if (emailTerm) {
      whereConditions.push("LOWER(actor_email) LIKE ?");
      queryParams.push(`%${escapeLike(emailTerm)}%`);
    }

    if (action) {
      whereConditions.push("action_type = ?");
      queryParams.push(action);
    }

    // A <input type="date"> carries no time part, so the bounds are widened to
    // whole days instead of stopping at midnight / starting past the morning.
    if (fromDate) {
      whereConditions.push("performed_at >= ?");
      queryParams.push(
        /^\d{4}-\d{2}-\d{2}$/.test(fromDate) ? `${fromDate} 00:00:00` : fromDate
      );
    }

    if (toDate) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
        whereConditions.push("performed_at < DATE_ADD(?, INTERVAL 1 DAY)");
        queryParams.push(`${toDate} 00:00:00`);
      } else {
        whereConditions.push("performed_at <= ?");
        queryParams.push(toDate);
      }
    }

    const whereClause =
      whereConditions.length > 0
        ? "WHERE " + whereConditions.join(" AND ")
        : "";

    const countQuery = `
      SELECT COUNT(*) as total 
      FROM audit_logs 
      ${whereClause}
    `;

    const [countResult] = await pool.query<any[]>(
      countQuery,
      queryParams.length > 0 ? queryParams : []
    );

    const totalItems = countResult[0].total;
    const totalPages = Math.ceil(totalItems / itemsPerPage);

    const logsQuery = `
      SELECT * FROM audit_logs 
      ${whereClause}
      ORDER BY performed_at DESC 
      LIMIT ${itemsPerPage} OFFSET ${offset}
    `;

    const [auditLogs] = await pool.query<any[]>(
      logsQuery,
      queryParams.length > 0 ? queryParams : []
    );

    const parsedLogs = auditLogs.map((log) => {
      let meta = null;

      try {
        if (log.meta) {
          if (typeof log.meta === "string") {
            meta = JSON.parse(log.meta);
          } else if (typeof log.meta === "object") {
            meta = log.meta;
          }
        }
      } catch (error) {
        console.error("Error parsing meta for log", log.id, ":", error);
        meta = null;
      }

      return {
        ...log,
        meta,
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        logs: parsedLogs,
        pagination: {
          current_page: currentPage,
          items_per_page: itemsPerPage,
          total_items: totalItems,
          total_pages: totalPages,
          has_next: currentPage < totalPages,
          has_previous: currentPage > 1,
        },
      },
    });
  } catch (error: unknown) {
    console.error("Audit logs API error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Internal server error",
      },
      { status: 500 }
    );
  }
}
