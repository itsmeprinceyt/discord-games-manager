"use client";
import { useState, useEffect, useCallback, useSyncExternalStore } from "react";
import { SIDEBAR_STATE_KEY } from "../utils/main.util";

/** Matches Tailwind's `lg` breakpoint (1024px) where the drawer becomes a rail. */
const MOBILE_MEDIA_QUERY = "(max-width: 1023px)";

const subscribeToMobileQuery = (onStoreChange: () => void) => {
  const mediaQuery = window.matchMedia(MOBILE_MEDIA_QUERY);
  mediaQuery.addEventListener("change", onStoreChange);
  return () => mediaQuery.removeEventListener("change", onStoreChange);
};

const getMobileSnapshot = () => window.matchMedia(MOBILE_MEDIA_QUERY).matches;
const getMobileServerSnapshot = () => false;

export function useSidebarStateCustom() {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [isMobileOpen, setIsMobileOpen] = useState<boolean>(false);
  const isMobile = useSyncExternalStore(
    subscribeToMobileQuery,
    getMobileSnapshot,
    getMobileServerSnapshot,
  );
  const [isInitialized, setIsInitialized] = useState<boolean>(false);

  useEffect(() => {
    const load = () => {
      const saved = localStorage.getItem(SIDEBAR_STATE_KEY);
      if (saved !== null) {
        setIsCollapsed(JSON.parse(saved));
      }
      setIsInitialized(true);
    };
    load();
  }, []);

  // Close the drawer when the viewport grows back into the desktop rail so a
  // stale open state cannot leak across breakpoints.
  useEffect(() => {
    const mediaQuery = window.matchMedia(MOBILE_MEDIA_QUERY);
    const handleChange = (event: MediaQueryListEvent) => {
      if (!event.matches) setIsMobileOpen(false);
    };
    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  const toggleCollapsed = useCallback(() => {
    setIsCollapsed((prev) => {
      const newState = !prev;
      localStorage.setItem(SIDEBAR_STATE_KEY, JSON.stringify(newState));
      return newState;
    });
  }, []);

  return {
    isCollapsed,
    setIsCollapsed: toggleCollapsed,
    isMobileOpen,
    setIsMobileOpen,
    isMobile,
    isInitialized,
  };
}
