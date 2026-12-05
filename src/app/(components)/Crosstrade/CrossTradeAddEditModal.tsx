"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  X,
  Calendar,
  DollarSign,
  IndianRupee,
  Check,
  Loader2,
  Wallet,
  AlertTriangle,
} from "lucide-react";
import axios from "axios";
import toast from "react-hot-toast";
import getAxiosErrorMessage from "../../../utils/Variables/getAxiosError.util";
import { CrossTradeRequestAPI } from "../../api/dashboard/account/[account_id]/crosstrade/route";
import { BLUE_Button, STONE_Button } from "../../../utils/CSS/Button.util";
import { SingleBotWalletResponse } from "../../api/dashboard/account/[account_id]/wallet/single-balance/route";
import {
  getLocalDateTimeString,
  isValidISODate,
} from "../../../utils/Variables/dateInput.util";
import ChecklistItem from "../ChecklistItem";
import { isValidUrl } from "../../../utils/Validator/Url.util";

interface BotAssociated {
  id: string;
  name: string;
}

interface CrossTrade {
  id: string;
  crosstrade_date: string;
  currency: "inr" | "usd";
  crosstrade_via: "upi" | "paypal" | "wise";
  amount_received: number;
  rate: string;
  conversion_rate: number;
  net_amount: number;
  traded_with: string;
  trade_with_name: string;
  trade_link: string;
  traded: boolean;
  paid: boolean;
  note: string;
  transaction_id?: string | null;
  sold_currencies?: number | null;
  bot_name?: string;
}

interface CrossTradeFormProps {
  accountId: string;
  onClose: () => void;
  onSuccess?: () => void;
  bot_associated?: BotAssociated[];
  isEditing?: boolean;
  tradeToEdit?: CrossTrade | null;
  accounts?: Array<{ id: string; name: string }>;
  onAccountChange?: (accountId: string) => void;
}

interface CrossTradeFormData {
  crosstrade_date: string;
  currency: "inr" | "usd";
  crosstrade_via: "upi" | "paypal" | "wise";
  amount_received: number;
  rate: string;
  conversion_rate: string;
  net_amount: number;
  traded_with: string;
  trade_with_name: string;
  trade_link: string;
  traded: boolean;
  paid: boolean;
  note: string;
  transaction_id: string;
  sold_currencies: string;
  selected_bot_id?: string;
  deduct_from_wallet?: boolean;
  deducted_amount?: number;
  bypass_wallet_balance?: number | null;
}

export default function CrossTradeAddEditModal({
  accountId,
  onClose,
  onSuccess,
  bot_associated = [],
  isEditing = false,
  tradeToEdit = null,
  accounts,
  onAccountChange,
}: CrossTradeFormProps) {
  const [loading, setLoading] = useState<boolean>(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [showWalletDeduction, setShowWalletDeduction] =
    useState<boolean>(false);
  const [walletInfo, setWalletInfo] = useState<SingleBotWalletResponse | null>(
    null,
  );
  const [loadingWalletInfo, setLoadingWalletInfo] = useState<boolean>(false);
  const [deductAmount, setDeductAmount] = useState<string>("");

  const [bypassWalletBalance, setBypassWalletBalance] = useState<string>("");
  const isBypassingWallet = bypassWalletBalance !== "";
  const hasFetchedBots = useRef<boolean>(false);
  const [loadingBots, setLoadingBots] = useState<boolean>(false);
  const [resolvedBots, setResolvedBots] =
    useState<BotAssociated[]>(bot_associated);

  const [conversionSuggestion, setConversionSuggestion] = useState<number>(0);
  const [conversionSuggestionDismissed, setConversionSuggestionDismissed] =
    useState<boolean>(false);

  const [amountChecks, setAmountChecks] = useState({
    required: false,
    positive: false,
  });

  const [netAmountChecks, setNetAmountChecks] = useState({
    required: false,
    positive: false,
  });

  const [rateChecks, setRateChecks] = useState({
    required: false,
  });

  const [conversionRateChecks, setConversionRateChecks] = useState({
    required: false,
    positive: false,
  });

  const [tradeLinkChecks, setTradeLinkChecks] = useState({
    required: false,
    validFormat: false,
  });

  const [dateError, setDateError] = useState<string>("");
  const [buyerIdSuggestion, setBuyerIdSuggestion] = useState<{
    traded_with: string;
    trade_with_name: string;
  } | null>(null);
  const [buyerNameSuggestions, setBuyerNameSuggestions] = useState<
    Array<{ traded_with: string; trade_with_name: string }>
  >([]);
  const [buyerIdSuggestionDismissed, setBuyerIdSuggestionDismissed] =
    useState<boolean>(false);
  const [dismissedBuyerNameIds, setDismissedBuyerNameIds] = useState<string[]>(
    [],
  );

  const getInitialFormData = (): CrossTradeFormData => {
    if (isEditing && tradeToEdit) {
      const editDate = new Date(tradeToEdit.crosstrade_date);
      const localDate = isValidISODate(tradeToEdit.crosstrade_date)
        ? getLocalDateTimeString(editDate)
        : getLocalDateTimeString();
      let selectedBotId = "";
      if (tradeToEdit.bot_name && bot_associated.length > 0) {
        const foundBot = bot_associated.find(
          (bot) => bot.name === tradeToEdit.bot_name,
        );
        selectedBotId = foundBot ? foundBot.id : "";
      }

      if (!selectedBotId && bot_associated.length > 0) {
        selectedBotId = bot_associated[0].id;
      }

      return {
        crosstrade_date: localDate,
        currency: tradeToEdit.currency,
        crosstrade_via: tradeToEdit.crosstrade_via,
        amount_received: tradeToEdit.amount_received,
        rate: tradeToEdit.rate || "",
        conversion_rate: tradeToEdit.conversion_rate?.toString() || "",
        net_amount: tradeToEdit.net_amount,
        traded_with: tradeToEdit.traded_with || "",
        trade_with_name: tradeToEdit.trade_with_name || "",
        trade_link: tradeToEdit.trade_link || "",
        traded: tradeToEdit.traded,
        paid: tradeToEdit.paid,
        note: tradeToEdit.note || "",
        transaction_id: tradeToEdit.transaction_id || "",
        sold_currencies: tradeToEdit.sold_currencies?.toString() || "",
        selected_bot_id: selectedBotId,
        deduct_from_wallet: false,
        deducted_amount: 0,
        bypass_wallet_balance: null,
      };
    }

    return {
      crosstrade_date: getLocalDateTimeString(),
      currency: "inr",
      crosstrade_via: "upi",
      amount_received: 0,
      rate: "",
      conversion_rate: "",
      net_amount: 0,
      traded_with: "",
      trade_with_name: "",
      trade_link: "",
      traded: true,
      paid: true,
      note: "",
      transaction_id: "",
      sold_currencies: "",
      selected_bot_id: resolvedBots.length > 0 ? resolvedBots[0].id : "",
      deduct_from_wallet: false,
      deducted_amount: 0,
      bypass_wallet_balance: null,
    };
  };

  const [formData, setFormData] =
    useState<CrossTradeFormData>(getInitialFormData());

  const validateTradeLink = (value: string) => {
    const trimmed = value.trim();
    setTradeLinkChecks({
      required: trimmed.length > 0,
      validFormat: trimmed.length > 0 && isValidUrl(trimmed),
    });

    if (trimmed && !isValidUrl(trimmed)) {
      setErrors((prev) => ({
        ...prev,
        trade_link: "Please enter a valid URL",
      }));
    } else {
      setErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors.trade_link;
        return newErrors;
      });
    }
  };

  useEffect(() => {
    const func = () => {
      setBuyerIdSuggestionDismissed(false);
      const tradedWith = formData.traded_with.trim();
      if (!tradedWith || !accountId) {
        setBuyerIdSuggestion(null);
        return;
      }
      const handle = setTimeout(async () => {
        try {
          const response = await axios.get(
            `/api/dashboard/account/${accountId}/crosstrade/buyer-suggestion`,
            { params: { traded_with: tradedWith } },
          );
          if (response.data.success && response.data.data.length > 0) {
            setBuyerIdSuggestion(response.data.data[0]);
          } else {
            setBuyerIdSuggestion(null);
          }
        } catch {
          setBuyerIdSuggestion(null);
        }
      }, 400);

      return () => clearTimeout(handle);
    };
    func();
  }, [formData.traded_with, accountId]);

  useEffect(() => {
    const func = () => {
      setDismissedBuyerNameIds([]);
      const tradeWithName = formData.trade_with_name.trim();
      if (tradeWithName.length < 2 || !accountId) {
        setBuyerNameSuggestions([]);
        return;
      }

      const handle = setTimeout(async () => {
        try {
          const response = await axios.get(
            `/api/dashboard/account/${accountId}/crosstrade/buyer-suggestion`,
            { params: { trade_with_name: tradeWithName } },
          );
          setBuyerNameSuggestions(
            response.data.success ? response.data.data : [],
          );
        } catch {
          setBuyerNameSuggestions([]);
        }
      }, 400);

      return () => clearTimeout(handle);
    };
    func();
  }, [formData.trade_with_name, accountId]);

  useEffect(() => {
    const func = () => {
      if (isEditing && tradeToEdit) {
        if (tradeToEdit.trade_link) validateTradeLink(tradeToEdit.trade_link);
      }
    };
    func();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (
      hasFetchedBots.current ||
      resolvedBots.length > 0 ||
      isEditing ||
      !accountId
    )
      return;

    hasFetchedBots.current = true;

    const fetchBots = async () => {
      setLoadingBots(true);
      try {
        const response = await axios.get(
          `/api/dashboard/account/${accountId}/crosstrade/bots`,
        );
        if (response.data.success) {
          const bots = response.data.data;
          setResolvedBots(bots);
          if (bots.length > 0) {
            setFormData((prev) => ({
              ...prev,
              selected_bot_id: bots[0].id,
            }));
          }
        }
      } catch {
        // silently fail — bot selection just won't show
      } finally {
        setLoadingBots(false);
      }
    };

    fetchBots();
  }, [accountId, isEditing, resolvedBots.length]);

  useEffect(() => {
    const func = () => {
      hasFetchedBots.current = false;
      setResolvedBots([]);
      setFormData((prev) => ({ ...prev, selected_bot_id: "" }));
    };
    func();
  }, [accountId]);

  useEffect(() => {
    const fetchWalletInfo = async () => {
      if (!showWalletDeduction || !formData.selected_bot_id || isEditing) {
        setWalletInfo(null);
        setDeductAmount("");
        setBypassWalletBalance("");
        return;
      }

      setLoadingWalletInfo(true);
      try {
        const response = await axios.post(
          `/api/dashboard/account/${accountId}/wallet/single-balance`,
          { botAccount: formData.selected_bot_id },
        );

        if (response.data.success) {
          setWalletInfo({
            currency_name: response.data.data.currency_name,
            balance: response.data.data.balance,
          });
        }
      } catch (error) {
        console.error("Error fetching wallet info:", error);
        toast.error("Failed to fetch wallet information");
        setWalletInfo(null);
      } finally {
        setLoadingWalletInfo(false);
      }
    };

    fetchWalletInfo();
  }, [showWalletDeduction, formData.selected_bot_id, accountId, isEditing]);

  useEffect(() => {
    const func = () => {
      setConversionSuggestionDismissed(false);
      if (formData.currency !== "usd" || !accountId) {
        setConversionSuggestion(0);
        return;
      }

      const fetchLastConversionRate = async () => {
        try {
          const response = await axios.get(
            `/api/dashboard/account/${accountId}/crosstrade/last-conversion-rate`,
          );
          if (response.data.success) {
            const rate = response.data.data.conversion_rate;
            setConversionSuggestion(rate > 0 ? rate : 0);
          }
        } catch {
          setConversionSuggestion(0);
        }
      };

      fetchLastConversionRate();
    };
    func();
  }, [formData.currency, accountId]);

  const handleDeductAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;

    if (value === "" || /^\d+$/.test(value)) {
      const numValue = value === "" ? 0 : parseInt(value, 10);

      setDeductAmount(value);
      setFormData((prev) => ({
        ...prev,
        deducted_amount: numValue,
      }));
    }
  };

  const handleSoldCurrenciesChange = (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const { value } = e.target;

    if (value === "" || /^\d+$/.test(value)) {
      setFormData((prev) => ({
        ...prev,
        sold_currencies: value,
      }));
    }
  };

  const handleBypassWalletChange = (val: string) => {
    if (val === "" || /^\d+$/.test(val)) {
      setBypassWalletBalance(val);
      setFormData((prev) => ({
        ...prev,
        bypass_wallet_balance: val === "" ? null : parseInt(val, 10),
      }));
    }
  };

  const validateDateTime = (dateTimeString: string) => {
    if (!dateTimeString) {
      setDateError("Date and time are required");
      return false;
    }

    const dateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
    if (!dateTimePattern.test(dateTimeString)) {
      setDateError("Invalid date/time format");
      return false;
    }

    const [datePart, timePart] = dateTimeString.split("T");
    const [year, month, day] = datePart.split("-").map(Number);
    const [hours, minutes] = timePart.split(":").map(Number);

    if (year < 1000 || year > 9999) {
      setDateError("Year must be between 1000 and 9999");
      return false;
    }

    if (month < 1 || month > 12) {
      setDateError("Month must be between 01 and 12");
      return false;
    }

    const daysInMonth = new Date(year, month, 0).getDate();
    if (day < 1 || day > daysInMonth) {
      setDateError(
        `Day must be between 01 and ${daysInMonth} for month ${month}`,
      );
      return false;
    }

    if (hours < 0 || hours > 23) {
      setDateError("Hour must be between 00 and 23");
      return false;
    }

    if (minutes < 0 || minutes > 59) {
      setDateError("Minutes must be between 00 and 59");
      return false;
    }

    const date = new Date(dateTimeString);
    if (isNaN(date.getTime())) {
      setDateError("Invalid date/time");
      return false;
    }

    setDateError("");
    return true;
  };

  const validateAmountReceived = (value: number) => {
    setAmountChecks({
      required: value > 0,
      positive: value > 0,
    });

    if (!value || value <= 0) {
      setErrors((prev) => ({
        ...prev,
        amount_received: "Amount received must be greater than 0",
      }));
    } else {
      setErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors.amount_received;
        return newErrors;
      });
    }
  };

  const validateNetAmount = (value: number) => {
    setNetAmountChecks({
      required: value > 0,
      positive: value > 0,
    });

    if (!value || value <= 0) {
      setErrors((prev) => ({
        ...prev,
        net_amount: "Net amount must be greater than 0",
      }));
    } else {
      setErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors.net_amount;
        return newErrors;
      });
    }
  };

  const validateRate = (value: string) => {
    setRateChecks({
      required: value.trim().length > 0,
    });

    if (!value.trim()) {
      setErrors((prev) => ({ ...prev, rate: "Rate is required" }));
    } else {
      setErrors((prev) => {
        const newErrors = { ...prev };
        delete newErrors.rate;
        return newErrors;
      });
    }
  };

  const validateConversionRate = useCallback(
    (value: string) => {
      if (formData.currency === "usd") {
        const numValue = parseFloat(value);
        const isValid = value.trim() !== "" && !isNaN(numValue) && numValue > 0;

        setConversionRateChecks({
          required: isValid,
          positive: isValid,
        });

        if (!isValid) {
          setErrors((prev) => ({
            ...prev,
            conversion_rate: "Conversion rate must be greater than 0 for USD",
          }));
        } else {
          setErrors((prev) => {
            const newErrors = { ...prev };
            delete newErrors.conversion_rate;
            return newErrors;
          });
        }
      } else {
        setErrors((prev) => {
          const newErrors = { ...prev };
          delete newErrors.conversion_rate;
          return newErrors;
        });
        setConversionRateChecks({
          required: false,
          positive: false,
        });
      }
    },
    [formData.currency],
  );

  useEffect(() => {
    const func = () => {
      validateAmountReceived(formData.amount_received);
      validateNetAmount(formData.net_amount);
      validateRate(formData.rate);
      if (formData.currency === "usd") {
        validateConversionRate(formData.conversion_rate);
      } else {
        setErrors((prev) => {
          const newErrors = { ...prev };
          delete newErrors.conversion_rate;
          return newErrors;
        });
      }
    };
    func();
  }, [
    formData.amount_received,
    formData.conversion_rate,
    formData.currency,
    formData.net_amount,
    formData.rate,
    validateConversionRate,
  ]);

  const handleCurrencyChange = (currency: "inr" | "usd") => {
    const defaultPaymentMethod = currency === "inr" ? "upi" : "paypal";

    setFormData({
      crosstrade_date: getLocalDateTimeString(),
      currency,
      crosstrade_via: defaultPaymentMethod,
      amount_received: 0,
      rate: "",
      conversion_rate: "",
      net_amount: 0,
      traded_with: "",
      trade_with_name: "",
      trade_link: "",
      traded: true,
      paid: true,
      note: "",
      transaction_id: "",
      sold_currencies: "",
      selected_bot_id:
        formData.selected_bot_id ||
        (resolvedBots.length > 0 ? resolvedBots[0].id : ""),
      deduct_from_wallet: false,
      deducted_amount: 0,
      bypass_wallet_balance: null,
    });

    setShowWalletDeduction(false);
    setWalletInfo(null);
    setDeductAmount("");
    setBypassWalletBalance("");
    setConversionSuggestion(0);
    setBuyerIdSuggestion(null);
    setBuyerNameSuggestions([]);
    setConversionSuggestionDismissed(false);
    setBuyerIdSuggestionDismissed(false);
    setDismissedBuyerNameIds([]);

    setAmountChecks({ required: false, positive: false });
    setNetAmountChecks({ required: false, positive: false });
    setRateChecks({ required: false });
    setConversionRateChecks({ required: false, positive: false });
    setTradeLinkChecks({ required: false, validFormat: false });
    setDateError("");
    setErrors((prev) => {
      const newErrors = { ...prev };
      delete newErrors.conversion_rate;
      delete newErrors.traded_with;
      delete newErrors.trade_link;
      return newErrors;
    });
  };

  const handleDateTimeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { value } = e.target;

    setFormData((prev) => ({
      ...prev,
      crosstrade_date: value,
    }));

    validateDateTime(value);
  };

  const handleInputChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >,
  ) => {
    const { name, value, type } = e.target;

    if (type === "checkbox") {
      const checkbox = e.target as HTMLInputElement;
      setFormData((prev) => ({
        ...prev,
        [name]: checkbox.checked,
      }));

      if (name === "deduct_from_wallet") {
        setShowWalletDeduction(checkbox.checked);
        if (!checkbox.checked) {
          setDeductAmount("");
          setBypassWalletBalance("");
        }
      }
    } else if (type === "number" && name !== "conversion_rate") {
      const numValue = Number(value);
      setFormData((prev) => ({
        ...prev,
        [name]: numValue,
      }));

      if (name === "amount_received") validateAmountReceived(numValue);
      if (name === "net_amount") validateNetAmount(numValue);
    } else {
      if (name !== "rate") {
        setFormData((prev) => ({
          ...prev,
          [name]: value,
        }));
      }

      if (name === "rate") {
        const normalizedRate = value
          .replace(/\s*:\s*/g, ":")
          .replace(/\s+/g, " ")
          .trim();

        validateRate(normalizedRate);

        setFormData((prev) => ({
          ...prev,
          rate: normalizedRate,
        }));

        return;
      }
      if (name === "trade_link") validateTradeLink(value);
      if (name === "conversion_rate") validateConversionRate(value);
    }
  };

  const handleDateTimeBlur = () => {
    const date = new Date(formData.crosstrade_date);

    if (isNaN(date.getTime())) {
      setFormData((prev) => ({
        ...prev,
        crosstrade_date: getLocalDateTimeString(),
      }));
      setDateError("");
    } else {
      const formatted = getLocalDateTimeString(date);
      setFormData((prev) => ({
        ...prev,
        crosstrade_date: formatted,
      }));
      validateDateTime(formatted);
    }
  };

  const handleConversionSuggestionClick = () => {
    const rateString = conversionSuggestion.toString();
    setFormData((prev) => ({
      ...prev,
      conversion_rate: rateString,
    }));
    validateConversionRate(rateString);
  };

  const showBuyerIdSuggestion =
    !!buyerIdSuggestion &&
    !buyerIdSuggestionDismissed &&
    buyerIdSuggestion.trade_with_name.trim().toLowerCase() !==
      formData.trade_with_name.trim().toLowerCase();

  const filteredBuyerNameSuggestions = buyerNameSuggestions.filter(
    (s) =>
      s.traded_with !== formData.traded_with.trim() &&
      !dismissedBuyerNameIds.includes(s.traded_with),
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateDateTime(formData.crosstrade_date)) {
      toast.error("Please enter a valid date and time");
      return;
    }

    if (resolvedBots.length > 0 && !formData.selected_bot_id) {
      toast.error("Please select a bot");
      return;
    }

    if (showWalletDeduction && walletInfo) {
      const amount = parseInt(deductAmount, 10);
      if (deductAmount !== "" && (isNaN(amount) || amount < 0)) {
        toast.error("Please enter a valid non-negative amount to deduct");
        return;
      }

      if (!isBypassingWallet && amount > 0 && amount > walletInfo.balance) {
        toast.error(
          `Insufficient balance. Available: ${walletInfo.balance} ${walletInfo.currency_name}. Use bypass to override or set amount to 0.`,
        );
        return;
      }
    }

    validateAmountReceived(formData.amount_received);
    validateNetAmount(formData.net_amount);
    validateRate(formData.rate);
    if (formData.currency === "usd") {
      validateConversionRate(formData.conversion_rate);
    }

    if (Object.keys(errors).length > 0 || dateError) {
      toast.error("Please fix the errors in the form");
      return;
    }

    if (
      !amountChecks.positive ||
      !netAmountChecks.positive ||
      !rateChecks.required
    ) {
      toast.error("Please complete all required fields");
      return;
    }

    if (formData.currency === "usd") {
      const conversionNum = parseFloat(formData.conversion_rate);
      if (isNaN(conversionNum) || conversionNum <= 0) {
        toast.error("Conversion rate is required for USD");
        return;
      }
    }

    if (isEditing && formData.sold_currencies !== "") {
      const soldNum = parseInt(formData.sold_currencies, 10);
      if (isNaN(soldNum) || soldNum <= 0) {
        toast.error("Sold currencies must be a whole number greater than 0");
        return;
      }
    }

    setLoading(true);

    try {
      const localDate = new Date(formData.crosstrade_date);
      if (isNaN(localDate.getTime())) {
        toast.error("Invalid date selected");
        return;
      }
      const isoDate = localDate.toISOString();

      // On create the sold amount is whatever was deducted from the wallet; on
      // edit the dedicated "Sold Currencies" input owns it and nothing else.
      const soldCurrenciesValue = isEditing
        ? formData.sold_currencies === ""
          ? null
          : parseInt(formData.sold_currencies, 10)
        : showWalletDeduction && parseInt(deductAmount, 10) > 0
          ? parseInt(deductAmount, 10)
          : null;

      const requestData: CrossTradeRequestAPI = {
        crosstrade_date: isoDate,
        currency: formData.currency,
        crosstrade_via: formData.crosstrade_via,
        amount_received: formData.amount_received,
        rate: formData.rate || null,
        conversion_rate:
          formData.currency === "usd" && formData.conversion_rate
            ? formData.conversion_rate
            : null,
        net_amount: formData.net_amount,
        traded_with: formData.traded_with.trim() || null,
        trade_with_name: formData.trade_with_name.trim() || null,
        trade_link: formData.trade_link.trim(),
        traded: formData.traded,
        paid: formData.paid,
        note: formData.note.trim() || null,
        transaction_id: formData.transaction_id.trim() || null,
        sold_currencies: soldCurrenciesValue,
        deduct_from_wallet: showWalletDeduction,
        deducted_amount: deductAmount ? parseInt(deductAmount, 10) : null,
        bypass_wallet_balance: isBypassingWallet
          ? parseInt(bypassWalletBalance, 10)
          : null,
      };

      if (formData.selected_bot_id) {
        requestData.bot_id = formData.selected_bot_id;
        requestData.bot_account_id = accountId;
      }

      let response;
      if (isEditing && tradeToEdit) {
        response = await axios.put(
          `/api/dashboard/account/${accountId}/crosstrade/${tradeToEdit.id}`,
          requestData,
        );
      } else {
        response = await axios.post(
          `/api/dashboard/account/${accountId}/crosstrade`,
          requestData,
        );
      }

      if (response.data.success) {
        toast.success(
          isEditing
            ? "Cross trade updated successfully!"
            : "Cross trade created successfully!",
        );
        onSuccess?.();
        onClose();
      }
    } catch (error: unknown) {
      toast.error(
        getAxiosErrorMessage(
          error,
          isEditing
            ? "Error updating cross trade"
            : "Error creating cross trade",
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/90 flex items-center justify-center p-4 z-50">
      <div className="bg-black/90 border border-stone-800 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-stone-800">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-medium text-white">
              {isEditing ? "Edit Crosstrade" : "New Crosstrade"}
            </h2>
            {isEditing && (
              <span className="px-2 py-1 bg-blue-900/30 text-blue-400 text-xs rounded border border-blue-800">
                Editing: #{tradeToEdit?.id}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-stone-800 rounded-lg transition-colors cursor-pointer"
          >
            <X className="h-5 w-5 text-stone-400" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {accounts && accounts.length > 0 && (
            <div className="space-y-2">
              <label className="block text-sm font-medium text-stone-300 mb-2">
                Account <span className="text-red-400">*</span>
              </label>
              <select
                value={accountId}
                onChange={(e) => onAccountChange?.(e.target.value)}
                className="w-full p-2.5 bg-stone-900/50 border border-stone-700 rounded-lg text-white focus:outline-none cursor-pointer"
              >
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Currency <span className="text-red-400">*</span>
            </label>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => handleCurrencyChange("inr")}
                className={`flex-1 p-3 border rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  formData.currency === "inr"
                    ? "border-blue-600 bg-blue-900/20"
                    : "border-stone-700 hover:border-stone-600"
                }`}
              >
                <IndianRupee
                  className={`h-4 w-4 ${
                    formData.currency === "inr"
                      ? "text-blue-400"
                      : "text-stone-500"
                  }`}
                />
                <span
                  className={`font-medium ${
                    formData.currency === "inr"
                      ? "text-blue-400"
                      : "text-stone-300"
                  }`}
                >
                  INR
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleCurrencyChange("usd")}
                className={`flex-1 p-3 border rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  formData.currency === "usd"
                    ? "border-blue-600 bg-blue-900/20"
                    : "border-stone-700 hover:border-stone-600"
                }`}
              >
                <DollarSign
                  className={`h-4 w-4 ${
                    formData.currency === "usd"
                      ? "text-blue-400"
                      : "text-stone-500"
                  }`}
                />
                <span
                  className={`font-medium ${
                    formData.currency === "usd"
                      ? "text-blue-400"
                      : "text-stone-300"
                  }`}
                >
                  USD
                </span>
              </button>
            </div>
          </div>

          {(loadingBots || resolvedBots.length > 0) && (
            <div className="space-y-2">
              <label className="block text-sm font-medium text-stone-300 mb-2">
                Select Bot <span className="text-red-400">*</span>
              </label>
              {loadingBots ? (
                <div className="w-full p-2.5 bg-stone-900/50 border border-stone-700 rounded-lg flex items-center gap-2 text-stone-400">
                  <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                  <span className="text-sm">Loading bots...</span>
                </div>
              ) : (
                <select
                  name="selected_bot_id"
                  value={formData.selected_bot_id || ""}
                  onChange={handleInputChange}
                  className="w-full p-2.5 bg-stone-900/50 border border-stone-700 rounded-lg text-white focus:outline-none cursor-pointer"
                  required
                >
                  <option value="" disabled>
                    Select a bot
                  </option>
                  {resolvedBots.map((bot) => (
                    <option key={bot.id} value={bot.id}>
                      {bot.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {!isEditing && !loadingBots && resolvedBots.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between p-3 bg-stone-900/50 border border-stone-700 rounded-lg">
                <div className="flex items-center gap-3">
                  <Wallet className="h-5 w-5 text-stone-400" />
                  <div>
                    <label className="text-sm font-medium text-white">
                      Deduct amount from wallet
                    </label>
                    <p className="text-xs text-stone-500">
                      Automatically deduct from selected bot&apos;s wallet
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowWalletDeduction(!showWalletDeduction);
                    setFormData((prev) => ({
                      ...prev,
                      deduct_from_wallet: !showWalletDeduction,
                    }));
                    if (!showWalletDeduction) {
                      setDeductAmount("");
                      setBypassWalletBalance("");
                    }
                  }}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none cursor-pointer ${
                    showWalletDeduction ? "bg-blue-700" : "bg-stone-700"
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      showWalletDeduction ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              {showWalletDeduction && (
                <div className="space-y-3 p-3 bg-stone-900/50 border border-stone-700 rounded-lg">
                  {loadingWalletInfo ? (
                    <div className="flex items-center gap-2 text-stone-400">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span className="text-sm">Fetching wallet info...</span>
                    </div>
                  ) : walletInfo ? (
                    <>
                      <div className="flex items-center justify-between border-b border-stone-700 pb-2.5">
                        <span className="text-sm text-stone-400">
                          Available in wallet:
                        </span>
                        <span className="text-lg font-medium text-white">
                          {walletInfo.balance}{" "}
                          {walletInfo.balance > 1
                            ? `${walletInfo.currency_name}s`
                            : walletInfo.currency_name}
                        </span>
                      </div>

                      <>
                        <div className="space-y-2">
                          <label className="block text-sm font-medium text-stone-300">
                            Amount to deduct
                          </label>
                          <input
                            type="text"
                            value={deductAmount}
                            onChange={handleDeductAmountChange}
                            className="w-full p-2.5 bg-stone-900/50 border border-stone-700 rounded-lg text-white focus:outline-none"
                            placeholder="Enter amount"
                          />
                          <p className="text-xs text-stone-500">
                            Saved with the trade as the sold currency amount.
                          </p>

                          {deductAmount && walletInfo && (
                            <>
                              {parseInt(deductAmount, 10) === 0 ? (
                                <p className="text-xs text-yellow-500 flex items-center gap-1">
                                  <AlertTriangle className="h-3 w-3" />
                                  Amount is 0. Use bypass to set final balance.
                                </p>
                              ) : parseInt(deductAmount, 10) >
                                walletInfo.balance ? (
                                <>
                                  <p className="text-xs text-orange-500 flex items-center gap-1">
                                    <AlertTriangle className="h-3 w-3" />
                                    Amount exceeds available balance. New
                                    balance will be 0. Use bypass to override.
                                  </p>
                                  <p className="text-xs text-stone-400">
                                    Available: {walletInfo.balance}{" "}
                                    {walletInfo.currency_name}
                                    {walletInfo.balance > 1 ? "s" : ""}
                                  </p>
                                </>
                              ) : (
                                <p className="text-xs text-blue-500">
                                  New Wallet Balance:{" "}
                                  {walletInfo.balance - Number(deductAmount)}{" "}
                                  {walletInfo.currency_name}
                                  {walletInfo.balance - Number(deductAmount) > 1
                                    ? "s"
                                    : ""}
                                </p>
                              )}
                            </>
                          )}
                        </div>

                        {deductAmount && (
                          <div className="pt-2 border-t border-stone-800 space-y-1.5">
                            <label className="text-xs text-orange-500 flex items-center gap-1">
                              <AlertTriangle className="h-3 w-3" />
                              Override end balance (bypass)
                            </label>
                            <input
                              type="text"
                              value={bypassWalletBalance}
                              onChange={(e) =>
                                handleBypassWalletChange(e.target.value)
                              }
                              placeholder="Enter final balance to override"
                              className="w-full p-2.5 bg-orange-950/20 border border-orange-800/50 rounded-lg text-orange-300 text-sm focus:outline-none"
                            />
                            {isBypassingWallet && (
                              <div className="flex justify-between text-xs">
                                <span className="text-orange-600">
                                  Bypassing to:
                                </span>
                                <span className="text-orange-400 font-medium">
                                  {parseInt(bypassWalletBalance, 10) || 0}{" "}
                                  {walletInfo.currency_name}
                                  {parseInt(bypassWalletBalance, 10) > 1
                                    ? "s"
                                    : ""}
                                </span>
                              </div>
                            )}
                            {!isBypassingWallet &&
                              parseInt(deductAmount, 10) > 0 && (
                                <p className="text-xs text-stone-500">
                                  Leave empty to auto-compute from deduction
                                </p>
                              )}
                          </div>
                        )}
                      </>
                    </>
                  ) : (
                    <p className="text-sm text-yellow-500">
                      No wallet found for this bot
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {showWalletDeduction && isBypassingWallet && (
            <div className="p-3 bg-orange-950/30 border border-orange-700/50 rounded-lg flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-orange-500 mt-0.5 shrink-0" />
              <p className="text-xs text-orange-400">
                <span className="font-medium">
                  Bypass mode active for wallet.
                </span>{" "}
                Wallet balance will be set directly to{" "}
                {parseInt(bypassWalletBalance, 10) || 0} instead of
                auto-computed.
              </p>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Crosstrade Date <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-stone-500" />
              <input
                type="datetime-local"
                name="crosstrade_date"
                value={formData.crosstrade_date}
                onChange={handleDateTimeChange}
                onBlur={handleDateTimeBlur}
                className={`w-full pl-10 pr-4 py-2.5 bg-stone-900/50 border ${
                  dateError ? "border-red-600" : "border-stone-700"
                } rounded-lg text-white focus:outline-none focus:border-blue-600 cursor-pointer`}
                required
                min="2020-01-01T00:00"
                max="2100-12-31T23:59"
                step="60"
              />
            </div>
            {dateError && <p className="text-xs text-red-500">{dateError}</p>}
            <p className="text-xs text-stone-500">
              Format: YYYY-MM-DD HH:MM (24-hour format)
            </p>
          </div>

          {isEditing && tradeToEdit?.sold_currencies != null && (
            <div className="space-y-2">
              <label className="block text-sm font-medium text-stone-300 mb-2">
                Sold Currencies
              </label>
              <input
                type="text"
                inputMode="numeric"
                name="sold_currencies"
                value={formData.sold_currencies}
                onChange={handleSoldCurrenciesChange}
                placeholder="Currency amount sold"
                className="w-full p-2.5 bg-stone-900/50 border border-stone-700 rounded-lg text-white focus:outline-none focus:border-blue-600"
              />
              <p className="text-xs text-stone-500">
                Updates only this value — the wallet balance is not touched.
                Clear it to remove the amount.
              </p>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Payment Method <span className="text-red-400">*</span>
            </label>
            <select
              name="crosstrade_via"
              value={formData.crosstrade_via}
              onChange={handleInputChange}
              className="w-full p-2.5 bg-stone-900/50 border border-stone-700 rounded-lg text-white focus:outline-none cursor-pointer"
              required
            >
              {formData.currency === "inr" ? (
                <>
                  <option value="upi">UPI</option>
                  <option value="wise">Wise</option>
                </>
              ) : (
                <>
                  <option value="paypal">PayPal</option>
                  <option value="wise">Wise</option>
                </>
              )}
            </select>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Transaction ID
            </label>
            <input
              type="text"
              name="transaction_id"
              value={formData.transaction_id}
              onChange={handleInputChange}
              maxLength={100}
              placeholder="Payment reference (optional)"
              className="w-full p-2.5 bg-stone-900/50 border border-stone-700 rounded-lg text-white focus:outline-none focus:border-blue-600"
            />
            <p className="text-xs text-stone-500">
              {formData.transaction_id.length}/100
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Amount Received <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              {formData.currency === "inr" ? (
                <IndianRupee className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-stone-500" />
              ) : (
                <DollarSign className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-stone-500" />
              )}
              <input
                type="number"
                name="amount_received"
                value={formData.amount_received || ""}
                onChange={handleInputChange}
                min="0.01"
                step="0.01"
                className={`w-full pl-10 pr-4 py-2.5 bg-stone-900/50 border ${
                  errors.amount_received ? "border-red-600" : "border-stone-700"
                } rounded-lg text-white focus:outline-none focus:border-blue-600 cursor-text`}
                placeholder="Enter amount received"
              />
            </div>

            {errors.amount_received && (
              <p className="text-xs text-red-500">{errors.amount_received}</p>
            )}

            {formData.amount_received > 0 && (
              <div className="mt-2 p-3 bg-stone-900/30 rounded-lg space-y-1">
                <p className="text-xs text-stone-400 mb-2">
                  Amount received requirements:
                </p>
                <div className="grid grid-cols-1 gap-1">
                  <ChecklistItem
                    checked={amountChecks.positive}
                    label="Must be greater than 0"
                    error={formData.amount_received <= 0}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Rate <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              name="rate"
              value={formData.rate}
              onChange={handleInputChange}
              className={`w-full p-2.5 bg-stone-900/50 border ${
                errors.rate ? "border-red-600" : "border-stone-700"
              } rounded-lg text-white focus:outline-none focus:border-blue-600 cursor-text`}
              placeholder="30:1$ (Write 'N/A' if not applicable)"
            />

            {errors.rate && (
              <p className="text-xs text-red-500">{errors.rate}</p>
            )}
          </div>

          {formData.currency === "usd" && (
            <div className="space-y-2">
              <label className="block text-sm font-medium text-stone-300 mb-2">
                Conversion Rate <span className="text-red-400">*</span>
              </label>

              {conversionSuggestion > 0 && !conversionSuggestionDismissed && (
                <div className="mb-3 flex items-center gap-1 bg-stone-900 border border-stone-700 rounded-lg pl-3 pr-1.5 py-1.5 w-fit">
                  <button
                    type="button"
                    onClick={handleConversionSuggestionClick}
                    className="text-xs text-stone-300 hover:text-white transition-colors cursor-pointer"
                  >
                    Recent Rate: {conversionSuggestion}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConversionSuggestionDismissed(true)}
                    className="p-1 rounded text-stone-500 hover:text-stone-300 hover:bg-stone-800 transition-colors cursor-pointer"
                    aria-label="Dismiss suggestion"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}

              <input
                type="text"
                name="conversion_rate"
                value={formData.conversion_rate}
                onChange={handleInputChange}
                className={`w-full p-2.5 bg-stone-900/50 border ${
                  errors.conversion_rate ? "border-red-600" : "border-stone-700"
                } rounded-lg text-white focus:outline-none focus:border-blue-600 cursor-text`}
                placeholder="82.4567891234567890 (up to 16 decimal places)"
              />

              {errors.conversion_rate && (
                <p className="text-xs text-red-500">{errors.conversion_rate}</p>
              )}

              {formData.conversion_rate &&
                parseFloat(formData.conversion_rate) > 0 && (
                  <div className="mt-2 p-3 bg-stone-900/30 rounded-lg space-y-1">
                    <p className="text-xs text-stone-400 mb-2">
                      Conversion rate requirements:
                    </p>
                    <div className="grid grid-cols-1 gap-1">
                      <ChecklistItem
                        checked={conversionRateChecks.positive}
                        label="Must be greater than 0"
                        error={parseFloat(formData.conversion_rate) <= 0}
                      />
                    </div>
                  </div>
                )}

              <p className="text-xs text-stone-500">
                Enter conversion rate with up to 16 decimal places
              </p>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Net Amount <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              {formData.currency === "inr" ? (
                <IndianRupee className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-stone-500" />
              ) : (
                <DollarSign className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-stone-500" />
              )}
              <input
                type="number"
                name="net_amount"
                value={formData.net_amount || ""}
                onChange={handleInputChange}
                min="0.01"
                step="0.01"
                className={`w-full pl-10 pr-4 py-2.5 bg-stone-900/50 border ${
                  errors.net_amount ? "border-red-600" : "border-stone-700"
                } rounded-lg text-white focus:outline-none focus:border-blue-600 cursor-text`}
                placeholder="Amount you received after any deduction"
              />
            </div>

            {errors.net_amount && (
              <p className="text-xs text-red-500">{errors.net_amount}</p>
            )}

            {formData.net_amount > 0 && (
              <div className="mt-2 p-3 bg-stone-900/30 rounded-lg space-y-1">
                <p className="text-xs text-stone-400 mb-2">
                  Net amount requirements:
                </p>
                <div className="grid grid-cols-1 gap-1">
                  <ChecklistItem
                    checked={netAmountChecks.positive}
                    label="Must be greater than 0"
                    error={formData.net_amount <= 0}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Buyer Discord ID
            </label>
            <input
              type="text"
              name="traded_with"
              value={formData.traded_with}
              onChange={handleInputChange}
              className={`w-full p-2.5 bg-stone-900/50 border ${
                errors.traded_with ? "border-red-600" : "border-stone-700"
              } rounded-lg text-white focus:outline-none focus:border-blue-600 cursor-text`}
              placeholder="User ID of the buyer (optional)"
            />

            {errors.traded_with && (
              <p className="text-xs text-red-500">{errors.traded_with}</p>
            )}

            {showBuyerIdSuggestion && (
              <div className="mt-2 flex items-center gap-1 bg-stone-900 border border-stone-700 rounded-lg pl-3 pr-1.5 py-1.5 w-fit">
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      trade_with_name: buyerIdSuggestion!.trade_with_name,
                    }))
                  }
                  className="text-xs text-stone-300 hover:text-white transition-colors cursor-pointer"
                >
                  {buyerIdSuggestion!.trade_with_name}
                </button>
                <button
                  type="button"
                  onClick={() => setBuyerIdSuggestionDismissed(true)}
                  className="p-1 rounded text-stone-500 hover:text-stone-300 hover:bg-stone-800 transition-colors cursor-pointer"
                  aria-label="Dismiss suggestion"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Buyer Name
            </label>
            <input
              type="text"
              name="trade_with_name"
              value={formData.trade_with_name}
              onChange={handleInputChange}
              maxLength={50}
              className="w-full p-2.5 bg-stone-900/50 border border-stone-700 rounded-lg text-white focus:outline-none cursor-text"
              placeholder="Display name of the buyer (optional)"
            />
            {filteredBuyerNameSuggestions.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {filteredBuyerNameSuggestions.map((s) => (
                  <div
                    key={s.traded_with}
                    className="flex items-center gap-1 bg-stone-900 border border-stone-700 rounded-lg pl-3 pr-1.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setFormData((prev) => ({
                          ...prev,
                          traded_with: s.traded_with,
                          trade_with_name: s.trade_with_name,
                        }))
                      }
                      className="text-xs text-stone-300 hover:text-white transition-colors cursor-pointer"
                    >
                      {s.trade_with_name} ({s.traded_with})
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDismissedBuyerNameIds((prev) => [
                          ...prev,
                          s.traded_with,
                        ])
                      }
                      className="p-1 rounded text-stone-500 hover:text-stone-300 hover:bg-stone-800 transition-colors cursor-pointer"
                      aria-label="Dismiss suggestion"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Trade Link
            </label>
            <input
              type="text"
              name="trade_link"
              value={formData.trade_link}
              onChange={handleInputChange}
              className={`w-full p-2.5 bg-stone-900/50 border ${
                errors.trade_link ? "border-red-600" : "border-stone-700"
              } rounded-lg text-white focus:outline-none focus:border-blue-600 cursor-text`}
              placeholder="Trade link (optional)"
            />

            {errors.trade_link && (
              <p className="text-xs text-red-500">{errors.trade_link}</p>
            )}

            {formData.trade_link.trim() && (
              <div className="mt-2 p-3 bg-stone-900/30 rounded-lg space-y-1">
                <p className="text-xs text-stone-400 mb-2">
                  Trade link requirements:
                </p>
                <div className="grid grid-cols-1 gap-1">
                  <ChecklistItem
                    checked={tradeLinkChecks.validFormat}
                    label="Valid URL format"
                    error={
                      formData.trade_link.trim().length > 0 &&
                      !tradeLinkChecks.validFormat
                    }
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-sm font-medium text-stone-300 mb-2">
                Traded
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({ ...prev, traded: true }))
                  }
                  className={`flex-1 py-2 rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    formData.traded
                      ? "bg-green-900/30 border border-green-800 text-green-400"
                      : "bg-stone-900/50 border border-stone-700 text-stone-400 hover:border-stone-600"
                  }`}
                >
                  <Check className="h-4 w-4" />
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({ ...prev, traded: false }))
                  }
                  className={`flex-1 py-2 rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    !formData.traded
                      ? "bg-red-900/30 border border-red-800 text-red-400"
                      : "bg-stone-900/50 border border-stone-700 text-stone-400 hover:border-stone-600"
                  }`}
                >
                  <X className="h-4 w-4" />
                  No
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-medium text-stone-300 mb-2">
                Paid
              </label>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({ ...prev, paid: true }))
                  }
                  className={`flex-1 py-2 rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    formData.paid
                      ? "bg-green-900/30 border border-green-800 text-green-400"
                      : "bg-stone-900/50 border border-stone-700 text-stone-400 hover:border-stone-600"
                  }`}
                >
                  <Check className="h-4 w-4" />
                  Yes
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({ ...prev, paid: false }))
                  }
                  className={`flex-1 py-2 rounded-lg flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    !formData.paid
                      ? "bg-red-900/30 border border-red-800 text-red-400"
                      : "bg-stone-900/50 border border-stone-700 text-stone-400 hover:border-stone-600"
                  }`}
                >
                  <X className="h-4 w-4" />
                  No
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-medium text-stone-300 mb-2">
              Note (Optional)
            </label>
            <textarea
              name="note"
              value={formData.note}
              onChange={handleInputChange}
              rows={3}
              className="w-full p-2.5 bg-stone-900/50 border border-stone-700 rounded-lg text-white focus:outline-none resize-none"
              placeholder="Additional notes about this trade"
            />
          </div>

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className={`flex-1 p-3 ${STONE_Button} text-stone-300 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed`}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || Object.keys(errors).length > 0}
              className={`flex-1 p-3 ${
                loading || Object.keys(errors).length > 0
                  ? "bg-blue-900/50 cursor-not-allowed"
                  : ` ${BLUE_Button} cursor-pointer`
              } text-white rounded-lg font-medium flex items-center justify-center gap-2`}
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {isEditing ? "Updating..." : "Processing..."}
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" />
                  {isEditing ? "Update" : "Submit"}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
