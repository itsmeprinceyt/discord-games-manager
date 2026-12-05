"use client";
import { useState, useEffect, useCallback } from "react";
import {
  X,
  CoinsIcon,
  RefreshCw,
  CheckSquare,
  Square,
  ChevronDown,
  ChevronRight,
  Bot,
  Ban,
  Loader2,
} from "lucide-react";
import axios from "axios";
import toast from "react-hot-toast";
import getAxiosErrorMessage from "../../utils/Variables/getAxiosError.util";
import { STONE_Button } from "../../utils/CSS/Button.util";
import { CUSTOM_VOTE_STATE_KEY } from "../../utils/main.util";
import {
  BotAccountResponse,
  SelectedBotResponse,
} from "../api/dashboard/account/route";

interface CustomVoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

/* ------------------------------------------------------------------ */
/* Persisted pick — localStorage helpers, SSR-safe                     */
/*                                                                     */
/* Accounts and bots are stored as "picked" / "skipped" lists so that  */
/* a freshly added account or bot is treated as opted in, and a        */
/* removal never leaves a stale entry behind. Values are validated on  */
/* read because the payload is user editable.                          */
/* ------------------------------------------------------------------ */

interface VotePick {
  accounts: string[];
  skipped_accounts: string[];
  bots: string[];
  skipped_bots: string[];
}

const EMPTY_PICK: VotePick = {
  accounts: [],
  skipped_accounts: [],
  bots: [],
  skipped_bots: [],
};

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function readVotePick(): VotePick {
  if (typeof window === "undefined") return EMPTY_PICK;
  try {
    const raw = window.localStorage.getItem(CUSTOM_VOTE_STATE_KEY);
    if (raw === null) return EMPTY_PICK;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return EMPTY_PICK;
    const stored = parsed as Record<string, unknown>;
    return {
      accounts: toStringArray(stored.accounts),
      skipped_accounts: toStringArray(stored.skipped_accounts),
      bots: toStringArray(stored.bots),
      skipped_bots: toStringArray(stored.skipped_bots),
    };
  } catch {
    return EMPTY_PICK;
  }
}

function writeVotePick(pick: VotePick): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CUSTOM_VOTE_STATE_KEY, JSON.stringify(pick));
  } catch {
    /* quota / private mode — the pick simply does not persist */
  }
}

/* ------------------------------------------------------------------ */
/* Selection helpers                                                   */
/* ------------------------------------------------------------------ */

/** Blacklisted bots are never votable, so they are excluded everywhere. */
function votableBots(account: BotAccountResponse): SelectedBotResponse[] {
  return account.selected_bots.filter((bot) => !bot.blacklisted);
}

function hasVotableBot(account: BotAccountResponse): boolean {
  return votableBots(account).length > 0;
}

/** Restores the stored pick onto the current account list. */
function restoreAccounts(
  accounts: BotAccountResponse[],
  picked: boolean,
): Set<string> {
  const candidates = accounts.filter(hasVotableBot);
  const remembered = candidates.length === 0 ? null : readVotePick();
  const skipped = new Set(remembered?.skipped_accounts ?? []);
  const wanted = new Set(remembered?.accounts ?? []);

  return new Set(
    candidates
      .filter((account) => {
        if (!remembered) return picked;
        if (skipped.has(account.id)) return false;
        if (wanted.has(account.id)) return true;
        return picked;
      })
      .map((account) => account.id),
  );
}

/** Restores the stored pick onto the bots of a single account. */
function restoreBots(
  bots: SelectedBotResponse[],
  picked: boolean,
): Set<string> {
  const remembered = bots.length === 0 ? null : readVotePick();
  const skipped = new Set(remembered?.skipped_bots ?? []);
  const wanted = new Set(remembered?.bots ?? []);

  return new Set(
    bots
      .filter((bot) => {
        // Bot names are unique per account, and survive the selected_bot row
        // being unlinked and re-added, so they make the stable stored key.
        const name = bot.name;
        if (!remembered) return picked;
        if (skipped.has(name)) return false;
        if (wanted.has(name)) return true;
        return picked;
      })
      .map((bot) => bot.name),
  );
}

function toPick(
  accounts: BotAccountResponse[],
  selectedIds: Set<string>,
  selectedBots: Record<string, Set<string>>,
): VotePick {
  const pick: VotePick = {
    accounts: [],
    skipped_accounts: [],
    bots: [],
    skipped_bots: [],
  };

  for (const account of accounts) {
    if (selectedIds.has(account.id)) pick.accounts.push(account.id);
    else pick.skipped_accounts.push(account.id);

    const accountBots = selectedBots[account.id] ?? new Set<string>();
    for (const bot of votableBots(account)) {
      if (accountBots.has(bot.name)) pick.bots.push(bot.name);
      else pick.skipped_bots.push(bot.name);
    }
  }

  return pick;
}

export default function CustomVoteModal({
  isOpen,
  onClose,
  onSuccess,
}: CustomVoteModalProps) {
  const [accounts, setAccounts] = useState<BotAccountResponse[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedBots, setSelectedBots] = useState<Record<string, Set<string>>>(
    {},
  );
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [loadingAccounts, setLoadingAccounts] = useState<boolean>(false);
  const [voting, setVoting] = useState<boolean>(false);

  const fetchAccounts = useCallback(async () => {
    try {
      setLoadingAccounts(true);
      const response = await axios.get("/api/dashboard/account");
      if (response.data.success) {
        const data: BotAccountResponse[] = response.data.data || [];
        setAccounts(data);

        // Account selection defaults to all; bot selection is restored from
        // what the user last chose, so tomorrow's round reuses it.
        const nextIds = restoreAccounts(data, true);
        const nextBots: Record<string, Set<string>> = {};
        for (const account of data) {
          nextBots[account.id] = restoreBots(votableBots(account), true);
        }

        setSelectedIds(nextIds);
        setSelectedBots(nextBots);
        setExpandedIds(new Set());
      }
    } catch (err: unknown) {
      toast.error(getAxiosErrorMessage(err, "Error fetching accounts"));
    } finally {
      setLoadingAccounts(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      fetchAccounts();
    }
  }, [isOpen, fetchAccounts]);

  // Persist on every change once a fetch has populated the modal.
  useEffect(() => {
    if (!isOpen || accounts.length === 0) return;
    writeVotePick(toPick(accounts, selectedIds, selectedBots));
  }, [isOpen, accounts, selectedIds, selectedBots]);

  /**
   * Applies an account tick and its bot ticks as one state change, so the two
   * can never be written apart: an account is only ever ticked while it has
   * bots ticked, and an account with no bots ticked is never ticked. An
   * account voted with 0 bots would not register any vote anyway.
   */
  const applyPick = (
    accountId: string,
    botNames: Set<string>,
    accountWanted?: boolean,
  ) => {
    setSelectedBots((prev) => ({ ...prev, [accountId]: botNames }));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (botNames.size > 0 && accountWanted !== false) next.add(accountId);
      else next.delete(accountId);
      return next;
    });
  };

  const toggleAccount = (account: BotAccountResponse) => {
    const isSelected = selectedIds.has(account.id);

    if (isSelected) {
      applyPick(account.id, new Set());
      return;
    }

    // Re-selecting an account always brings every votable bot back with it, so
    // the account can never come back ticked with nothing to vote. Only the
    // remembered account choice is replayed here, not the remembered skips.
    applyPick(
      account.id,
      new Set(votableBots(account).map((bot) => bot.name)),
      true,
    );
  };

  const toggleBot = (account: BotAccountResponse, botName: string) => {
    const current = new Set(selectedBots[account.id] ?? []);
    const wasSelected = selectedIds.has(account.id);

    // A bot tick on a cleared account restores all of its bots rather than
    // leaving it with a single one — the account was off, so this reads as
    // switching it back on.
    if (!wasSelected) {
      applyPick(
        account.id,
        new Set(votableBots(account).map((bot) => bot.name)),
        true,
      );
      return;
    }

    if (current.has(botName)) current.delete(botName);
    else current.add(botName);

    // Unticking the last bot drops the account with it, mirroring what the
    // user sees: nothing left to vote means the account is not in the round.
    applyPick(account.id, current);
  };

  const setAccountBots = (account: BotAccountResponse, selectAll: boolean) => {
    const bots = votableBots(account);

    applyPick(
      account.id,
      selectAll ? new Set(bots.map((bot) => bot.name)) : new Set<string>(),
      selectAll,
    );
  };

  const toggleExpanded = (accountId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
  };

  const votableAccounts = accounts.filter(hasVotableBot);

  const allSelected =
    votableAccounts.length > 0 && selectedIds.size === votableAccounts.length;
  const someSelected = selectedIds.size > 0 && !allSelected;
  // An account whose bots are all unticked is unticked too, so this only reads
  // true for the instant before applyPick lands — it drives the row's hint.
  const isEmptyPick = (account: BotAccountResponse) =>
    (selectedBots[account.id]?.size ?? 0) === 0;

  const toggleAll = () => {
    const selectAll = !allSelected;

    setSelectedIds(
      selectAll ? new Set(votableAccounts.map((a) => a.id)) : new Set(),
    );
    setSelectedBots(
      Object.fromEntries(
        accounts.map((account) => [
          account.id,
          selectAll
            ? new Set(votableBots(account).map((bot) => bot.name))
            : new Set<string>(),
        ]),
      ),
    );
  };

  // Only send bots for accounts that are still ticked, and only those with a
  // bot ticked as well — the server re-checks ownership and blacklist state.
  const votableBotIds: string[] = [];
  for (const account of accounts) {
    if (!selectedIds.has(account.id)) continue;
    const ticks = selectedBots[account.id];
    if (!ticks || ticks.size === 0) continue;
    for (const bot of votableBots(account)) {
      if (ticks.has(bot.name)) votableBotIds.push(bot.selected_bot_id);
    }
  }
  const botCount = new Set(votableBotIds).size;

  const handleVote = async () => {
    // applyPick keeps ticks and bots in step, so this only ever drops an
    // account that has nothing to vote rather than voting it whole.
    const accountIds = Array.from(selectedIds).filter(
      (accountId) => (selectedBots[accountId]?.size ?? 0) > 0,
    );

    if (accountIds.length === 0) {
      toast.error("Please select at least one account with bots");
      return;
    }

    try {
      setVoting(true);
      const response = await axios.post("/api/dashboard/custom-vote", {
        account_ids: accountIds,
        bot_ids: votableBotIds,
      });

      if (response.data.success) {
        toast.success(response.data.message);
        onSuccess();
        onClose();
      }
    } catch (err: unknown) {
      toast.error(getAxiosErrorMessage(err, "Error during custom vote"));
    } finally {
      setVoting(false);
    }
  };

  if (!isOpen) return null;

  const disabled = voting || loadingAccounts;
  const noBots = botCount === 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70" onClick={onClose} />

      <div className="relative z-10 w-full max-w-lg bg-stone-950 border border-stone-800 rounded-xl shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b border-stone-800">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-purple-600/20">
              <CoinsIcon className="h-5 w-5 text-purple-400" />
            </div>
            <div>
              <h2 className="text-white font-medium text-base">Custom Vote</h2>
              <p className="text-stone-500 text-xs mt-0.5">
                Pick accounts, then pick the bots to vote
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-500 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5">
          {loadingAccounts ? (
            <div className="flex items-center justify-center py-10 gap-3 text-stone-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">Loading accounts...</span>
            </div>
          ) : accounts.length === 0 ? (
            <div className="text-center py-10 text-stone-500 text-sm">
              No accounts found
            </div>
          ) : (
            <>
              {/* Select All Toggle */}
              <button
                onClick={toggleAll}
                className="flex items-center gap-2 text-sm text-stone-400 hover:text-white transition-colors mb-3 w-full cursor-pointer"
              >
                <span
                  className={`transition-colors ${
                    allSelected
                      ? "text-purple-400"
                      : someSelected
                        ? "text-purple-400/60"
                        : "text-stone-600"
                  }`}
                >
                  {allSelected ? (
                    <CheckSquare className="h-4 w-4" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                </span>
                <span>{allSelected ? "Deselect All" : "Select All"}</span>
                <span className="ml-auto text-stone-600 text-xs">
                  {selectedIds.size}/{votableAccounts.length} accounts
                  {" • "}
                  {botCount} bot{botCount !== 1 ? "s" : ""}
                </span>
              </button>

              {/* Account List */}
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {accounts.map((account) => {
                  const isSelected = selectedIds.has(account.id);
                  const isExpanded = expandedIds.has(account.id);
                  const bots = votableBots(account);
                  const ticks = selectedBots[account.id] ?? new Set<string>();
                  const ticksForAccount = bots.filter((bot) =>
                    ticks.has(bot.name),
                  ).length;
                  const noneVotable = bots.length === 0;

                  return (
                    <div
                      key={account.id}
                      className={`rounded-lg border transition-all ${
                        isSelected
                          ? "border-purple-700/60 bg-purple-900/15"
                          : "border-stone-800 bg-stone-900/30"
                      }`}
                    >
                      <div className="flex items-center gap-1 p-3">
                        <button
                          onClick={() => toggleExpanded(account.id)}
                          disabled={noneVotable}
                          className="p-1 rounded text-stone-500 hover:text-white hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                          aria-label={isExpanded ? "Hide bots" : "Show bots"}
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>

                        <button
                          onClick={() => toggleAccount(account)}
                          disabled={noneVotable}
                          className={`flex-1 flex items-center gap-3 text-left min-w-0 cursor-pointer disabled:cursor-not-allowed ${
                            isSelected ? "text-white" : "text-stone-400"
                          }`}
                        >
                          <span
                            className={`transition-colors shrink-0 ${
                              isSelected ? "text-purple-400" : "text-stone-600"
                            }`}
                          >
                            {isSelected ? (
                              <CheckSquare className="h-4 w-4" />
                            ) : (
                              <Square className="h-4 w-4" />
                            )}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm truncate">{account.name}</p>
                            <p className="text-xs text-stone-600 truncate">
                              {noneVotable
                                ? "No votable bots"
                                : `${ticksForAccount}/${bots.length} bot${
                                    bots.length !== 1 ? "s" : ""
                                  } selected`}
                              {account.selected_bots.length > bots.length &&
                                ` • ${account.selected_bots.length - bots.length} blacklisted`}
                            </p>
                          </div>
                        </button>
                      </div>

                      {isExpanded && !noneVotable && (
                        <div className="px-3 pb-3 animate-slideDown">
                          {isEmptyPick(account) && (
                            <p className="px-1 pb-2 text-xs text-amber-500/90">
                              No bots ticked — tick one to include this account
                            </p>
                          )}

                          <div className="flex items-center gap-2 text-xs text-stone-500 px-1 pb-2 border-t border-stone-800/80 pt-2">
                            <Bot className="h-3 w-3" />
                            <button
                              onClick={() => setAccountBots(account, true)}
                              className="hover:text-white transition-colors cursor-pointer"
                            >
                              Select all bots
                            </button>
                            <span>•</span>
                            <button
                              onClick={() => setAccountBots(account, false)}
                              className="hover:text-white transition-colors cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>

                          <div className="space-y-1">
                            {bots.map((bot) => {
                              const isBotSelected = ticks.has(bot.name);
                              return (
                                <button
                                  key={bot.name}
                                  onClick={() => toggleBot(account, bot.name)}
                                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-left text-sm transition-colors cursor-pointer ${
                                    isBotSelected
                                      ? "text-purple-300 hover:bg-purple-900/20"
                                      : "text-stone-500 hover:bg-stone-800/60"
                                  }`}
                                >
                                  <span
                                    className={
                                      isBotSelected
                                        ? "text-purple-400"
                                        : "text-stone-600"
                                    }
                                  >
                                    {isBotSelected ? (
                                      <CheckSquare className="h-3.5 w-3.5" />
                                    ) : (
                                      <Square className="h-3.5 w-3.5" />
                                    )}
                                  </span>
                                  <span className="flex-1 truncate">
                                    {bot.name}
                                  </span>
                                  {bot.currency_name && (
                                    <span className="text-xs text-stone-600 truncate max-w-24">
                                      {bot.currency_name}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {accounts.some((account) => !hasVotableBot(account)) && (
                  <div className="flex items-start gap-2 px-3 py-2 text-xs text-stone-600">
                    <Ban className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      Accounts with no active (non-blacklisted) bots cannot be
                      voted.
                    </span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-3 p-5 border-t border-stone-800">
          <button
            onClick={onClose}
            className={`flex-1 px-4 py-2.5 rounded-lg ${STONE_Button} text-stone-400 hover:text-white text-sm transition-colors cursor-pointer`}
          >
            Cancel
          </button>
          <button
            onClick={handleVote}
            disabled={disabled || noBots || loadingAccounts}
            className={`flex-1 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2 cursor-pointer ${
              disabled || noBots || loadingAccounts
                ? "bg-purple-600/40 text-purple-300/60 cursor-not-allowed"
                : "bg-purple-600 hover:bg-purple-700 text-white cursor-pointer"
            }`}
          >
            {voting ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" />
                Voting...
              </>
            ) : (
              <>
                <CoinsIcon className="h-4 w-4" />
                Vote ({botCount})
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
