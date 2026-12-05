"use client";
import { AlertCircle, Check, X } from "lucide-react";

export interface ChecklistItemProps {
  checked: boolean;
  label: string;
  error?: boolean;
}

export default function ChecklistItem({
  checked,
  label,
  error = false,
}: ChecklistItemProps) {
  return (
    <div className="flex items-center gap-2 text-xs">
      {checked ? (
        <Check className="h-3 w-3 text-green-500" />
      ) : error ? (
        <AlertCircle className="h-3 w-3 text-yellow-500" />
      ) : (
        <X className="h-3 w-3 text-stone-500" />
      )}
      <span
        className={
          checked
            ? "text-green-400"
            : error
              ? "text-yellow-400"
              : "text-stone-400"
        }
      >
        {label}
      </span>
    </div>
  );
}
