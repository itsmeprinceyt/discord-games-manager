"use client";
import { useMemo } from "react";
import { ExternalLink, User, Wallet } from "lucide-react";
import { formatCurrencyAmount } from "../../../utils/Variables/crosstradeDisplay.util";

export interface AnalyticsTrade {
  id: string;
  date: string;
  currency: "usd" | "inr";
  amount_received: number;
  net_amount: number;
  conversion_rate: number | null;
  usd_converted_to_inr: number | null;
  combined_inr_value: number | null;
  traded_with: string | null;
  rate: string | null;
  note: string | null;
  crosstrade_via?: "upi" | "paypal" | "wise" | null;
  trade_with_name?: string | null;
  trade_link?: string | null;
  bot_account_name?: string | null;
  traded?: boolean;
  paid?: boolean;
  transaction_id?: string | null;
  sold_currencies?: number | null;
  bot_currency_name?: string | null;
}

interface DetailedTradeListProps {
  trades: AnalyticsTrade[];
  formatCurrency: (amount: number, currency: "USD" | "INR") => string;
  formatNumber: (value: number) => string;
}

interface DayGroup {
  key: string;
  label: string;
  weekday: string;
  trades: AnalyticsTrade[];
  total: number;
}

const VIA_LABELS: Record<string, string> = {
  upi: "UPI",
  paypal: "PayPal",
  wise: "Wise",
};

const pad = (value: number): string => value.toString().padStart(2, "0");

function groupTradesByDay(trades: AnalyticsTrade[]): DayGroup[] {
  const groups = new Map<string, DayGroup>();

  trades.forEach((trade) => {
    const parsed = new Date(trade.date);
    const valid = !Number.isNaN(parsed.getTime());
    const key = valid
      ? `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`
      : "unknown";

    const existing = groups.get(key);

    if (existing) {
      existing.trades.push(trade);
      existing.total += trade.combined_inr_value ?? 0;
      return;
    }

    groups.set(key, {
      key,
      label: valid
        ? parsed.toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })
        : "Unknown date",
      weekday: valid
        ? parsed.toLocaleDateString("en-US", { weekday: "short" })
        : "",
      trades: [trade],
      total: trade.combined_inr_value ?? 0,
    });
  });

  return Array.from(groups.values())
    .sort((a, b) => b.key.localeCompare(a.key))
    .map((group) => ({
      ...group,
      trades: [...group.trades].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
      ),
    }));
}

function StatusPill({ active, label }: { active: boolean; label: string }) {
  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
        active
          ? "border-green-900/50 bg-green-900/20 text-green-400"
          : "border-red-900/50 bg-red-900/20 text-red-400"
      }`}
    >
      {active ? label : `Not ${label.toLowerCase()}`}
    </span>
  );
}

function TradeRow({
  trade,
  formatCurrency,
  formatNumber,
}: {
  trade: AnalyticsTrade;
  formatCurrency: (amount: number, currency: "USD" | "INR") => string;
  formatNumber: (value: number) => string;
}) {
  const parsed = new Date(trade.date);
  const time = Number.isNaN(parsed.getTime())
    ? "--:--"
    : parsed.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      });
  const currencyLabel = trade.currency === "usd" ? "USD" : "INR";
  const currencyBadge =
    trade.currency === "usd"
      ? "border-green-900/50 bg-green-900/20 text-green-400"
      : "border-amber-900/50 bg-amber-900/20 text-amber-400";
  const via = trade.crosstrade_via ? VIA_LABELS[trade.crosstrade_via] : null;
  const rateNote =
    trade.rate && trade.rate.trim() && trade.rate.trim().toUpperCase() !== "N/A"
      ? trade.rate.trim()
      : null;
  const showNet = trade.net_amount !== trade.amount_received;

  return (
    <li className="rounded-lg border border-stone-800 bg-stone-900/30 p-3 transition-colors hover:border-stone-700">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] text-stone-500">{time}</span>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${currencyBadge}`}
          >
            {currencyLabel}
          </span>
          {via && (
            <span className="rounded-md border border-stone-800 bg-stone-900/60 px-1.5 py-0.5 text-[10px] text-stone-400">
              {via}
            </span>
          )}
          {trade.bot_account_name && (
            <span className="inline-flex items-center gap-1 rounded-md border border-stone-800 bg-stone-900/60 px-1.5 py-0.5 text-[10px] text-stone-300">
              <Wallet className="h-2.5 w-2.5 text-stone-500" />
              {trade.bot_account_name}
            </span>
          )}
          {trade.traded !== undefined && (
            <StatusPill active={trade.traded} label="Traded" />
          )}
          {trade.paid !== undefined && (
            <StatusPill active={trade.paid} label="Paid" />
          )}
        </div>

        <div className="ml-auto">
          <span className="text-sm font-medium text-white">
            {formatCurrency(trade.combined_inr_value ?? 0, "INR")}
          </span>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-500">
        <span>
          Received{" "}
          <span className="text-stone-300">
            {formatCurrency(trade.amount_received, currencyLabel)}
          </span>
        </span>
        {showNet && (
          <span>
            Net{" "}
            <span className="text-stone-300">
              {formatCurrency(trade.net_amount, currencyLabel)}
            </span>
          </span>
        )}
        {trade.currency === "usd" && trade.conversion_rate != null && (
          <span>₹{formatNumber(trade.conversion_rate)}/$</span>
        )}
        {rateNote && (
          <span>
            Rate <span className="text-stone-400">{rateNote}</span>
          </span>
        )}
        {trade.sold_currencies != null && (
          <span>
            Sold{" "}
            <span className="text-stone-300">
              {formatCurrencyAmount(
                trade.sold_currencies,
                trade.bot_currency_name,
              )}
            </span>
          </span>
        )}
        {trade.transaction_id && (
          <span
            className="inline-block max-w-[16rem] truncate align-bottom"
            title={trade.transaction_id}
          >
            Txn{" "}
            <span className="font-mono text-stone-400">
              {trade.transaction_id}
            </span>
          </span>
        )}
        {trade.traded_with && (
          <span className="inline-flex items-center gap-1">
            <User className="h-3 w-3" />
            {trade.traded_with}
            {trade.trade_with_name ? ` (${trade.trade_with_name})` : ""}
          </span>
        )}
        {trade.trade_link && (
          <a
            href={trade.trade_link}
            target="_blank"
            rel="noopener noreferrer"
            title="Open trade link"
            className="inline-flex items-center gap-1 rounded border border-stone-800 bg-stone-900/60 px-1.5 py-0.5 text-[10px] text-blue-400 transition-colors hover:border-blue-800 hover:text-blue-300"
          >
            <ExternalLink className="h-3 w-3" />
            Trade Link
          </a>
        )}
      </div>

      {trade.note && (
        <p
          className="mt-2 line-clamp-2 text-[11px] italic text-stone-500"
          title={trade.note}
        >
          {trade.note}
        </p>
      )}
    </li>
  );
}

export default function DetailedTradeList({
  trades,
  formatCurrency,
  formatNumber,
}: DetailedTradeListProps) {
  const groups = useMemo(() => groupTradesByDay(trades), [trades]);

  if (trades.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-stone-500">
        No trades for this month.
      </p>
    );
  }

  return (
    <div className="max-h-96 space-y-4 overflow-y-auto pr-2">
      {groups.map((group) => (
        <section key={group.key} className="space-y-2">
          <div className="flex items-center justify-between gap-2 border-b border-stone-800 pb-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-stone-300">{group.label}</span>
              {group.weekday && (
                <span className="text-stone-500">· {group.weekday}</span>
              )}
              <span className="text-stone-600">
                · {group.trades.length}{" "}
                {group.trades.length === 1 ? "trade" : "trades"}
              </span>
            </div>
            <span className="text-xs font-medium text-stone-300">
              {formatCurrency(group.total, "INR")}
            </span>
          </div>

          <ul className="space-y-2">
            {group.trades.map((trade) => (
              <TradeRow
                key={trade.id}
                trade={trade}
                formatCurrency={formatCurrency}
                formatNumber={formatNumber}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
