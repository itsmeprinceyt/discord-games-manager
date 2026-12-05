"use client";
import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import toast from "react-hot-toast";
import {
  X,
  Loader2,
  Save,
  RotateCcw,
  AlertCircle,
  Layers,
  Gamepad2,
} from "lucide-react";
import { BLUE_Button, STONE_Button } from "../../../utils/CSS/Button.util";
import { getCurrencyTextColor } from "../../../utils/Variables/currencyColor.util";
import getAxiosErrorMessage from "../../../utils/Variables/getAxiosError.util";
import type { BotAccountResponse } from "../../api/dashboard/account/route";

interface BotEdit {
  accountId: string;
  original: number;
  newBalance: number;
}

type BotEdits = Record<string, BotEdit>;

interface MassUpdateModalProps {
  accounts: BotAccountResponse[];
  isOpen: boolean;
  onClose: () => void;
  onUpdate?: () => Promise<void>;
}

function currencyLabel(balance: number, currencyName: string): string {
  return balance > 1 ? `${currencyName}s` : currencyName;
}

/**
 * @brief Full-screen popup that edits balances across every account at once.
 *
 * Blacklisted accounts (where every bot is blacklisted) and blacklisted bots are
 * never listed here. All edits are saved in a single atomic request, so either
 * every account updates or none does.
 */
export default function MassUpdateModal({
  accounts,
  isOpen,
  onClose,
  onUpdate,
}: MassUpdateModalProps) {
  const [liveAccounts, setLiveAccounts] = useState<BotAccountResponse[] | null>(
    null,
  );
  const [edits, setEdits] = useState<BotEdits>({});
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  const sourceAccounts = liveAccounts ?? accounts;

  // Only accounts that still have a non-blacklisted bot are editable.
  const sections = useMemo(
    () =>
      sourceAccounts
        .map((account) => ({
          id: account.id,
          name: account.name,
          account_uid: account.account_uid,
          bots: account.selected_bots
            .filter((bot) => !bot.blacklisted)
            .map((bot) => ({
              id: bot.selected_bot_id,
              name: bot.name,
              currency_name: bot.currency_name,
              balance: bot.balance,
            })),
        }))
        .filter((account) => account.bots.length > 0),
    [sourceAccounts],
  );

  // Pull fresh balances whenever the popup opens.
  useEffect(() => {
    if (!isOpen) {
      setLiveAccounts(null);
      return;
    }

    let cancelled = false;

    axios
      .get("/api/dashboard/account")
      .then((response) => {
        if (!cancelled && response.data?.success) {
          setLiveAccounts(response.data.data || []);
        }
      })
      .catch((err: unknown) => {
        console.error("Error refreshing accounts for mass update:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Seed the edit map, keeping any edit the user already started.
  useEffect(() => {
    if (!isOpen) {
      setEdits({});
      return;
    }

    setEdits((prev) => {
      const next: BotEdits = {};

      sections.forEach((account) => {
        account.bots.forEach((bot) => {
          const existing = prev[bot.id];

          if (existing && existing.newBalance !== existing.original) {
            next[bot.id] = { ...existing, accountId: account.id };
          } else {
            next[bot.id] = {
              accountId: account.id,
              original: bot.balance,
              newBalance: bot.balance,
            };
          }
        });
      });

      return next;
    });

    setError("");
  }, [isOpen, sections]);

  const handleBalanceChange = (botId: string, value: string) => {
    const parsed = parseFloat(value);
    const next = isNaN(parsed) ? 0 : parsed;

    setEdits((prev) => ({
      ...prev,
      [botId]: { ...prev[botId], newBalance: next },
    }));
  };

  const handleResetBot = (botId: string) => {
    setEdits((prev) => ({
      ...prev,
      [botId]: { ...prev[botId], newBalance: prev[botId].original },
    }));
  };

  const handleResetAll = () => {
    setEdits((prev) => {
      const reset: BotEdits = {};
      Object.keys(prev).forEach((botId) => {
        reset[botId] = { ...prev[botId], newBalance: prev[botId].original };
      });
      return reset;
    });
    setError("");
  };

  const isBotEdited = (botId: string) => {
    const edit = edits[botId];
    return !!edit && edit.newBalance !== edit.original;
  };

  const editedBotIds = Object.keys(edits).filter((botId) => isBotEdited(botId));

  const editedAccountIds = Array.from(
    new Set(editedBotIds.map((botId) => edits[botId]?.accountId)),
  ).filter(Boolean);

  const hasChanges = editedBotIds.length > 0;

  const editedCountForAccount = (accountId: string) =>
    editedBotIds.filter((botId) => edits[botId]?.accountId === accountId)
      .length;

  const handleClose = () => {
    if (saving) return;
    onClose();
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!hasChanges || saving) return;

    const allBots = sections.flatMap((account) =>
      account.bots.map((bot) => ({ ...bot, accountId: account.id })),
    );

    const negative = editedBotIds.find((botId) => edits[botId].newBalance < 0);
    if (negative) {
      const name = allBots.find((bot) => bot.id === negative)?.name || "A bot";
      setError(`${name} balance cannot be negative`);
      return;
    }

    const nonInteger = editedBotIds.find(
      (botId) => !Number.isInteger(edits[botId].newBalance),
    );
    if (nonInteger) {
      const name =
        allBots.find((bot) => bot.id === nonInteger)?.name || "A bot";
      setError(`${name} balance must be a whole number`);
      return;
    }

    const grouped = new Map<string, { bot_id: string; balance: number }[]>();
    editedBotIds.forEach((botId) => {
      const edit = edits[botId];
      const list = grouped.get(edit.accountId) || [];
      list.push({ bot_id: botId, balance: edit.newBalance });
      grouped.set(edit.accountId, list);
    });

    setSaving(true);
    setError("");

    try {
      const response = await axios.put("/api/dashboard/wallet/mass-update", {
        accounts: Array.from(grouped.entries()).map(([accountId, updates]) => ({
          account_id: accountId,
          updates,
        })),
      });

      const totalUpdated = response.data?.data?.total_updated ?? 0;

      if (onUpdate) {
        await onUpdate();
      }

      toast.success(response.data?.message || `Updated ${totalUpdated} bot(s)`);
      onClose();
    } catch (err: unknown) {
      const details = (err as { response?: { data?: { details?: unknown } } })
        ?.response?.data?.details;
      const message = getAxiosErrorMessage(err, "Mass update failed");

      setError(
        Array.isArray(details) && details.length > 0
          ? `${message}: ${details[0]}`
          : `${message} — no balances were changed.`,
      );
      toast.error("Mass update failed — nothing was changed");
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/90 flex items-center justify-center p-4 z-50">
      <div className="bg-black/90 border border-stone-800 rounded-xl max-w-4xl w-full flex flex-col max-h-[90vh]">
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          {/* Header - Fixed */}
          <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-stone-800 shrink-0">
            <div>
              <h2 className="text-xl font-medium text-white flex items-center gap-2">
                <Layers className="h-5 w-5 text-blue-400" />
                Mass Update
              </h2>
              <p className="text-sm text-stone-400 mt-1">
                Edit balances across every account. Blacklisted accounts and
                bots are excluded.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              disabled={saving}
              aria-label="Close mass update"
              className="p-2 hover:bg-stone-800 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <X className="h-5 w-5 text-stone-400" />
            </button>
          </div>

          {/* Accounts List - Scrollable */}
          <div className="overflow-y-auto px-6 py-4 flex-1 min-h-0">
            {sections.length === 0 ? (
              <div className="text-center py-12 border border-dashed border-stone-700 rounded-lg">
                <Gamepad2 className="h-12 w-12 text-stone-600 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-stone-300 mb-2">
                  Nothing to update
                </h3>
                <p className="text-stone-500 px-4">
                  You have no accounts with editable (non-blacklisted) bots.
                </p>
              </div>
            ) : (
              <div className="space-y-8">
                {sections.map((account, index) => {
                  const accountEditedCount = editedCountForAccount(account.id);

                  return (
                    <section key={account.id}>
                      <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b border-stone-800 pb-2">
                        <div className="min-w-0">
                          <p className="text-[11px] uppercase tracking-wider text-stone-600">
                            Account {index + 1} of {sections.length}
                          </p>
                          <h3 className="truncate text-2xl md:text-3xl font-medium text-white">
                            {account.name}
                          </h3>
                          <p className="truncate text-xs text-stone-500 font-mono">
                            {account.account_uid || "No UID"}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 bg-stone-900 border border-stone-800 rounded-full text-xs text-stone-400">
                            {account.bots.length}{" "}
                            {account.bots.length === 1 ? "bot" : "bots"}
                          </span>
                          {accountEditedCount > 0 && (
                            <span className="px-2 py-0.5 bg-blue-900/30 border border-blue-800/50 rounded-full text-xs text-blue-400">
                              {accountEditedCount} edited
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="space-y-4">
                        {account.bots.map((bot) => {
                          const edit = edits[bot.id];
                          const isEdited = isBotEdited(bot.id);
                          const currencyColor = getCurrencyTextColor(
                            bot.currency_name,
                          );

                          return (
                            <div
                              key={bot.id}
                              className={`p-4 rounded-lg border transition-colors ${
                                isEdited
                                  ? "border-blue-600 bg-blue-900/10"
                                  : "border-stone-800 hover:border-stone-700"
                              }`}
                            >
                              <div className="flex items-start justify-between mb-3">
                                <div>
                                  <h4 className="text-white font-medium">
                                    {bot.name}
                                  </h4>
                                  <p className="text-stone-500 text-xs">
                                    ID: {bot.id}
                                  </p>
                                </div>
                                {isEdited && (
                                  <button
                                    type="button"
                                    onClick={() => handleResetBot(bot.id)}
                                    className="text-xs text-stone-400 hover:text-white px-2 py-1 rounded hover:bg-stone-800 transition-colors cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                  <label className="block text-xs text-stone-400 mb-1">
                                    Current Balance
                                  </label>
                                  <div className="flex items-baseline gap-1 p-2.5 bg-stone-900/30 border border-stone-800 rounded-lg">
                                    <span
                                      className={`text-lg font-bold ${currencyColor}`}
                                    >
                                      {bot.balance.toLocaleString()}
                                    </span>
                                    <span
                                      className={`text-sm ${currencyColor}`}
                                    >
                                      {currencyLabel(
                                        bot.balance,
                                        bot.currency_name,
                                      )}
                                    </span>
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-xs text-stone-400 mb-1">
                                    New Balance
                                  </label>
                                  <input
                                    type="number"
                                    value={edit?.newBalance ?? bot.balance}
                                    onChange={(e) =>
                                      handleBalanceChange(
                                        bot.id,
                                        e.target.value,
                                      )
                                    }
                                    min="0"
                                    step="1"
                                    placeholder="Enter new balance"
                                    disabled={saving}
                                    className={`w-full p-2.5 bg-stone-900/50 border rounded-lg text-white placeholder-stone-500 focus:outline-none focus:border-blue-600 cursor-text ${
                                      isEdited
                                        ? "border-blue-600"
                                        : "border-stone-700"
                                    }`}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer - Fixed at bottom */}
          <div className="border-t border-stone-800 bg-stone-900/50 shrink-0">
            {hasChanges && (
              <div className="px-6 py-3 border-b border-stone-800 bg-stone-900/30 text-blue-400 text-[12px] italic">
                {editedBotIds.length} bot(s) edited across{" "}
                {editedAccountIds.length} account(s)
              </div>
            )}

            <div className="px-6 pt-4">
              {error && (
                <div className="flex items-center gap-2 p-3 bg-red-900/20 border border-red-800 rounded-lg mb-4">
                  <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
                  <p className="text-sm text-red-400">{error}</p>
                </div>
              )}
            </div>

            <div className="px-6 pb-4">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <button
                    type="button"
                    onClick={handleResetAll}
                    disabled={saving || !hasChanges}
                    className={`inline-flex items-center justify-center gap-2 px-4 py-2 ${STONE_Button} text-stone-300 rounded-lg text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer w-full sm:w-auto`}
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Reset All</span>
                  </button>
                  {!hasChanges && (
                    <span className="text-xs text-stone-500 italic">
                      No changes to save
                    </span>
                  )}
                </div>

                <div className="flex flex-col-reverse sm:flex-row gap-3">
                  <button
                    type="button"
                    onClick={handleClose}
                    disabled={saving}
                    className={`inline-flex items-center justify-center px-5 py-2 ${STONE_Button} text-stone-300 rounded-lg text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer w-full sm:w-auto`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || !hasChanges}
                    className={`inline-flex items-center justify-center gap-2 px-6 py-2 ${BLUE_Button} text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer w-full sm:w-auto min-w-35`}
                  >
                    {saving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <Save className="h-4 w-4" />
                        <span>Save Changes</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
