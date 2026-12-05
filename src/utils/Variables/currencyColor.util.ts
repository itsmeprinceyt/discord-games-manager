const CURRENCY_COLORS: Record<string, { badge: string; text: string }> = {
  Ticket: {
    badge: "bg-orange-600/20 text-orange-400",
    text: "text-orange-400",
  },
  Jade: {
    badge: "bg-emerald-600/20 text-emerald-400",
    text: "text-emerald-400",
  },
  Wist: { badge: "bg-purple-600/20 text-purple-400", text: "text-purple-400" },
};

/** Pill classes for a currency name (wallet badges). */
export function getCurrencyBadgeColor(currencyName: string): string {
  return (
    CURRENCY_COLORS[currencyName]?.badge ?? "bg-stone-600/20 text-stone-400"
  );
}

/** Text-only classes for a currency name. */
export function getCurrencyTextColor(currencyName: string): string {
  return CURRENCY_COLORS[currencyName]?.text ?? "text-stone-400";
}
