/** User data returned by the admin reset-password lookup. */
export interface AdminResetTarget {
  id: string;
  username: string;
  email: string;
  is_admin: boolean;
  is_banned: boolean;
  created_at: string;
  updated_at: string | null;
  failed_login_attempts: number;
  login_locked_until: string | null;
  /** True when the admin is resetting their own account. */
  is_self?: boolean;
}

export interface AdminResetLookupResponse {
  success: boolean;
  data: AdminResetTarget;
}

export interface AdminResetPasswordResponse {
  success: boolean;
  message: string;
  data: AdminResetTarget;
}
