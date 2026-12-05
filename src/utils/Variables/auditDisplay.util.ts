import type { AuditLog } from "../../types/DTO/Audit.DTO";

export type AuditActionStatus = "success" | "warning" | "error";

/** user_signup -> User Signup. */
export function formatActionType(actionType: string): string {
  return actionType
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function getAuditActionStatus(
  actionType: AuditLog["action_type"],
): AuditActionStatus {
  switch (actionType) {
    case "user_ban":
    case "game_account_delete":
      return "error";
    case "user_signup":
    case "user_unban":
    case "game_account_create":
      return "success";
    case "user_update":
    case "game_account_update":
    case "crosstrade_update":
    case "wallet_update":
      return "warning";
    default:
      return "success";
  }
}

export function getAuditStatusColor(status: string): string {
  switch (status) {
    case "success":
      return "text-green-400";
    case "warning":
      return "text-amber-400";
    case "error":
      return "text-red-400";
    default:
      return "text-gray-400";
  }
}

export function getAuditStatusBg(status: string): string {
  switch (status) {
    case "success":
      return "bg-green-900/20";
    case "warning":
      return "bg-amber-900/20";
    case "error":
      return "bg-red-900/20";
    default:
      return "bg-gray-900/20";
  }
}
