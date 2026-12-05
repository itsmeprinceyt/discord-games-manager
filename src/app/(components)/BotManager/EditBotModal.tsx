"use client";
import { useState } from "react";
import { X, Save, Loader2, Pencil } from "lucide-react";
import axios from "axios";
import toast from "react-hot-toast";
import { BLUE_Button } from "../../../utils/CSS/Button.util";
import getAxiosErrorMessage from "../../../utils/Variables/getAxiosError.util";
import { isValidUrl } from "../../../utils/Validator/Url.util";
import { AdminBot } from "../../../types/Admin/BotManager/BotManager.type";

interface EditBotModalProps {
  isOpen: boolean;
  bot: AdminBot | null;
  onClose: () => void;
  onSaved: () => void;
}

interface BotEditFormValues {
  name: string;
  currency_name: string;
  vote_link: string;
  vote_link_alternate: string;
  normal_days: number;
  weekend_days: number;
}

type FieldErrors = Partial<Record<keyof BotEditFormValues | "form", string>>;

const FIELD_BASE =
  "w-full p-3 bg-stone-900/50 border rounded-lg text-white placeholder-stone-500 focus:outline-none focus:border-blue-600 ";

/**
 * @brief Edit popup for a bot card on /admin/bot-manager.
 *
 * Mirrors the rules of the create form (and of PATCH /api/admin/bot-manager/
 * [bot_id]) so the same input is accepted in both places.
 */
export default function EditBotModal({
  isOpen,
  bot,
  onClose,
  onSaved,
}: EditBotModalProps) {
  if (!isOpen || !bot) return null;

  // Opening another bot's popup gives this subtree a new key, so it remounts
  // with that bot's values instead of copying them into state from an effect.
  return (
    <BotEditForm key={bot.id} bot={bot} onClose={onClose} onSaved={onSaved} />
  );
}

interface BotEditFormProps {
  bot: AdminBot;
  onClose: () => void;
  onSaved: () => void;
}

function BotEditForm({ bot, onClose, onSaved }: BotEditFormProps) {
  const [form, setForm] = useState<BotEditFormValues>(() => ({
    name: bot.name,
    currency_name: bot.currency_name,
    vote_link: bot.vote_link ?? "",
    vote_link_alternate: bot.vote_link_alternate ?? "",
    normal_days: Number(bot.normal_days),
    weekend_days: Number(bot.weekend_days),
  }));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [loading, setLoading] = useState(false);

  const validate = (values: BotEditFormValues): FieldErrors => {
    const problems: FieldErrors = {};
    const name = values.name.trim();
    const currency = values.currency_name.trim();
    const voteLink = values.vote_link.trim();
    const voteLinkAlternate = values.vote_link_alternate.trim();

    if (!name) {
      problems.name = "Bot name is required";
    } else if (name.length > 30) {
      problems.name = "Bot name must be less than 30 characters";
    }

    if (!currency) {
      problems.currency_name = "Currency name is required";
    } else if (currency.length > 30) {
      problems.currency_name = "Currency name must be less than 30 characters";
    }

    if (!voteLink) {
      problems.vote_link = "Vote link is required";
    } else if (!isValidUrl(voteLink)) {
      problems.vote_link = "Please enter a valid URL";
    } else if (voteLink.length > 100) {
      problems.vote_link = "Vote link must be less than 100 characters";
    }

    if (voteLinkAlternate) {
      if (!isValidUrl(voteLinkAlternate)) {
        problems.vote_link_alternate = "Please enter a valid URL";
      } else if (voteLinkAlternate.length > 100) {
        problems.vote_link_alternate =
          "Alternate vote link must be less than 100 characters";
      }
    }

    if (
      !Number.isInteger(values.normal_days) ||
      values.normal_days < 1 ||
      values.normal_days > 30
    ) {
      problems.normal_days = "Normal days must be between 1 and 30";
    }

    if (
      !Number.isInteger(values.weekend_days) ||
      values.weekend_days < 0 ||
      values.weekend_days > 7
    ) {
      problems.weekend_days = "Weekend days must be between 0 and 7";
    }

    return problems;
  };

  const updateField = <K extends keyof BotEditFormValues>(
    key: K,
    value: BotEditFormValues[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined, form: undefined }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    const problems = validate(form);
    if (Object.keys(problems).length > 0) {
      setErrors(problems);
      return;
    }

    setLoading(true);
    setErrors({});

    try {
      const response = await axios.patch(`/api/admin/bot-manager/${bot.id}`, {
        name: form.name.trim(),
        currency_name: form.currency_name.trim(),
        vote_link: form.vote_link.trim(),
        vote_link_alternate: form.vote_link_alternate.trim(),
        normal_days: form.normal_days,
        weekend_days: form.weekend_days,
      });

      if (response.data.success) {
        toast.success(response.data.message || "Bot updated successfully!");
        onSaved();
        onClose();
      }
    } catch (err: unknown) {
      const message = getAxiosErrorMessage(err, "Error updating bot");
      setErrors({ form: message });
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    if (!loading) onClose();
  };

  const inputClass = (key: keyof BotEditFormValues) =>
    FIELD_BASE + (errors[key] ? "border-red-600" : "border-stone-700");

  const submitClass = loading
    ? "flex-1 p-3 bg-blue-900/50 cursor-not-allowed text-white rounded-lg font-medium flex items-center justify-center gap-2"
    : `flex-1 p-3 ${BLUE_Button} text-white rounded-lg font-medium flex items-center justify-center gap-2 cursor-pointer`;

  return (
    <div className="fixed inset-0 bg-black/90 flex items-center justify-center p-4 z-50">
      <div className="bg-black/90 border border-stone-800 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-3 border-b border-stone-800">
          <div className="flex items-center gap-2">
            <Pencil className="h-4 w-4 text-blue-400" />
            <h2 className="text-xl font-medium text-white">Edit Bot</h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={loading}
            className="p-2 hover:bg-stone-800 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            <X className="h-5 w-5 text-stone-400" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-xs text-stone-500">ID: {bot.id}</p>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Bot Name <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => updateField("name", e.target.value)}
              className={inputClass("name")}
              placeholder="Enter bot name"
              maxLength={30}
            />
            {errors.name && (
              <p className="text-xs text-red-500">{errors.name}</p>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Currency Name <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              value={form.currency_name}
              onChange={(e) => updateField("currency_name", e.target.value)}
              className={inputClass("currency_name")}
              placeholder="Coins, Tokens, Points"
              maxLength={30}
            />
            {errors.currency_name && (
              <p className="text-xs text-red-500">{errors.currency_name}</p>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Vote Link <span className="text-red-400">*</span>
            </label>
            <input
              type="url"
              value={form.vote_link}
              onChange={(e) => updateField("vote_link", e.target.value)}
              className={inputClass("vote_link")}
              placeholder="Link where you vote for this bot"
            />
            {errors.vote_link && (
              <p className="text-xs text-red-500">{errors.vote_link}</p>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Alternate Vote Link (Optional)
            </label>
            <input
              type="url"
              value={form.vote_link_alternate}
              onChange={(e) =>
                updateField("vote_link_alternate", e.target.value)
              }
              className={inputClass("vote_link_alternate")}
              placeholder="Alternative vote link (optional)"
            />
            {errors.vote_link_alternate && (
              <p className="text-xs text-yellow-500">
                {errors.vote_link_alternate}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-stone-300 mb-2">
                Normal Days <span className="text-red-400">*</span>
              </label>
              <input
                type="number"
                value={form.normal_days}
                onChange={(e) =>
                  updateField("normal_days", Number(e.target.value))
                }
                min="1"
                max="30"
                className={inputClass("normal_days")}
              />
              {errors.normal_days && (
                <p className="mt-1 text-xs text-red-500">
                  {errors.normal_days}
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-stone-300 mb-2">
                Weekend Days <span className="text-red-400">*</span>
              </label>
              <input
                type="number"
                value={form.weekend_days}
                onChange={(e) =>
                  updateField("weekend_days", Number(e.target.value))
                }
                min="0"
                max="7"
                className={inputClass("weekend_days")}
              />
              {errors.weekend_days && (
                <p className="mt-1 text-xs text-red-500">
                  {errors.weekend_days}
                </p>
              )}
            </div>
          </div>

          {errors.form && (
            <div className="p-3 bg-red-900/30 border border-red-800 text-red-400 rounded-lg text-sm">
              {errors.form}
            </div>
          )}

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={handleClose}
              disabled={loading}
              className="flex-1 p-3 border border-stone-700 text-stone-300 rounded-lg hover:bg-stone-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              Cancel
            </button>
            <button type="submit" disabled={loading} className={submitClass}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Save Changes
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
