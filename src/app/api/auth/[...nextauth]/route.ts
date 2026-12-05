/* eslint-disable @typescript-eslint/no-explicit-any */
import NextAuth, {
  NextAuthOptions,
  DefaultSession,
  DefaultUser,
} from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { initServer, db } from "../../../../lib/Database/main.db";
import type { Pool } from "mysql2/promise";
import { getCurrentDateTime } from "../../../../utils/Variables/getDateTime.util";
import bcrypt from "bcryptjs";
import {
  isEmail,
  sanitizeString,
} from "../../../../utils/Validator/NextAuth.util";
import { CREDENTIALS_SESSION_TTL } from "../../../../utils/TTL";
import {
  LoginCooldownError,
  getLockMessage,
  getLoginLockState,
  recordFailedLogin,
} from "../../../../utils/Auth/LoginCooldown.util";
import {
  SessionRevokedError,
  createUserSession,
  findActiveUserSession,
  getUserSessionMetaFromHeaders,
  purgeExpiredUserSessions,
  revokeUserSession,
  touchUserSession,
} from "../../../../utils/Auth/UserSession.util";

let pool: Pool | null = null;
async function getPool(): Promise<Pool> {
  if (!pool) {
    await initServer();
    pool = db();
  }
  return pool;
}

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      username: string;
      email: string;
      is_admin?: boolean;
      is_banned?: boolean;
      created_at?: Date;
      updated_at?: Date | null;
    } & DefaultSession["user"];
  }

  interface User extends DefaultUser {
    id: string;
    username: string;
    email: string;
    is_admin?: boolean;
    is_banned?: boolean;
    created_at?: Date;
    updated_at?: Date | null;
    /** Row id in `user_sessions`, created by the credentials provider. */
    session_id?: string;
  }
}

const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
    maxAge: CREDENTIALS_SESSION_TTL,
  },
  // Without this the signed JWT keeps next-auth's 30-day default expiry and
  // would die long before the 6-month session cookie does.
  jwt: {
    maxAge: CREDENTIALS_SESSION_TTL,
  },
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        identifier: {
          label: "Email or Username",
          type: "text",
          placeholder: "Enter your email or username",
        },
        password: {
          label: "Password",
          type: "password",
        },
      },
      async authorize(credentials, req) {
        if (!credentials?.identifier || !credentials?.password) {
          throw new Error("Email/Username and password are required");
        }

        const identifier = sanitizeString(credentials.identifier);
        const password = sanitizeString(credentials.password);

        try {
          const pool = await getPool();
          let user = null;

          if (isEmail(identifier)) {
            const [rowsByEmail] = await pool.execute<any[]>(
              "SELECT id, username, email, password_hash, is_admin, is_banned, failed_login_attempts, login_locked_until, created_at, updated_at FROM users WHERE LOWER(email) = ?",
              [identifier.toLowerCase()],
            );

            if (Array.isArray(rowsByEmail) && rowsByEmail.length > 0) {
              user = rowsByEmail[0];
            }
          } else {
            const [rowsByUsername] = await pool.execute<any[]>(
              "SELECT id, username, email, password_hash, is_admin, is_banned, failed_login_attempts, login_locked_until, created_at, updated_at FROM users WHERE LOWER(username) = ?",
              [identifier.toLowerCase()],
            );

            if (Array.isArray(rowsByUsername) && rowsByUsername.length > 0) {
              user = rowsByUsername[0];
            }
          }

          if (!user) {
            throw new Error("Invalid credentials");
          }

          // Cooldown: 5 wrong passwords lock the account for 24 hours. The
          // lock is checked before hashing so a locked account never even
          // reaches bcrypt, and it also blocks the *correct* password.
          const lockState = getLoginLockState(user);
          if (lockState.locked) {
            throw new LoginCooldownError(getLockMessage(lockState.remainingMs));
          }

          const isValidPassword = await bcrypt.compare(
            password,
            user.password_hash,
          );

          if (!isValidPassword) {
            const failure = await recordFailedLogin(pool, user.id);

            if (failure.locked) {
              throw new LoginCooldownError(
                "Too many failed login attempts. Your account is locked for 24 hours.",
              );
            }

            throw new Error("Invalid credentials");
          }

          // Successful sign-in clears the counter and any expired lock.
          const now = getCurrentDateTime();
          await pool.execute(
            `UPDATE users
                SET updated_at = ?,
                    failed_login_attempts = 0,
                    login_locked_until = NULL
              WHERE id = ?`,
            [now, user.id],
          );

          // One row per device: a phone and a PC signing in at the same time
          // produce two independent rows, so neither login replaces the other.
          const userSession = await createUserSession(
            pool,
            user.id,
            getUserSessionMetaFromHeaders(req?.headers ?? {}),
          );

          // Opportunistic cleanup of every expired row; a failure here must
          // never block sign-in. `expires_at` is indexed, so this stays cheap.
          await purgeExpiredUserSessions(pool).catch((error) => {
            console.error("Expired session cleanup error:", error);
          });

          return {
            id: user.id,
            username: user.username,
            email: user.email,
            is_admin: user.is_admin,
            is_banned: user.is_banned,
            created_at: user.created_at,
            updated_at: user.updated_at,
            session_id: userSession.id,
          };
        } catch (error: any) {
          // The cooldown message is meant for the user (NextAuth forwards
          // `error.message` to the login page) — never mask it.
          if (error instanceof LoginCooldownError) {
            throw error;
          }

          console.error("Authorization error:", error.message);

          if (error.message.includes("credentials")) {
            throw new Error("Invalid email/username or password");
          }

          throw new Error("Authentication failed. Please try again.");
        }
      },
    }),
  ],
  pages: {
    signIn: "/login",
    error: "/login",
  },

  events: {
    /** A normal logout also retires the row, so a stolen cookie cannot outlive it. */
    async signOut({ token }) {
      const sid = (token as any)?.sid;
      if (!sid) return;

      try {
        const pool = await getPool();
        await revokeUserSession(pool, sid, "logout");
      } catch (error) {
        console.error("Session revoke on sign-out error:", error);
      }
    },
  },

  callbacks: {
    async jwt({ token, user, trigger }) {
      const t = token as any;

      if (user) {
        t.id = user.id;
        t.username = user.username;
        t.email = user.email;
        t.is_admin = user.is_admin;
        t.is_banned = user.is_banned;
        t.created_at = user.created_at;
        t.updated_at = user.updated_at;
        // The JWT is a pointer to the session row, not the session itself.
        t.sid = user.session_id;
      } else {
        // The signature only proves *who* signed in; the row proves the
        // session is still allowed to exist. This callback runs on every
        // getServerSession() call, so a revoked device loses access on its
        // very next request - no matter which API it calls.
        if (!t.sid) {
          throw new SessionRevokedError(
            "Session is no longer valid. Please sign in again.",
          );
        }

        try {
          const pool = await getPool();
          const userSession = await findActiveUserSession(pool, t.sid);

          if (!userSession) {
            throw new SessionRevokedError(
              "Session is no longer valid. Please sign in again.",
            );
          }

          // Sliding expiration, throttled to at most one write every 5 minutes.
          await touchUserSession(pool, userSession);
        } catch (error) {
          if (error instanceof SessionRevokedError) throw error;

          // A database hiccup must not sign everybody out; log and trust the JWT.
          console.error("Session validation error:", error);
        }
      }

      if (trigger === "update") {
        try {
          const pool = await getPool();
          const [rows] = await pool.execute<any[]>(
            "SELECT id, username, email, created_at, updated_at FROM users WHERE id = ?",
            [t.id],
          );

          if (Array.isArray(rows) && rows.length > 0) {
            const dbUser = rows[0];
            t.username = dbUser.username ?? t.username;
            t.email = dbUser.email ?? t.email;
            t.updated_at = dbUser.updated_at;
          }
        } catch (error) {
          console.error("Error updating JWT:", error);
        }
      }

      return t;
    },

    async session({ session, token }) {
      const t = token as any;

      if (session.user) {
        session.user.id = t.id;
        session.user.username = t.username;
        session.user.email = t.email;
        session.user.is_admin = t.is_admin;
        session.user.is_banned = t.is_banned;
        session.user.created_at = t.created_at;
        session.user.updated_at = t.updated_at;
      }

      return session;
    },

    async redirect({ url, baseUrl }) {
      if (url.startsWith(baseUrl)) return url;
      return baseUrl + "/dashboard";
    },
  },

  secret: process.env.NEXTAUTH_SECRET,
  debug: process.env.NODE_ENV === "development",
  logger: {
    // A revoked session is an expected outcome, not an application error.
    // Without this filter every poll from a logged-out device prints a stack trace.
    error(code, metadata) {
      const errorInstance =
        metadata instanceof Error
          ? metadata
          : (metadata as { error?: unknown } | undefined)?.error;

      if (code === "JWT_SESSION_ERROR" && errorInstance instanceof SessionRevokedError) {
        return;
      }

      console.error(code, metadata);
    },
    warn(code) {
      console.warn(code);
    },
    debug(code, metadata) {
      if (process.env.NODE_ENV === "development") {
        console.debug(code, metadata);
      }
    },
  },
};

const handler = NextAuth(authOptions);
export { handler as GET, handler as POST };
export { authOptions };
