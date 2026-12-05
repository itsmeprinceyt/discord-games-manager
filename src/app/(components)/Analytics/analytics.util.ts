import toast from "react-hot-toast";
import type {
  AnalyticsData,
  MonthlyAnalytics,
  PieChartDataPoint,
  YearlyAnalytics,
} from "../../../types/DTO/Account.Analytics.DTO";
import { formatDateTime } from "../../../utils/main.util";

type AnalyticsSnapshot = Pick<
  AnalyticsData,
  "monthly_analytics" | "yearly_analytics" | "summary"
>;

export function getSelectedMonthData(
  analytics: AnalyticsSnapshot | null,
  selectedMonth: string | null,
): MonthlyAnalytics | null {
  if (!analytics || !selectedMonth) return null;
  return (
    analytics.monthly_analytics.find((m) => m.month_code === selectedMonth) ||
    null
  );
}

export function getSelectedYearData(
  analytics: AnalyticsSnapshot | null,
  selectedYear: string | null,
): YearlyAnalytics | null {
  if (!analytics || !selectedYear) return null;
  return (
    analytics.yearly_analytics.find((y) => y.year_code === selectedYear) || null
  );
}

export function formatAnalyticsCurrency(
  amount: number,
  currency: "USD" | "INR" = "INR",
): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: currency === "USD" ? "USD" : "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatCompactCurrency(
  amount: number,
  currency: "USD" | "INR" = "INR",
): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: currency === "USD" ? "USD" : "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
    notation: "compact",
    compactDisplay: "short",
  }).format(amount);
}

export function formatAnalyticsNumber(num: number): string {
  return new Intl.NumberFormat("en-IN").format(num);
}

/** Downloads every trade as CSV; filenamePrefix is suffixed with the date. */
export function exportAnalyticsCsv(
  analytics: AnalyticsSnapshot | null,
  filenamePrefix: string,
): void {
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
    "Transaction ID": trade.transaction_id || "N/A",
    "Currency Amount": trade.sold_currencies ?? "N/A",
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
  a.download = `${filenamePrefix}-${
    new Date().toISOString().split("T")[0]
  }.csv`;
  a.click();
  window.URL.revokeObjectURL(url);
  toast.success("Analytics exported successfully!");
}

export function getPieChartData(
  analytics: AnalyticsSnapshot | null,
): PieChartDataPoint[] {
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
}

export function getAdditionalStats(analytics: AnalyticsSnapshot | null) {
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
}
