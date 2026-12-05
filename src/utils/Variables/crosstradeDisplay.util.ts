/** Amount formatted for display in its original currency (no symbol). */
export function formatTradeAmount(
  amount: number,
  currency: "inr" | "usd",
): string {
  if (currency === "inr") {
    return new Intl.NumberFormat("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  }
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Bot-currency amount with its unit name, pluralised above 1.
 * e.g. "12,000 Tickets", "1 Ticket", "--" when the amount is unknown.
 */
export function formatCurrencyAmount(
  amount: number | null | undefined,
  currencyName: string | null | undefined,
): string {
  if (amount === null || amount === undefined) return "--";

  const formatted = new Intl.NumberFormat("en-IN").format(amount);

  if (!currencyName) return formatted;

  return `${formatted} ${currencyName}${amount > 1 ? "s" : ""}`;
}

export function getTradeStatusColor(completed: boolean): string {
  if (completed) return "bg-green-900/30 text-green-400 border-green-800";
  return "bg-yellow-900/30 text-yellow-400 border-yellow-800";
}

export function getTradeStatusText(completed: boolean): string {
  return completed ? "Completed" : "Pending";
}

export function getPaymentMethodText(
  method: "upi" | "paypal" | "wise",
): string {
  switch (method) {
    case "upi":
      return "UPI";
    case "paypal":
      return "PayPal";
    case "wise":
      return "Wise";
    default:
      return method;
  }
}
