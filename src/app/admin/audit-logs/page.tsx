"use client";
import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  X,
  Calendar,
  User,
  Hash,
  Shield,
  AlertCircle,
  CheckCircle,
  UserPlus,
  RefreshCw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import axios from "axios";
import type { AuditLog, AuditLogsResponse } from "../../../types/DTO/Audit.DTO";
import {
  formatActionType,
  getAuditActionStatus,
  getAuditStatusBg,
  getAuditStatusColor,
} from "../../../utils/Variables/auditDisplay.util";
import PageWrapper from "../../(components)/PageWrapper";
import getAxiosErrorMessage from "../../../utils/Variables/getAxiosError.util";
import toast from "react-hot-toast";
import { formatDate, formatDateTime } from "../../../utils/main.util";
import Loader from "../../(components)/Loader";
import { BLUE_Button, STONE_Button } from "../../../utils/CSS/Button.util";

const ACTION_TYPES = [
  { value: "", label: "All Actions" },
  { value: "user_signup", label: "User Signup" },
  { value: "user_update", label: "User Update" },
  { value: "user_ban", label: "User Ban" },
  { value: "user_unban", label: "User Unban" },
  { value: "game_account_create", label: "Game Account Create" },
  { value: "game_account_update", label: "Game Account Update" },
  { value: "game_account_delete", label: "Game Account Delete" },
  { value: "system", label: "System" },
  { value: "admin_action", label: "Admin Action" },
  { value: "user_action", label: "User Action" },
  { value: "crosstrade_entry", label: "Crosstrade Entry" },
  { value: "crosstrade_update", label: "Crosstrade Update" },
  { value: "wallet_update", label: "Wallet Update" },
  { value: "vote_trigger", label: "Vote Trigger" },
];

const ITEMS_PER_PAGE_OPTIONS = [10, 20, 50, 100];

type AuditFilters = {
  q: string;
  action: string;
  fromDate: string;
  toDate: string;
};

const EMPTY_FILTERS: AuditFilters = {
  q: "",
  action: "",
  fromDate: "",
  toDate: "",
};

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState<boolean>(false);
  const [expandedLogs, setExpandedLogs] = useState<Set<string>>(new Set());
  const [isInitialLoad, setIsInitialLoad] = useState<boolean>(true);

  const searchTimerRef = useRef<NodeJS.Timeout | null>(null);

  const [pagination, setPagination] = useState({
    current_page: 1,
    items_per_page: 20,
    total_items: 0,
    total_pages: 0,
    has_next: false,
    has_previous: false,
  });

  const [filters, setFilters] = useState<AuditFilters>(EMPTY_FILTERS);

  const toggleLogExpansion = (logId: string) => {
    setExpandedLogs((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(logId)) {
        newSet.delete(logId);
      } else {
        newSet.add(logId);
      }
      return newSet;
    });
  };

  const fetchLogs = useCallback(
    async (
      page: number,
      filterParams = filters,
      itemsPerPage = pagination.items_per_page,
    ) => {
      // Prevent fetching if page is invalid
      if (
        page < 1 ||
        (pagination.total_pages > 0 && page > pagination.total_pages)
      ) {
        return;
      }

      try {
        setLoading(true);
        setError(null);

        const params = new URLSearchParams();
        params.append("page", page.toString());
        params.append("limit", itemsPerPage.toString());

        if (filterParams.q.trim()) params.append("q", filterParams.q.trim());
        if (filterParams.action) params.append("action", filterParams.action);
        if (filterParams.fromDate)
          params.append("fromDate", filterParams.fromDate);
        if (filterParams.toDate) params.append("toDate", filterParams.toDate);

        const response = await axios.get<AuditLogsResponse>(
          `/api/admin/audit-logs?${params.toString()}`,
        );

        if (response.data.success) {
          setLogs(response.data.data.logs);
          setPagination(response.data.data.pagination);
          setExpandedLogs(new Set());
        }
      } catch (err: unknown) {
        const message = getAxiosErrorMessage(err, "Error fetching audit logs");
        toast.error(message);
        setError(message);
      } finally {
        setLoading(false);
        setIsInitialLoad(false);
      }
    },
    [filters, pagination.items_per_page, pagination.total_pages],
  );

  const handleSearch = useCallback(
    (value: string) => {
      const updatedFilters = { ...filters, q: value };
      setFilters(updatedFilters);

      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current);
      }

      searchTimerRef.current = setTimeout(() => {
        fetchLogs(1, updatedFilters);
      }, 350);
    },
    [filters, fetchLogs],
  );

  /** Enter / the clear button should not wait out the debounce. */
  const searchNow = useCallback(
    (nextFilters = filters) => {
      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current);
      }
      fetchLogs(1, nextFilters);
    },
    [filters, fetchLogs],
  );

  const handleFilterChange = useCallback(
    (field: keyof AuditFilters, value: string) => {
      const newFilters = { ...filters, [field]: value };
      setFilters(newFilters);
      fetchLogs(1, newFilters);
    },
    [filters, fetchLogs],
  );

  const clearFilters = useCallback(() => {
    if (searchTimerRef.current) {
      clearTimeout(searchTimerRef.current);
    }
    setFilters(EMPTY_FILTERS);
    fetchLogs(1, EMPTY_FILTERS);
  }, [fetchLogs]);

  const handlePageChange = useCallback(
    (newPage: number) => {
      if (
        newPage >= 1 &&
        newPage <= pagination.total_pages &&
        newPage !== pagination.current_page
      ) {
        fetchLogs(newPage);
      }
    },
    [pagination.total_pages, pagination.current_page, fetchLogs],
  );

  const handleItemsPerPageChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const newLimit = parseInt(e.target.value);
      setPagination((prev) => ({ ...prev, items_per_page: newLimit }));
      fetchLogs(1, filters, newLimit);
    },
    [filters, fetchLogs],
  );

  useEffect(() => {
    if (isInitialLoad) {
      fetchLogs(1);
    }
  }, [isInitialLoad, fetchLogs]);

  useEffect(() => {
    return () => {
      if (searchTimerRef.current) {
        clearTimeout(searchTimerRef.current);
      }
    };
  }, []);

  const getActionIcon = (actionType: AuditLog["action_type"]) => {
    switch (actionType) {
      case "user_signup":
        return <UserPlus className="h-4 w-4" />;
      case "user_update":
        return <User className="h-4 w-4" />;
      case "user_ban":
      case "user_unban":
      case "admin_action":
        return <Shield className="h-4 w-4" />;
      case "game_account_create":
      case "game_account_update":
      case "game_account_delete":
        return <Hash className="h-4 w-4" />;
      case "crosstrade_entry":
      case "crosstrade_update":
      case "wallet_update":
      case "vote_trigger":
        return <RefreshCw className="h-4 w-4" />;
      case "system":
        return <AlertCircle className="h-4 w-4" />;
      default:
        return <CheckCircle className="h-4 w-4" />;
    }
  };

  const getPageNumbers = useCallback(() => {
    const totalPages = pagination.total_pages;
    const currentPage = pagination.current_page;
    const maxVisible = 5;

    if (totalPages <= maxVisible) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    if (currentPage <= 3) {
      return [1, 2, 3, 4, 5];
    }

    if (currentPage >= totalPages - 2) {
      return [
        totalPages - 4,
        totalPages - 3,
        totalPages - 2,
        totalPages - 1,
        totalPages,
      ];
    }

    return [
      currentPage - 2,
      currentPage - 1,
      currentPage,
      currentPage + 1,
      currentPage + 2,
    ];
  }, [pagination.total_pages, pagination.current_page]);

  // Everything currently narrowing the list, as removable chips: an empty
  // result should never leave the admin guessing which filter hid the rows.
  const activeChips: { key: keyof AuditFilters; label: string; value: string }[] =
    [];
  if (filters.q.trim()) {
    activeChips.push({ key: "q", label: "Search", value: filters.q.trim() });
  }
  if (filters.action) {
    activeChips.push({
      key: "action",
      label: "Action",
      value:
        ACTION_TYPES.find((action) => action.value === filters.action)?.label ??
        filters.action,
    });
  }
  if (filters.fromDate) {
    activeChips.push({
      key: "fromDate",
      label: "From",
      value: filters.fromDate,
    });
  }
  if (filters.toDate) {
    activeChips.push({ key: "toDate", label: "To", value: filters.toDate });
  }

  const activeFilterCount = activeChips.length;
  const invalidDateRange =
    Boolean(filters.fromDate && filters.toDate) &&
    filters.fromDate > filters.toDate;

  const removeFilter = (key: keyof AuditFilters) => {
    const updated = { ...filters, [key]: "" };
    setFilters(updated);
    searchNow(updated);
  };

  return (
    <PageWrapper withSidebar sidebarRole="admin">
      <div className="min-h-screen p-4 md:p-6">
        <div className="mb-6">
          <h1 className="text-2xl md:text-3xl font-medium text-white mb-2">
            Audit Logs
          </h1>
          <p className="text-stone-400 text-sm">
            View and search all system activities and user actions
          </p>
        </div>

        <div className="mb-6 space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-stone-500" />
              <input
                type="text"
                placeholder="Search @username, email, action or user ID..."
                value={filters.q}
                onChange={(e) => handleSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    searchNow();
                  }
                }}
                className="w-full pl-10 pr-10 py-2 bg-black/30 border border-stone-800 rounded-lg text-white placeholder-stone-500 focus:outline-none focus:border-stone-600 transition-colors"
              />
              {filters.q && (
                <button
                  onClick={() => removeFilter("q")}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              onClick={() => setShowFilters(!showFilters)}
              className={`px-4 py-2 rounded-lg border transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                showFilters
                  ? "bg-stone-700 border-stone-600 text-white"
                  : "border-stone-800 text-stone-400 hover:bg-stone-900"
              }`}
            >
              <Filter className="h-4 w-4" />
              Filters
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-medium leading-none text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>
            {activeFilterCount > 0 && (
              <button
                onClick={clearFilters}
                className="px-4 py-2 rounded-lg border border-stone-800 text-stone-400 hover:bg-stone-900 hover:text-white transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <X className="h-4 w-4" />
                Clear
              </button>
            )}
          </div>

          {activeChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {activeChips.map((chip) => (
                <span
                  key={chip.key}
                  className="inline-flex items-center gap-1.5 rounded-full border border-stone-700 bg-stone-900/60 px-3 py-1 text-xs text-stone-300"
                >
                  <span className="text-stone-500">{chip.label}:</span>
                  <span className="max-w-64 truncate">{chip.value}</span>
                  <button
                    onClick={() => removeFilter(chip.key)}
                    aria-label={`Remove ${chip.label} filter`}
                    className="text-stone-500 hover:text-white transition-colors cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {invalidDateRange && (
            <p className="flex items-center gap-2 text-xs text-amber-500">
              <AlertCircle className="h-3.5 w-3.5" />
              The From date is after the To date, so nothing can match.
            </p>
          )}

          {showFilters && (
            <div className="bg-black/30 border border-stone-800 rounded-lg p-4">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-white font-medium">Advanced Filters</h3>
                <button
                  onClick={clearFilters}
                  className="text-stone-400 hover:text-white transition-colors text-sm flex items-center gap-1 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                  Clear all
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-stone-400 text-xs mb-1">
                    Action Type
                  </label>
                  <select
                    value={filters.action}
                    onChange={(e) =>
                      handleFilterChange("action", e.target.value)
                    }
                    className="w-full px-3 py-2 bg-black/30 border border-stone-800 rounded-lg text-white focus:outline-none focus:border-stone-600 transition-colors cursor-pointer"
                  >
                    {ACTION_TYPES.map((action) => (
                      <option key={action.value} value={action.value}>
                        {action.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-stone-400 text-xs mb-1">
                    From Date
                  </label>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-stone-500" />
                    <input
                      type="date"
                      value={filters.fromDate}
                      onChange={(e) =>
                        handleFilterChange("fromDate", e.target.value)
                      }
                      className="w-full pl-10 pr-4 py-2 bg-black/30 border border-stone-800 rounded-lg text-white focus:outline-none focus:border-stone-600 transition-colors cursor-pointer"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-stone-400 text-xs mb-1">
                    To Date
                  </label>
                  <div className="relative">
                    <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-stone-500" />
                    <input
                      type="date"
                      value={filters.toDate}
                      onChange={(e) =>
                        handleFilterChange("toDate", e.target.value)
                      }
                      className="w-full pl-10 pr-4 py-2 bg-black/30 border border-stone-800 rounded-lg text-white focus:outline-none focus:border-stone-600 transition-colors cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-stone-400 text-sm">
            Showing {logs.length} of {pagination.total_items} logs
          </div>
          <div className="flex items-center gap-3">
            <label className="text-stone-400 text-sm">Show:</label>
            <select
              value={pagination.items_per_page}
              onChange={handleItemsPerPageChange}
              className="px-3 py-1 bg-black/30 border border-stone-800 rounded-lg text-white text-sm focus:outline-none focus:border-stone-600 transition-colors cursor-pointer"
            >
              {ITEMS_PER_PAGE_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading && <Loader />}

        {error && !loading && (
          <div className="mb-8 p-4 bg-red-900/20 border border-red-800 rounded-lg">
            <p className="text-red-400">Error: {error}</p>
            <button
              onClick={() => fetchLogs(pagination.current_page)}
              className="mt-2 px-4 py-2 bg-red-800 hover:bg-red-700 rounded text-sm transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && (
          <>
            <div className="bg-black/30 border border-stone-800 rounded-lg overflow-hidden">
              {logs.length === 0 ? (
                <div className="text-center py-12 text-stone-500 text-sm sm:text-base">
                  {activeFilterCount > 0 ? (
                    <div className="space-y-3">
                      <p>No audit logs match your filters.</p>
                      <button
                        onClick={clearFilters}
                        className={`px-4 py-2 rounded-lg ${STONE_Button} text-stone-300 hover:text-white text-sm transition-colors cursor-pointer`}
                      >
                        Clear filters
                      </button>
                    </div>
                  ) : (
                    "No audit logs found"
                  )}
                </div>
              ) : (
                <div className="divide-y divide-stone-800 select-text">
                  {logs.map((log) => {
                    const status = getAuditActionStatus(log.action_type);
                    const isExpanded = expandedLogs.has(log.id);

                    return (
                      <div
                        key={log.id}
                        className="p-4 hover:bg-stone-900/30 transition-colors"
                        onClick={() => toggleLogExpansion(log.id)}
                      >
                        <div className="flex items-start space-x-3">
                          <div
                            className={`p-2 rounded shrink-0 ${getAuditStatusBg(
                              status,
                            )} ${getAuditStatusColor(status)}`}
                          >
                            {getActionIcon(log.action_type)}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <div className="text-white text-sm sm:text-base wrap-break-word">
                                  {log.description ||
                                    formatActionType(log.action_type)}
                                  {log.performed_at && (
                                    <span className="ml-1 text-xs text-stone-600">
                                      ({formatDate(log.performed_at)})
                                    </span>
                                  )}
                                </div>
                                {log.meta &&
                                  Object.keys(log.meta).length > 0 && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleLogExpansion(log.id);
                                      }}
                                      className="p-1 rounded hover:bg-stone-800 transition-colors cursor-pointer"
                                    >
                                      {isExpanded ? (
                                        <ChevronUp className="h-4 w-4 text-stone-400" />
                                      ) : (
                                        <ChevronDown className="h-4 w-4 text-stone-400" />
                                      )}
                                    </button>
                                  )}
                              </div>
                              <span
                                className={`inline-flex items-center rounded px-2 py-1 text-xs ${getAuditStatusBg(
                                  status,
                                )} ${getAuditStatusColor(status)} whitespace-nowrap`}
                              >
                                {formatActionType(log.action_type)}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-stone-500 text-xs mt-2">
                              {log.actor_name && (
                                <>
                                  <span className="text-stone-400">Actor:</span>
                                  <span>{log.actor_name}</span>
                                </>
                              )}
                              {log.actor_email && (
                                <>
                                  <span className="text-stone-600">•</span>
                                  <span>{log.actor_email}</span>
                                </>
                              )}
                              {log.target_user_id && (
                                <>
                                  <span className="text-stone-600">•</span>
                                  <span className="text-stone-400">
                                    Target:
                                  </span>
                                  <span className="font-mono">
                                    {log.target_user_id}
                                  </span>
                                </>
                              )}
                              {log.performed_at && (
                                <>
                                  <span className="text-stone-600">•</span>
                                  <span>
                                    {formatDateTime(log.performed_at)}
                                  </span>
                                </>
                              )}
                            </div>

                            {isExpanded &&
                              log.meta &&
                              Object.keys(log.meta).length > 0 && (
                                <div
                                  className="mt-3 overflow-hidden transition-all duration-300 ease-in-out select-text cursor-text"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="p-3 bg-stone-900/50 rounded border border-stone-800 animate-slideDown">
                                    <h4 className="text-xs font-medium text-stone-400 mb-2">
                                      Meta Data
                                    </h4>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                                      {Object.entries(log.meta).map(
                                        ([key, value]) => (
                                          <div
                                            key={key}
                                            className="flex flex-col"
                                          >
                                            <span className="text-stone-500">
                                              {key}:
                                            </span>
                                            <span className="text-stone-300 break-all">
                                              {typeof value === "object"
                                                ? JSON.stringify(value)
                                                : String(value)}
                                            </span>
                                          </div>
                                        ),
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {pagination.total_pages > 1 && (
              <div className="mt-6 flex items-center justify-between">
                <div className="text-sm text-stone-400">
                  Page {pagination.current_page} of {pagination.total_pages}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handlePageChange(1)}
                    disabled={!pagination.has_previous}
                    className={`p-2 rounded-lg ${STONE_Button} text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer ${
                      !pagination.has_previous
                        ? "opacity-50 cursor-not-allowed"
                        : ""
                    }`}
                  >
                    <ChevronsLeft className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() =>
                      handlePageChange(pagination.current_page - 1)
                    }
                    disabled={!pagination.has_previous}
                    className={`p-2 rounded-lg ${STONE_Button} text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer ${
                      !pagination.has_previous
                        ? "opacity-50 cursor-not-allowed"
                        : ""
                    }`}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  <div className="flex items-center gap-1">
                    {getPageNumbers().map((pageNum) => (
                      <button
                        key={pageNum}
                        onClick={() => handlePageChange(pageNum)}
                        className={`w-8 h-8 rounded-lg text-sm transition-colors cursor-pointer ${
                          pagination.current_page === pageNum
                            ? `${BLUE_Button} text-white`
                            : `${STONE_Button} border border-stone-800 text-stone-400 hover:bg-stone-800`
                        }`}
                      >
                        {pageNum}
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={() =>
                      handlePageChange(pagination.current_page + 1)
                    }
                    disabled={!pagination.has_next}
                    className={`p-2 rounded-lg ${STONE_Button} text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer ${
                      !pagination.has_next
                        ? "opacity-50 cursor-not-allowed"
                        : ""
                    }`}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handlePageChange(pagination.total_pages)}
                    disabled={!pagination.has_next}
                    className={`p-2 rounded-lg ${STONE_Button} text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer ${
                      !pagination.has_next
                        ? "opacity-50 cursor-not-allowed"
                        : ""
                    }`}
                  >
                    <ChevronsRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </PageWrapper>
  );
}
