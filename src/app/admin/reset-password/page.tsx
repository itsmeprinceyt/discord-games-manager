"use client";
import React, { useEffect, useState } from "react";
import {
  KeyRound,
  Mail,
  Loader2,
  CircleCheck,
  Ban,
  ShieldCheck,
  AlertCircle,
  Info,
} from "lucide-react";
import axios from "axios";
import toast from "react-hot-toast";
import PageWrapper from "../../(components)/PageWrapper";
import getAxiosErrorMessage from "../../../utils/Variables/getAxiosError.util";
import { getPasswordError } from "../../../utils/Validator/Password.util";
import { isValidEmail } from "../../../utils/Validator/NextAuth.util";
import { formatDateTime } from "../../../utils/main.util";
import type {
  AdminResetTarget,
  AdminResetLookupResponse,
  AdminResetPasswordResponse,
} from "../../../types/Admin/ResetPassword/ResetPassword.type";

type LookupState = "idle" | "loading" | "not_found" | "error" | "found";

const INPUT_BASE =
  "w-full p-3 bg-black/30 border rounded-lg text-white placeholder-stone-600 focus:outline-none transition-colors";

export default function ResetPasswordPage() {
  const [email, setEmail] = useState<string>("");
  const [lookupState, setLookupState] = useState<LookupState>("idle");
  const [user, setUser] = useState<AdminResetTarget | null>(null);
  const [lookupError, setLookupError] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [passwordError, setPasswordError] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string>("");

  // Auto-lookup the account as soon as the email looks complete.
  useEffect(() => {
    const trimmed = email.trim().toLowerCase();

    if (!isValidEmail(trimmed)) {
      return;
    }

    const timer = setTimeout(async () => {
      setLookupState("loading");
      setLookupError("");

      try {
        const response = await axios.get<AdminResetLookupResponse>(
          `/api/admin/reset-password?email=${encodeURIComponent(trimmed)}`,
        );
        setUser(response.data.data);
        setLookupState("found");
      } catch (err: unknown) {
        setUser(null);
        const status = axios.isAxiosError(err)
          ? err.response?.status
          : undefined;

        if (status === 404) {
          setLookupState("not_found");
          setLookupError("No user is registered with this email address");
        } else {
          setLookupState("error");
          setLookupError(
            getAxiosErrorMessage(err, "Failed to look up this user"),
          );
        }
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [email]);

  const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEmail(e.target.value);
    setUser(null);
    setLookupState("idle");
    setLookupError("");
    setPassword("");
    setPasswordError("");
    setSuccessMessage("");
  };

  const validatePassword = (value: string) => {
    if (!value) {
      setPasswordError("");
      return false;
    }

    const error = getPasswordError(value);
    setPasswordError(error);
    return !error;
  };

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setPassword(value);
    setSuccessMessage("");
    validatePassword(value);
  };

  const canSubmit = Boolean(user) && password.length > 0 && !passwordError;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user) {
      toast.error("Find a user by email first");
      return;
    }

    if (!validatePassword(password)) {
      return;
    }

    setSubmitting(true);

    try {
      const response = await axios.post<AdminResetPasswordResponse>(
        "/api/admin/reset-password",
        { email: user.email, password },
      );

      if (response.data.success) {
        setUser(response.data.data);
        setPassword("");
        setPasswordError("");
        setSuccessMessage(response.data.message);
        toast.success("Password updated successfully");
      }
    } catch (err: unknown) {
      toast.error(getAxiosErrorMessage(err, "Failed to reset the password"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageWrapper withSidebar sidebarRole="admin">
      <div className="min-h-screen p-4 md:p-6">
        {/* Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-600/20 rounded-lg">
              <KeyRound className="h-6 w-6 text-blue-400" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-medium text-white">
                Reset Password
              </h1>
              <p className="text-stone-400 text-sm">
                Set a new password for any user by their email address,
                including your own account
              </p>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="w-full bg-stone-900/40 border border-stone-800 rounded-lg overflow-hidden"
        >
          {/* Step 1: find the user */}
          <div className="p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600/20 border border-blue-800/50 text-xs font-medium text-blue-400">
                1
              </span>
              <div>
                <h2 className="text-white font-medium">Find the user</h2>
                <p className="text-stone-500 text-sm mt-0.5">
                  Enter the email they registered with - the account is fetched
                  automatically
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <label className="block text-sm text-stone-300">
                Email Address
              </label>
              <div className="relative">
                <input
                  type="email"
                  value={email}
                  onChange={handleEmailChange}
                  placeholder="user@example.com"
                  autoComplete="off"
                  spellCheck={false}
                  className={
                    INPUT_BASE +
                    " pr-10 " +
                    (lookupState === "not_found" || lookupState === "error"
                      ? "border-red-600 focus:border-red-600"
                      : "border-stone-700 focus:border-blue-600")
                  }
                />
                <div className="absolute right-3 top-1/2 -translate-y-1/2">
                  {lookupState === "loading" && (
                    <Loader2 className="h-4 w-4 text-blue-400 animate-spin" />
                  )}
                  {lookupState === "found" && (
                    <CircleCheck className="h-4 w-4 text-green-500" />
                  )}
                  {(lookupState === "not_found" || lookupState === "error") && (
                    <AlertCircle className="h-4 w-4 text-red-500" />
                  )}
                </div>
              </div>

              {lookupState === "loading" && (
                <p className="flex items-center gap-1.5 text-xs text-stone-500">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Looking up account...
                </p>
              )}

              {lookupError && (
                <p className="text-xs text-red-500">{lookupError}</p>
              )}
            </div>

            {user && (
              <div className="mt-4 rounded-lg border border-stone-800 bg-black/30 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full border border-blue-800/50 bg-blue-600/20 font-medium uppercase text-blue-400">
                      {user.username.charAt(0)}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-medium text-white">
                          @{user.username}
                        </h3>

                        {user.is_admin && (
                          <span className="flex items-center gap-1 rounded border border-blue-800/50 bg-blue-600/20 px-1.5 py-0.5 text-[10px] font-medium text-blue-400">
                            <ShieldCheck className="h-3 w-3" />
                            Admin
                          </span>
                        )}

                        {user.is_banned && (
                          <span className="flex items-center gap-1 rounded border border-red-900/50 bg-red-950/30 px-1.5 py-0.5 text-[10px] font-medium text-red-400">
                            <Ban className="h-3 w-3" />
                            Banned
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-stone-500">
                        <Mail className="h-3 w-3" />
                        {user.email}
                      </p>
                    </div>
                  </div>

                  <div className="text-right text-xs">
                    <p className="text-stone-600">Joined</p>
                    <p className="text-stone-400">
                      {formatDateTime(user.created_at)}
                    </p>
                  </div>
                </div>

                <p className="mt-3 font-mono text-[11px] text-stone-600">
                  ID {user.id}
                </p>

                {user.is_self && (
                  <p className="mt-3 flex items-start gap-1.5 text-xs text-blue-400/90">
                    <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                    This is your own account. You stay signed in on this
                    device; your other sessions will be signed out.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Step 2: write the new password */}
          <div className="border-t border-stone-800 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600/20 border border-blue-800/50 text-xs font-medium text-blue-400">
                2
              </span>
              <div>
                <h2 className="text-white font-medium">
                  Write the new password
                </h2>
                <p className="text-stone-500 text-sm mt-0.5">
                  The password is shown in plain text so you can verify exactly
                  what you are setting
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-sm text-stone-300">
                New Password
              </label>
              <input
                type="text"
                value={password}
                onChange={handlePasswordChange}
                disabled={!user}
                placeholder="At least 8 characters, with a letter and a number"
                autoComplete="new-password"
                autoCapitalize="off"
                spellCheck={false}
                className={
                  INPUT_BASE +
                  " " +
                  (passwordError
                    ? "border-red-600 focus:border-red-600"
                    : "border-stone-700 focus:border-blue-600") +
                  (user ? "" : " opacity-50 cursor-not-allowed")
                }
              />

              {passwordError && (
                <p className="text-xs text-red-500">{passwordError}</p>
              )}
            </div>

            {successMessage && (
              <div className="flex items-start gap-2 rounded-lg border border-green-900/40 bg-green-950/20 p-3 text-xs text-green-400">
                <CircleCheck className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                <span>{successMessage}</span>
              </div>
            )}

            <div className="flex items-start gap-2 rounded-lg border border-amber-900/40 bg-amber-950/20 p-3 text-xs text-amber-500/90">
              <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <span>
                This immediately replaces the current password and clears any
                login lock, so the account owner can sign in with the new
                password right away.
              </span>
            </div>

            <div className="pt-1">
              <button
                type="submit"
                disabled={!canSubmit || submitting}
                className={
                  "w-full sm:w-auto sm:min-w-56 flex items-center justify-center gap-2 rounded-lg p-3 text-sm font-medium transition-all " +
                  (!canSubmit || submitting
                    ? "bg-stone-800 text-stone-500 cursor-not-allowed"
                    : "bg-blue-600 hover:bg-blue-700 text-white cursor-pointer")
                }
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Setting Password...
                  </>
                ) : (
                  <>
                    <KeyRound size={16} />
                    Set Password
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </PageWrapper>
  );
}
