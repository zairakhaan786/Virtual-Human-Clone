import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../api/client";

export type CurrencyCode = "INR" | "USD" | "EUR" | "GBP" | "CAD";

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
  CAD: "C$",
};

const FALLBACK_RATES: Record<CurrencyCode, number> = {
  INR: 1.0,
  USD: 0.012,
  EUR: 0.011,
  GBP: 0.0095,
  CAD: 0.0165,
};

interface CurrencyContextValue {
  currency: CurrencyCode;
  symbol: string;
  rates: Record<CurrencyCode, number>;
  source: string;
  setCurrency: (code: CurrencyCode) => void;
  convertFromInr: (amountInr: number) => number;
  formatPrice: (amountInr: number) => string;
  formatDualPrice: (amountInr: number) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);
const STORAGE_KEY = "vhc_currency";

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [currency, setCurrencyState] = useState<CurrencyCode>(() => {
    const saved = localStorage.getItem(STORAGE_KEY) as CurrencyCode | null;
    return saved && saved in CURRENCY_SYMBOLS ? saved : "INR";
  });
  const [rates, setRates] = useState<Record<CurrencyCode, number>>(FALLBACK_RATES);
  const [source, setSource] = useState<string>("fallback");

  useEffect(() => {
    api
      .get<{ rates?: Partial<Record<CurrencyCode, number>>; source?: string }>("/fashion/currency/rates")
      .then((res) => {
        if (res.data?.rates) {
          setRates({ ...FALLBACK_RATES, ...res.data.rates });
          setSource(res.data.source ?? "live");
        }
      })
      .catch(() => {});
  }, []);

  const setCurrency = (code: CurrencyCode) => {
    setCurrencyState(code);
    localStorage.setItem(STORAGE_KEY, code);
  };

  const value = useMemo<CurrencyContextValue>(() => {
    const symbol = CURRENCY_SYMBOLS[currency];
    const rate = rates[currency] ?? 1.0;

    const convertFromInr = (amountInr: number) => {
      if (currency === "INR") return Math.round(amountInr);
      return Number((amountInr * rate).toFixed(2));
    };

    const formatPrice = (amountInr: number) => {
      const val = convertFromInr(amountInr);
      return currency === "INR"
        ? `${symbol}${val.toLocaleString("en-IN")}`
        : `${symbol}${val.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    };

    const formatDualPrice = (amountInr: number) => {
      if (currency === "INR") return formatPrice(amountInr);
      return `${formatPrice(amountInr)} (₹${Math.round(amountInr).toLocaleString("en-IN")})`;
    };

    return { currency, symbol, rates, source, setCurrency, convertFromInr, formatPrice, formatDualPrice };
  }, [currency, rates, source]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency(): CurrencyContextValue {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error("useCurrency must be used within CurrencyProvider");
  return ctx;
}
