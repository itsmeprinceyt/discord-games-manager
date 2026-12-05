"use client";
import type { TooltipProps } from "../../../types/DTO/Account.Analytics.DTO";

const AnalyticsTooltip: React.FC<TooltipProps> = ({ active, payload }) => {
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

export default AnalyticsTooltip;
