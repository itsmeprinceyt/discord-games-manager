"use client";
import { SessionProvider } from "next-auth/react";

export function SessionProviderNextAuth({
  children,
}: {
  children: React.ReactNode;
}) {
  // Poll every minute so a session revoked on another device is noticed even
  // while the tab sits idle. SessionGuard turns that into a redirect to /login.
  return <SessionProvider refetchInterval={60}>{children}</SessionProvider>;
}
