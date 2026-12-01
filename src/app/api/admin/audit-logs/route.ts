/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { initServer, db } from "../../../../lib/Database/main.db";
import { getServerSession } from "next-auth";
import { authOptions } from "../../auth/[...nextauth]/route";
import { parsePagination } from "../../../../utils/Variables/pagination.util";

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
    if (email) {
      whereConditions.push("LOWER(actor_email) LIKE ?");
      queryParams.push(`%${email.trim().toLowerCase()}%`);
    }

    if (username) {
      whereConditions.push("LOWER(actor_name) LIKE ?");
      queryParams.push(`%${username.trim().toLowerCase()}%`);
    }

    if (action) {
      whereConditions.push("action_type = ?");
      queryParams.push(action);
    }

    if (fromDate) {
      whereConditions.push("performed_at >= ?");
      queryParams.push(fromDate);
    }

    if (toDate) {
      whereConditions.push("performed_at <= ?");
      queryParams.push(toDate);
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
