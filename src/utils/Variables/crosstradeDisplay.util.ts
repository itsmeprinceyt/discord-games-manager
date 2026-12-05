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
