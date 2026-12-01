"use client";
import React, { useCallback, useEffect, useState } from "react";
import {
  TrendingUp,
  DollarSign,
  IndianRupee,
  Calendar,
  BarChart3,
  PieChart as PieChartIcon,
  Download,
  RefreshCw,
  Info,
  Award,
  Target,
  Zap,
  Clock,
  Activity,
} from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import axios from "axios";
import getAxiosErrorMessage from "../../../utils/Variables/getAxiosError.util";
import toast from "react-hot-toast";
import { formatDateTime } from "../../../utils/main.util";
import PageWrapper from "../../(components)/PageWrapper";
import Loader from "../../(components)/Loader";
import { BLUE_Button, STONE_Button } from "../../../utils/CSS/Button.util";
import SmoothAreaChart, {
  type ChartPoint,
} from "../../(components)/Charts/SmoothAreaChart";
import DetailedTradeList, {
  type AnalyticsTrade,
} from "../../(components)/Analytics/DetailedTradeList";

interface YearlyAnalytics {
  year: number;
  year_code: string;
  trade_count: number;
  total_usd_amount: number;
  total_inr_amount: number;
  total_usd_converted_to_inr: number;
  total_combined_inr: number;
  usd_trades_count: number;
  inr_trades_count: number;
  average_trade_value_inr: number;
}

interface MonthlyAnalytics {
  month: string;
  year: number;
  month_code: string;
  trade_count: number;
  total_usd_amount: number;
  total_inr_amount: number;
  total_usd_converted_to_inr: number;
  total_combined_inr: number;
  trades: AnalyticsTrade[];
}

interface CurrencyBreakdown {
  count: number;
  total: number;
  percentage: string | number;
}

interface AnalyticsSummary {
  total_trades: number;
  total_usd_amount: number;
  total_inr_amount: number;
  total_usd_converted_to_inr: number;
  total_combined_inr: number;
  average_trade_value_inr: number;
  currency_breakdown: {
    usd: CurrencyBreakdown;
    inr: CurrencyBreakdown;
  };
}

interface AnalyticsMeta {
  generated_at: string;
  user_id: string;
  total_months: number;
  total_years: number;
}

interface AnalyticsData {
  yearly_analytics: YearlyAnalytics[];
  monthly_analytics: MonthlyAnalytics[];
  summary: AnalyticsSummary;
  meta: AnalyticsMeta;
}

interface AnalyticsResponse {
  success: boolean;
  data: AnalyticsData;
}

interface PieChartDataPoint {
  name: string;
  label: string;
  value: number;
  percentage: number;
  currency: string;
  color: string;
}

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ payload: PieChartDataPoint }>;
}

const CustomTooltip: React.FC<TooltipProps> = ({ active, payload }) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-stone-900 border border-stone-700 rounded-lg p-3 shadow-xl">
        <p className="text-white text-sm font-medium mb-1">{data.name}</p>
        <p className="text-stone-300 text-xs">
          Amount: {data.currency === "USD" ? "$" : "₹"}
          {data.value.toLocaleString("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </p>
        <p className="text-stone-400 text-xs mt-1">
          {data.percentage.toFixed(1)}% of total
        </p>
      </div>
    );
  }
  return null;
};

const ACCOUNT_COLORS = [
  "#4ade80",
  "#fbbf24",
  "#60a5fa",
  "#f472b6",
  "#a78bfa",
  "#22d3ee",
  "#fb923c",
  "#f87171",
];

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const MONTH_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Always twelve points: a month without trades still gets a zero. */
function buildYearChartData(
  yearData: YearlyAnalytics,
  monthly: MonthlyAnalytics[],
): ChartPoint[] {
  return MONTH_SHORT.map((label, index) => {
    const monthCode = `${yearData.year}-${String(index + 1).padStart(2, "0")}`;
    const match = monthly.find((item) => item.month_code === monthCode);
    const tradeCount = match?.trade_count ?? 0;

    return {
      label,
      value: match?.total_combined_inr ?? 0,
      title: `${MONTH_LONG[index]} ${yearData.year}`,
      detail:
        tradeCount > 0
          ? `${tradeCount} ${tradeCount === 1 ? "trade" : "trades"}`
          : "No trades",
    };
  });
}

/**
 * Every day of the selected month, including the ones still in the future:
 * those stay at zero and are drawn as a dashed tail instead of disappearing.
 */
function buildMonthChartData(monthData: MonthlyAnalytics): {
  series: ChartPoint[];
  futureFromIndex: number | null;
} {
  const monthIndex = Number(monthData.month_code.slice(5, 7)) - 1;
  const daysInMonth = new Date(monthData.year, monthIndex + 1, 0).getDate();
  const totals = new Array<number>(daysInMonth).fill(0);
  const counts = new Array<number>(daysInMonth).fill(0);

  monthData.trades.forEach((trade) => {
    const parsed = new Date(trade.date);
    if (Number.isNaN(parsed.getTime())) return;

    const dayIndex = parsed.getDate() - 1;
    if (dayIndex < 0 || dayIndex >= daysInMonth) return;

    totals[dayIndex] += trade.combined_inr_value ?? 0;
    counts[dayIndex] += 1;
  });

  const series = totals.map((value, index) => ({
    label: String(index + 1),
    value: Number(value.toFixed(2)),
    title: `${index + 1} ${monthData.month} ${monthData.year}`,
    detail:
      counts[index] > 0
        ? `${counts[index]} ${counts[index] === 1 ? "trade" : "trades"}`
        : "No trades",
  }));

  const today = new Date();
  const isCurrentMonth =
    today.getFullYear() === monthData.year && today.getMonth() === monthIndex;

  return {
    series,
    futureFromIndex: isCurrentMonth ? Math.max(today.getDate() - 1, 0) : null,
  };
}

/** Bucket sizes for the lifetime graph: 1 / 3 / 6 / 12 months. */
const LIFETIME_BUCKETS = [
  { months: 1, maxSpan: 24 },
  { months: 3, maxSpan: 48 },
  { months: 6, maxSpan: 96 },
  { months: 12, maxSpan: Infinity },
];

const parseMonthCode = (code: string): { year: number; month: number } => {
  const [yearText, monthText] = code.split("-");
  return { year: Number(yearText), month: Number(monthText) - 1 };
};

const twoDigitYear = (year: number): string => String(year).slice(-2);

/**
 * Lifetime graph: spans the first to the last crosstrade and picks its own
 * granularity, so a young account reads month by month while a multi-year
 * account collapses into quarters, half years or years.
 */
function buildLifetimeChartData(monthly: MonthlyAnalytics[]): {
  series: ChartPoint[];
  months: number;
  bucketMonths: number;
  bucketLabel: string;
  firstLabel: string;
  lastLabel: string;
  total: number;
  trades: number;
} | null {
  if (monthly.length === 0) return null;

  const sorted = [...monthly].sort((a, b) =>
    a.month_code.localeCompare(b.month_code),
  );
  const first = parseMonthCode(sorted[0].month_code);
  const last = parseMonthCode(sorted[sorted.length - 1].month_code);
  const months = (last.year - first.year) * 12 + (last.month - first.month) + 1;
  const bucketMonths =
    LIFETIME_BUCKETS.find((bucket) => months <= bucket.maxSpan)?.months ?? 12;
  const bucketCount = Math.ceil(months / bucketMonths);

  const totalsByOffset = new Map<number, { value: number; trades: number }>();
  sorted.forEach((month) => {
    const parsed = parseMonthCode(month.month_code);
    const offset =
      (parsed.year - first.year) * 12 + (parsed.month - first.month);
    const entry = totalsByOffset.get(offset) ?? { value: 0, trades: 0 };
    entry.value += month.total_combined_inr;
    entry.trades += month.trade_count;
    totalsByOffset.set(offset, entry);
  });

  const series = Array.from({ length: bucketCount }, (_, index) => {
    const startOffset = index * bucketMonths;
    const endOffset = Math.min(startOffset + bucketMonths - 1, months - 1);
    let value = 0;
    let trades = 0;

    for (let offset = startOffset; offset <= endOffset; offset++) {
      const entry = totalsByOffset.get(offset);
      if (!entry) continue;
      value += entry.value;
      trades += entry.trades;
    }

    const start = new Date(first.year, first.month + startOffset, 1);
    const end = new Date(first.year, first.month + endOffset, 1);
    const startMonth = MONTH_SHORT[start.getMonth()];
    const endMonth = MONTH_SHORT[end.getMonth()];
    const sameYear = start.getFullYear() === end.getFullYear();

    const title =
      startOffset === endOffset
        ? `${MONTH_LONG[start.getMonth()]} ${start.getFullYear()}`
        : sameYear
          ? `${startMonth} – ${endMonth} ${start.getFullYear()}`
          : `${startMonth} ${start.getFullYear()} – ${endMonth} ${end.getFullYear()}`;

    return {
      label:
        bucketMonths >= 12
          ? String(start.getFullYear())
          : `${startMonth} '${twoDigitYear(start.getFullYear())}`,
      value: Number(value.toFixed(2)),
      title,
      detail:
        trades > 0
          ? `${trades} ${trades === 1 ? "trade" : "trades"}`
          : "No trades",
    };
  });

  return {
    series,
    months,
    bucketMonths,
    bucketLabel:
      bucketMonths === 12
        ? "1 year"
        : `${bucketMonths} ${bucketMonths === 1 ? "month" : "months"}`,
    firstLabel: `${MONTH_SHORT[first.month]} ${first.year}`,
    lastLabel: `${MONTH_SHORT[last.month]} ${last.year}`,
    total: Number(
      series.reduce((sum, point) => sum + point.value, 0).toFixed(2),
    ),
    trades: sorted.reduce((sum, month) => sum + month.trade_count, 0),
  };
}

export default function AnalyticsLogs() {
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"summary" | "detailed">("summary");
  const [distributionMode, setDistributionMode] = useState<
    "currency" | "account"
  >("currency");

  const fetchAnalytics = useCallback(async (): Promise<void> => {
    try {
      setLoading(true);
      setError(null);
      const response = await axios.get<AnalyticsResponse>(
        "/api/dashboard/analytics-logs",
      );
      if (response.data.success) {
        setAnalytics(response.data.data);
        if (response.data.data.monthly_analytics.length > 0) {
          setSelectedMonth(response.data.data.monthly_analytics[0].month_code);
        }
        if (response.data.data.yearly_analytics.length > 0) {
          setSelectedYear(response.data.data.yearly_analytics[0].year_code);
        }
      }
    } catch (err: unknown) {
      const message = getAxiosErrorMessage(
        err,
        "Error fetching analytics data",
      );
      toast.error(message);
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const load = () => {
      fetchAnalytics();
    };
    load();
  }, [fetchAnalytics]);

  const getSelectedMonthData = (): MonthlyAnalytics | null => {
    if (!analytics || !selectedMonth) return null;
    return (
      analytics.monthly_analytics.find((m) => m.month_code === selectedMonth) ||
      null
    );
  };

  const getSelectedYearData = (): YearlyAnalytics | null => {
    if (!analytics || !selectedYear) return null;
    return (
      analytics.yearly_analytics.find((y) => y.year_code === selectedYear) ||
      null
    );
  };

  const formatCurrency = (
    amount: number,
    currency: "USD" | "INR" = "INR",
  ): string => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency === "USD" ? "USD" : "INR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  };

  const formatCompactCurrency = (
    amount: number,
    currency: "USD" | "INR" = "INR",
  ): string => {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency === "USD" ? "USD" : "INR",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
      notation: "compact",
      compactDisplay: "short",
    }).format(amount);
  };

  const formatNumber = (num: number): string =>
    new Intl.NumberFormat("en-IN").format(num);

  const exportToCSV = (): void => {
    if (!analytics) return;
    const allTrades = analytics.monthly_analytics.flatMap(
      (month) => month.trades,
    );
    const csvData = allTrades.map((trade) => ({
      Date: formatDateTime(trade.date),
      Currency: trade.currency.toUpperCase(),
      "Amount Received": trade.amount_received,
      "Net Amount": trade.net_amount,
      "Conversion Rate": trade.conversion_rate || "N/A",
      "USD Converted to INR": trade.usd_converted_to_inr || "N/A",
      "Combined INR Value": trade.combined_inr_value || "N/A",
      "Traded With": trade.traded_with || "N/A",
      Rate: trade.rate || "N/A",
      Note: trade.note || "N/A",
    }));
    const headers = Object.keys(csvData[0]).join(",");
    const rows = csvData.map((obj) => Object.values(obj).join(",")).join("\n");
    const csv = `${headers}\n${rows}`;
    const blob = new Blob([csv], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `crosstrade-analytics-${
      new Date().toISOString().split("T")[0]
    }.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
    toast.success("Analytics exported successfully!");
  };

  const getPieChartData = (): PieChartDataPoint[] => {
    if (!analytics) return [];
    const totalUSD = analytics.summary.total_usd_converted_to_inr;
    const totalINR = analytics.summary.total_inr_amount;
    const total = analytics.summary.total_combined_inr;
    return [
      {
        name: "USD Trades (Converted to INR)",
        label: "USD Converted",
        value: totalUSD,
        percentage: total > 0 ? (totalUSD / total) * 100 : 0,
        currency: "INR",
        color: "#4ade80",
      },
      {
        name: "INR Trades",
        label: "Direct INR",
        value: totalINR,
        percentage: total > 0 ? (totalINR / total) * 100 : 0,
        currency: "INR",
        color: "#fbbf24",
      },
    ];
  };

  const getAccountPieChartData = (): PieChartDataPoint[] => {
    if (!analytics) return [];
    const totals = new Map<string, number>();
    analytics.monthly_analytics.forEach((month) => {
      month.trades.forEach((trade) => {
        const name = trade.bot_account_name?.trim() || "Unknown account";
        totals.set(
          name,
          (totals.get(name) ?? 0) + (trade.combined_inr_value ?? 0),
        );
      });
    });
    const grandTotal = Array.from(totals.values()).reduce(
      (sum, value) => sum + value,
      0,
    );
    return Array.from(totals.entries())
      .filter(([, value]) => value > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([name, value], index) => ({
        name,
        label: name,
        value,
        percentage: grandTotal > 0 ? (value / grandTotal) * 100 : 0,
        currency: "INR",
        color: ACCOUNT_COLORS[index % ACCOUNT_COLORS.length],
      }));
  };

  const getAdditionalStats = () => {
    if (!analytics) return null;
    const { summary } = analytics;
    const totalValue = summary.total_combined_inr;
    const totalTrades = summary.total_trades;
    const usdCount = summary.currency_breakdown.usd.count;
    const inrCount = summary.currency_breakdown.inr.count;
    const largestTrade = analytics.monthly_analytics
      .flatMap((m) => m.trades)
      .reduce(
        (max, trade) => {
          const value = trade.combined_inr_value || 0;
          return value > (max?.value || 0) ? { value, date: trade.date } : max;
        },
        {} as { value: number; date: string } | null,
      );
    const monthlyAverage =
      analytics.monthly_analytics.length > 0
        ? totalValue / analytics.monthly_analytics.length
        : 0;
    return {
      largestTrade,
      monthlyAverage,
      usdToInrRatio: usdCount > 0 ? (usdCount / totalTrades) * 100 : 0,
      inrRatio: inrCount > 0 ? (inrCount / totalTrades) * 100 : 0,
      avgTradesPerMonth:
        analytics.monthly_analytics.length > 0
          ? totalTrades / analytics.monthly_analytics.length
          : 0,
    };
  };

  if (loading) {
    return (
      <PageWrapper withSidebar sidebarRole="user">
        <div className=" min-h-screen p-4 md:p-6 flex items-center justify-center">
          <Loader />
        </div>
      </PageWrapper>
    );
  }

  if (error) {
    return (
      <PageWrapper withSidebar sidebarRole="user">
        <div className="min-h-screen p-4 md:p-6">
          <div className="mb-8 p-4 bg-red-900/20 border border-red-800 rounded-lg">
            <p className="text-red-400">Error: {error}</p>
            <button
              onClick={fetchAnalytics}
              className="mt-2 px-4 py-2 bg-red-800 hover:bg-red-700 rounded text-sm transition-colors"
            >
              Retry
            </button>
          </div>
        </div>
      </PageWrapper>
    );
  }

  if (!analytics || analytics.monthly_analytics.length === 0) {
    return (
      <PageWrapper withSidebar sidebarRole="user">
        <div className="min-h-screen p-4 md:p-6">
          <div className="text-center py-12 bg-black/30 border border-stone-800 rounded-lg">
            <BarChart3 className="h-12 w-12 text-stone-600 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-white mb-2">
              No Analytics Data
            </h3>
            <p className="text-stone-400 text-sm max-w-md mx-auto">
              Start adding cross-trades to see your analytics dashboard with
              monthly breakdowns and currency conversions.
            </p>
          </div>
        </div>
      </PageWrapper>
    );
  }

  const selectedMonthData = getSelectedMonthData();
  const selectedYearData = getSelectedYearData();

  const yearChartData = selectedYearData
    ? buildYearChartData(selectedYearData, analytics?.monthly_analytics ?? [])
    : [];

  const monthChart = selectedMonthData
    ? buildMonthChartData(selectedMonthData)
    : null;

  const lifetimeChart = buildLifetimeChartData(
    analytics?.monthly_analytics ?? [],
  );

  const yearPeak = yearChartData.reduce<ChartPoint | null>(
    (peak, point) => (point.value > (peak?.value ?? 0) ? point : peak),
    null,
  );

  const monthPeak = monthChart
    ? monthChart.series.reduce<ChartPoint | null>(
        (peak, point) => (point.value > (peak?.value ?? 0) ? point : peak),
        null,
      )
    : null;
  const currencyPieData = getPieChartData();
  const accountPieData = getAccountPieChartData();
  const pieChartData =
    distributionMode === "account" ? accountPieData : currencyPieData;
  const additionalStats = getAdditionalStats();

  return (
    <PageWrapper withSidebar sidebarRole="user">
      <div className="min-h-screen p-4 md:p-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-medium text-white mb-2">
              Analytics & Reports
            </h1>
            <p className="text-stone-400 text-sm">
              Track your crosstrade performance and earnings
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setViewMode("summary")}
              className={`px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer ${
                viewMode === "summary"
                  ? `${BLUE_Button} text-white`
                  : `${STONE_Button} text-stone-300`
              }`}
            >
              Summary
            </button>
            <button
              onClick={() => setViewMode("detailed")}
              className={`px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer ${
                viewMode === "detailed"
                  ? `${BLUE_Button} text-white`
                  : `${STONE_Button} text-stone-300`
              }`}
            >
              Detailed
            </button>
            <button
              onClick={exportToCSV}
              className={` p-2.5 ${STONE_Button} text-stone-300 rounded-lg text-sm transition-colors cursor-pointer flex items-center gap-2`}
              title="Export to CSV"
            >
              <Download className="h-4 w-4 text-stone-400" />
            </button>
            <button
              onClick={fetchAnalytics}
              className={` p-2.5 ${STONE_Button} text-stone-300 rounded-lg text-sm transition-colors cursor-pointer flex items-center gap-2`}
              title="Refresh"
            >
              <RefreshCw className="h-4 w-4 text-stone-400" />
            </button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="bg-black/30 border border-stone-800 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-stone-400 text-xs">Total Trades</span>
              <BarChart3 className="h-4 w-4 text-blue-400" />
            </div>
            <p className="text-2xl font-medium text-white">
              {formatNumber(analytics.summary.total_trades)}
            </p>
          </div>
          <div className="bg-black/30 border border-stone-800 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-stone-400 text-xs">Total Net USD</span>
              <DollarSign className="h-4 w-4 text-green-400" />
            </div>
            <p className="text-2xl font-medium text-white">
              {formatCurrency(analytics.summary.total_usd_amount, "USD")}
            </p>
          </div>
          <div className="bg-black/30 border border-stone-800 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-stone-400 text-xs">Total Net INR</span>
              <IndianRupee className="h-4 w-4 text-yellow-400" />
            </div>
            <p className="text-2xl font-medium text-white">
              {formatCurrency(analytics.summary.total_inr_amount)}
            </p>
          </div>
          <div className="bg-black/30 border border-stone-800 rounded-lg p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-stone-400 text-xs">
                Combined INR (All Trades)
              </span>
              <TrendingUp className="h-4 w-4 text-purple-400" />
            </div>
            <p className="text-2xl font-medium text-white">
              {formatCurrency(analytics.summary.total_combined_inr)}
            </p>
          </div>
        </div>

        {/* Lifetime Earnings */}
        {lifetimeChart && (
          <div className="bg-black/30 border border-stone-800 rounded-lg p-4 mb-6">
            <div className="flex flex-wrap items-end justify-between gap-2 mb-3">
              <div>
                <h2 className="text-lg font-medium text-white flex items-center gap-2">
                  <Activity className="h-4 w-4 text-stone-400" />
                  Lifetime Earnings
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  {lifetimeChart.firstLabel} – {lifetimeChart.lastLabel} ·{" "}
                  {lifetimeChart.months}{" "}
                  {lifetimeChart.months === 1 ? "month" : "months"} ·{" "}
                  {lifetimeChart.trades}{" "}
                  {lifetimeChart.trades === 1 ? "trade" : "trades"}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-stone-400">All time</p>
                <p className="text-lg font-medium text-white">
                  {formatCurrency(lifetimeChart.total)}
                </p>
              </div>
            </div>

            <SmoothAreaChart
              data={lifetimeChart.series}
              height={220}
              minLabelWidth={48}
              formatValue={(value) => formatCurrency(value)}
              formatAxis={(value) => formatCompactCurrency(value)}
              ariaLabel={`Lifetime earnings from ${lifetimeChart.firstLabel} to ${lifetimeChart.lastLabel}`}
              emptyText="No trades logged yet"
            />
          </div>
        )}

        {/* Currency Distribution and Trade Statistics */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
          <div className="bg-black/30 border border-stone-800 rounded-lg p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-medium text-white">
                <PieChartIcon className="h-4 w-4 text-stone-400" />
                {distributionMode === "account"
                  ? "Account Distribution"
                  : "Currency Distribution"}{" "}
                (INR Value)
              </h3>
              <div className="flex items-center rounded-lg border border-stone-800 bg-stone-900/50 p-0.5">
                {(
                  [
                    { mode: "currency", label: "Currency" },
                    { mode: "account", label: "Account" },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.mode}
                    type="button"
                    onClick={() => setDistributionMode(option.mode)}
                    className={`cursor-pointer select-none rounded-md px-2.5 py-1 text-xs transition-colors ${
                      distributionMode === option.mode
                        ? "bg-stone-800 text-white"
                        : "text-stone-400 hover:text-stone-200"
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
            {pieChartData.length === 0 ? (
              <div className="flex h-64 items-center justify-center text-sm text-stone-500">
                No data to plot yet.
              </div>
            ) : (
              <>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieChartData}
                        cx="50%"
                        cy="50%"
                        innerRadius={60}
                        outerRadius={80}
                        paddingAngle={5}
                        dataKey="value"
                        stroke="none"
                        strokeWidth={0}
                      >
                        {pieChartData.map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={entry.color}
                            stroke="none"
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        content={<CustomTooltip />}
                        isAnimationActive={false}
                        animationDuration={0}
                        offset={12}
                        wrapperStyle={{
                          outline: "none",
                          pointerEvents: "none",
                          zIndex: 40,
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2">
                  {pieChartData.map((entry) => (
                    <div key={entry.name} className="flex items-center gap-2">
                      <div
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: entry.color }}
                      />
                      <span className="text-xs text-stone-400">
                        {entry.label}: {entry.percentage.toFixed(1)}%
                      </span>
                    </div>
                  ))}
                </div>
                <div className="mt-4 space-y-2 border-t border-stone-800 pt-4">
                  {pieChartData.map((entry) => (
                    <div
                      key={entry.name}
                      className="flex justify-between gap-3 text-xs"
                    >
                      <span className="truncate text-stone-400">
                        {entry.label}:
                      </span>
                      <span className="font-medium text-stone-200">
                        {formatCurrency(entry.value)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className="bg-black/30 border border-stone-800 rounded-lg p-4">
            <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
              <Target className="h-4 w-4 text-stone-400" />
              Trade Performance Metrics
            </h3>
            <div className="space-y-4">
              <div className="bg-stone-900/30 rounded-lg p-3">
                <span className="text-stone-400 text-xs flex items-center gap-1">
                  <TrendingUp className="h-3 w-3" />
                  Average Trade Value (INR)
                </span>
                <p className="text-2xl font-medium text-white mt-1">
                  {formatCurrency(analytics.summary.average_trade_value_inr)}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-stone-900/30 rounded-lg p-3">
                  <span className="text-stone-400 text-xs flex items-center gap-1">
                    <Award className="h-3 w-3" />
                    Largest Trade
                  </span>
                  <p className="text-lg font-medium text-white">
                    {additionalStats?.largestTrade?.value
                      ? formatCurrency(additionalStats.largestTrade.value)
                      : "N/A"}
                  </p>
                  {additionalStats?.largestTrade?.date && (
                    <p className="text-xs text-stone-500 mt-1">
                      {formatDateTime(additionalStats.largestTrade.date)}
                    </p>
                  )}
                </div>
                <div className="bg-stone-900/30 rounded-lg p-3">
                  <span className="text-stone-400 text-xs flex items-center gap-1">
                    <Calendar className="h-3 w-3" />
                    Monthly Average
                  </span>
                  <p className="text-lg font-medium text-white">
                    {formatCurrency(additionalStats?.monthlyAverage || 0)}
                  </p>
                  <p className="text-xs text-stone-500 mt-1">per month</p>
                </div>
                <div className="bg-stone-900/30 rounded-lg p-3">
                  <span className="text-stone-400 text-xs flex items-center gap-1">
                    <Zap className="h-3 w-3" />
                    USD/INR Mix
                  </span>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-green-400">
                      {additionalStats?.usdToInrRatio.toFixed(1)}% USD
                    </span>
                    <span className="text-xs text-stone-600">|</span>
                    <span className="text-xs text-amber-400">
                      {additionalStats?.inrRatio.toFixed(1)}% INR
                    </span>
                  </div>
                </div>
                <div className="bg-stone-900/30 rounded-lg p-3">
                  <span className="text-stone-400 text-xs flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    Avg Trades/Month
                  </span>
                  <p className="text-lg font-medium text-white">
                    {additionalStats?.avgTradesPerMonth.toFixed(1)}
                  </p>
                  <p className="text-xs text-stone-500 mt-1">
                    across {analytics.monthly_analytics.length} months
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-stone-800">
                <div>
                  <span className="text-stone-400 text-xs">USD Trades</span>
                  <p className="text-lg font-medium text-white">
                    {analytics.summary.currency_breakdown.usd.count}
                  </p>
                  <p className="text-xs text-green-400">
                    {formatCompactCurrency(
                      analytics.summary.currency_breakdown.usd.total,
                      "USD",
                    )}
                  </p>
                </div>
                <div>
                  <span className="text-stone-400 text-xs">INR Trades</span>
                  <p className="text-lg font-medium text-white">
                    {analytics.summary.currency_breakdown.inr.count}
                  </p>
                  <p className="text-xs text-amber-400">
                    {formatCompactCurrency(
                      analytics.summary.currency_breakdown.inr.total,
                    )}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Yearly Breakdown */}
        <div className="bg-black/30 border border-stone-800 rounded-lg p-4 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-3">
            <h2 className="text-lg font-medium text-white flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-stone-400" />
              Yearly Breakdown
            </h2>
            {analytics.yearly_analytics.length > 0 && (
              <select
                value={selectedYear || ""}
                onChange={(e) => setSelectedYear(e.target.value)}
                className={`px-3 p-2 ${STONE_Button} text-stone-300 rounded-lg text-sm transition-colors cursor-pointer flex items-center gap-2`}
              >
                {analytics.yearly_analytics.map((year) => (
                  <option key={year.year_code} value={year.year_code}>
                    {year.year} ({year.trade_count} trades)
                  </option>
                ))}
              </select>
            )}
          </div>

          {selectedYearData && (
            <div className="grid grid-cols-1 xl:grid-cols-5 gap-4 items-start">
              <div className="xl:col-span-2 space-y-3">
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-stone-900/50 rounded-lg p-3">
                    <span className="text-stone-400 text-xs block mb-1">
                      Trades
                    </span>
                    <span className="text-white font-medium">
                      {selectedYearData.trade_count}
                    </span>
                  </div>
                  <div className="bg-stone-900/50 rounded-lg p-3">
                    <span className="text-stone-400 text-xs block mb-1">
                      USD Trades
                    </span>
                    <span className="text-green-400 font-medium">
                      {selectedYearData.usd_trades_count}
                    </span>
                  </div>
                  <div className="bg-stone-900/50 rounded-lg p-3">
                    <span className="text-stone-400 text-xs block mb-1">
                      INR Trades
                    </span>
                    <span className="text-amber-400 font-medium">
                      {selectedYearData.inr_trades_count}
                    </span>
                  </div>
                </div>

                <div className="bg-stone-900/50 rounded-lg p-3">
                  <span className="text-stone-400 text-xs block mb-1">
                    Average Trade Value (INR)
                  </span>
                  <span className="text-white font-medium text-lg">
                    {formatCurrency(selectedYearData.average_trade_value_inr)}
                  </span>
                </div>

                <div className="bg-stone-900/50 rounded-lg p-3">
                  <span className="text-stone-400 text-xs block mb-1">
                    Combined INR (Total Value)
                  </span>
                  <span className="text-white font-medium text-lg">
                    {formatCurrency(selectedYearData.total_combined_inr)}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-stone-900/50 rounded-lg p-3">
                    <span className="text-stone-400 text-xs block mb-1">
                      NET USD
                    </span>
                    <span className="text-white font-medium">
                      {formatCurrency(selectedYearData.total_usd_amount, "USD")}
                    </span>
                  </div>
                  <div className="bg-stone-900/50 rounded-lg p-3">
                    <span className="text-stone-400 text-xs block mb-1">
                      Converted USD
                    </span>
                    <span className="text-white font-medium">
                      {formatCurrency(
                        selectedYearData.total_usd_converted_to_inr,
                      )}
                    </span>
                  </div>
                  <div className="bg-stone-900/50 rounded-lg p-3">
                    <span className="text-stone-400 text-xs block mb-1">
                      Direct INR
                    </span>
                    <span className="text-white font-medium">
                      {formatCurrency(selectedYearData.total_inr_amount)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="xl:col-span-3 rounded-lg border border-stone-800 bg-black/20 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
                  <div>
                    <p className="text-xs text-stone-400">
                      Monthly Income · {selectedYearData.year}
                    </p>
                    <p className="text-lg font-medium text-white">
                      {formatCurrency(selectedYearData.total_combined_inr)}
                    </p>
                  </div>
                  {yearPeak && yearPeak.value > 0 && (
                    <p className="text-xs text-stone-500">
                      Peak: {yearPeak.title} · {formatCurrency(yearPeak.value)}
                    </p>
                  )}
                </div>

                <SmoothAreaChart
                  data={yearChartData}
                  height={230}
                  formatValue={(value) => formatCurrency(value)}
                  formatAxis={(value) => formatCompactCurrency(value)}
                  ariaLabel={`Monthly income for ${selectedYearData.year}`}
                  emptyText="No trades logged this year"
                />
              </div>
            </div>
          )}
        </div>

        {/* Monthly Breakdown */}
        <div className="bg-black/30 border border-stone-800 rounded-lg p-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-3">
            <h2 className="text-lg font-medium text-white flex items-center gap-2">
              <Calendar className="h-4 w-4 text-stone-400" />
              Monthly Breakdown
            </h2>
            {analytics.monthly_analytics.length > 0 && (
              <select
                value={selectedMonth || ""}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className={`px-3 p-2 ${STONE_Button} text-stone-300 rounded-lg text-sm transition-colors cursor-pointer flex items-center gap-2`}
              >
                {analytics.monthly_analytics.map((month) => (
                  <option key={month.month_code} value={month.month_code}>
                    {month.month} {month.year} ({month.trade_count} trades)
                  </option>
                ))}
              </select>
            )}
          </div>

          {selectedMonthData && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 xl:grid-cols-5 gap-4 items-start">
                <div className="xl:col-span-2 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-stone-900/50 rounded-lg p-3">
                      <span className="text-stone-400 text-xs block mb-1">
                        Trades
                      </span>
                      <span className="text-white font-medium">
                        {selectedMonthData.trade_count}
                      </span>
                    </div>
                    <div className="bg-stone-900/50 rounded-lg p-3">
                      <span className="text-stone-400 text-xs block mb-1">
                        NET USD
                      </span>
                      <span className="text-white font-medium">
                        {formatCurrency(
                          selectedMonthData.total_usd_amount,
                          "USD",
                        )}
                      </span>
                    </div>
                    <div className="bg-stone-900/50 rounded-lg p-3">
                      <span className="text-stone-400 text-xs block mb-1">
                        Converted USD
                      </span>
                      <span className="text-white font-medium">
                        {formatCurrency(
                          selectedMonthData.total_usd_converted_to_inr,
                        )}
                      </span>
                    </div>
                    <div className="bg-stone-900/50 rounded-lg p-3">
                      <span className="text-stone-400 text-xs block mb-1">
                        INR
                      </span>
                      <span className="text-white font-medium">
                        {formatCurrency(selectedMonthData.total_inr_amount)}
                      </span>
                    </div>
                  </div>

                  <div className="bg-stone-900/50 rounded-lg p-3">
                    <span className="text-stone-400 text-xs block mb-1">
                      Combined INR (Total Value)
                    </span>
                    <span className="text-white font-medium text-lg">
                      {formatCurrency(selectedMonthData.total_combined_inr)}
                    </span>
                  </div>
                </div>

                <div className="xl:col-span-3 rounded-lg border border-stone-800 bg-black/20 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
                    <div>
                      <p className="text-xs text-stone-400">
                        Daily Income · {selectedMonthData.month}{" "}
                        {selectedMonthData.year}
                      </p>
                      <p className="text-lg font-medium text-white">
                        {formatCurrency(selectedMonthData.total_combined_inr)}
                      </p>
                    </div>
                    {monthPeak && monthPeak.value > 0 && (
                      <p className="text-xs text-stone-500">
                        Peak: {monthPeak.title} ·{" "}
                        {formatCurrency(monthPeak.value)}
                      </p>
                    )}
                  </div>

                  {monthChart && (
                    <SmoothAreaChart
                      data={monthChart.series}
                      height={230}
                      futureFromIndex={monthChart.futureFromIndex ?? undefined}
                      formatValue={(value) => formatCurrency(value)}
                      formatAxis={(value) => formatCompactCurrency(value)}
                      ariaLabel={`Daily income for ${selectedMonthData.month} ${selectedMonthData.year}`}
                      emptyText="No trades logged this month"
                    />
                  )}
                </div>
              </div>

              {viewMode === "detailed" && (
                <DetailedTradeList
                  trades={selectedMonthData.trades}
                  formatCurrency={formatCurrency}
                  formatNumber={formatNumber}
                />
              )}
            </div>
          )}
        </div>

        {/* Disclaimer */}
        <div className="mt-6 p-4 bg-blue-900/10 border border-blue-800/30 rounded-lg">
          <div className="flex items-start gap-2">
            <Info className="h-4 w-4 text-blue-400 shrink-0 mt-0.5" />
            <p className="text-xs text-stone-400">
              <span className="text-blue-400 font-medium">Note:</span> This
              analytics data is based only on cross-trades recorded within this
              platform. Any deals conducted outside the platform or not entered
              into the system will not be reflected in these statistics. Please
              ensure all your trades are properly logged for accurate tracking.
            </p>
          </div>
        </div>
      </div>
    </PageWrapper>
  );
}
