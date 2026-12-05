"use client";
import Link from "next/link";
import {
  LayoutDashboard,
  Settings,
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  BarChart3,
  TriangleDashed,
  CircleDashed,
  Database,
  NotebookPen,
  Lightbulb,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { useSidebarStateCustom } from "../../../hooks/useSideBarStateCustom";

const userNavItems = [
  {
    title: "Dashboard",
    href: "/dashboard",
    icon: <LayoutDashboard className="h-5 w-5" />,
  },
  {
    title: "Analytics & Reports",
    href: "/dashboard/analytics-logs",
    icon: <BarChart3 className="h-5 w-5" />,
  },
  {
    title: "Crosstrade Logs",
    href: "/dashboard/crosstrade-logs",
    icon: <TriangleDashed className="h-5 w-5" />,
  },
  {
    title: "Currency Crosstrade Logs",
    href: "/dashboard/currency-crosstrade-logs",
    icon: <CircleDashed className="h-5 w-5" />,
  },
  {
    title: "Manage Accounts",
    href: "/dashboard/accounts",
    icon: <Database className="h-5 w-5" />,
  },
  {
    title: "My Notes",
    href: "/dashboard/todo",
    icon: <NotebookPen className="h-5 w-5" />,
  },
  {
    title: "Suggestions",
    href: "/dashboard/suggestions",
    icon: <Lightbulb className="h-5 w-5" />,
  },
  {
    title: "Settings",
    href: "/dashboard/settings",
    icon: <Settings className="h-5 w-5" />,
  },
  {
    title: "Help & Support",
    href: "/dashboard/help",
    icon: <HelpCircle className="h-5 w-5" />,
  },
];

export default function UserSidebar() {
  const pathname = usePathname();
  const {
    isCollapsed,
    setIsCollapsed,
    isMobileOpen,
    setIsMobileOpen,
    isMobile,
    isInitialized,
  } = useSidebarStateCustom();

  // Prevent flash of incorrect state
  if (!isInitialized) {
    return null; // Or return a loading skeleton
  }

  // The mobile drawer is always expanded (icons + labels); the persisted
  // collapse preference only applies to the desktop rail.
  const isRailCollapsed = isCollapsed && !isMobile;

  return (
    <>
      {/* Mobile Toggle Button */}
      <button
        onClick={() => setIsMobileOpen(!isMobileOpen)}
        className="lg:hidden fixed bottom-4 left-4 z-50 p-2 bg-black border border-stone-800 rounded text-white cursor-pointer"
        aria-label={isMobileOpen ? "Close sidebar" : "Open sidebar"}
      >
        {isMobileOpen ? (
          <X className="h-5 w-5" />
        ) : (
          <Menu className="h-5 w-5" />
        )}
      </button>

      {/* Sidebar */}
      <div
        className={`
        ${
          isRailCollapsed ? "w-16" : "w-64"
        } min-h-screen bg-black border-r border-stone-800 p-2
        transition-all duration-300
        fixed lg:relative z-40
        ${isMobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}
      `}
      >
        {/* Toggle Button */}
        <button
          onClick={setIsCollapsed}
          className="hidden lg:flex absolute top-4 -right-3 bg-black border border-stone-800 rounded-full p-1 text-stone-400 hover:text-white transition-colors cursor-pointer"
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {isCollapsed ? (
            <ChevronRight className="h-4 w-4" />
          ) : (
            <ChevronLeft className="h-4 w-4" />
          )}
        </button>

        {/* Navigation */}
        <nav className="space-y-2">
          {userNavItems.map((item) => {
            const isActive =
              item.href === "/dashboard"
                ? pathname === "/dashboard/"
                : pathname === item.href ||
                  pathname.startsWith(item.href + "/");

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center ${
                  isRailCollapsed ? "justify-center px-2" : "space-x-3 px-4"
                } py-3 rounded-md transition-colors group ${
                  isActive
                    ? "bg-blue-600/20 text-blue-400 border border-blue-800/50"
                    : "text-stone-400 hover:text-white hover:bg-stone-800/30"
                }`}
                onClick={() => setIsMobileOpen(false)}
              >
                {item.icon}

                {/* Tooltip for collapsed state */}
                {isRailCollapsed && (
                  <div className="absolute left-full ml-2 px-2 py-1 bg-black border border-stone-800 rounded text-xs text-white whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                    {item.title}
                  </div>
                )}

                {!isRailCollapsed && (
                  <span className="text-sm font-medium">{item.title}</span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Overlay for mobile */}
      {isMobileOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/50 z-30"
          onClick={() => setIsMobileOpen(false)}
        />
      )}
    </>
  );
}
