"use client";

import { useEffect, useRef } from "react";
import axios from "axios";
import { getSession, signOut, useSession } from "next-auth/react";
import { usePathname, useRouter } from "next/navigation";

/** Pages that require a session; keep in sync with src/proxy.ts. */
const PROTECTED_PREFIXES = ["/dashboard", "/admin", "/choose"];

function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * @brief Turns a revoked session into a real logout on the device that held it.
 *
 * Every protected API calls `getServerSession()`, whose `jwt` callback rejects a
 * revoked `user_sessions` row and makes the session `null`. This component then
 * clears the cookie and sends the browser to /login. It also catches the plain
 * 401 that the API returns, but only signs out when /api/auth/session is empty
 * too (a wrong current password on the change-password form also returns 401).
 */
export default function SessionGuard() {
  const pathname = usePathname();
  const router = useRouter();
  const { status } = useSession();
  const signingOut = useRef(false);

  useEffect(() => {
    const interceptorId = axios.interceptors.response.use(
      (response) => response,
      async (error) => {
        const statusCode = error?.response?.status;

        if (statusCode !== 401 || typeof window === "undefined") {
          return Promise.reject(error);
        }

        if (signingOut.current) return Promise.reject(error);

        try {
          const session = await getSession();

          if (
            !session &&
            !signingOut.current &&
            isProtectedPath(window.location.pathname)
          ) {
            signingOut.current = true;
            await signOut({ callbackUrl: "/login?reason=session_revoked" });
          }
        } catch {
          // Network hiccup: leave the original 401 to the caller.
        }

        return Promise.reject(error);
      },
    );

    return () => axios.interceptors.response.eject(interceptorId);
  }, []);

  useEffect(() => {
    if (status === "unauthenticated" && isProtectedPath(pathname)) {
      router.replace("/login?reason=session_revoked");
    }
  }, [status, pathname, router]);

  return null;
}
