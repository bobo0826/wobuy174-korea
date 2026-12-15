export const financeCurrencies = ["TWD", "KRW", "JPY"] as const;
export type FinanceCurrency = (typeof financeCurrencies)[number];
export type MonthlyCashflowTotals = Record<"income" | "expense", Record<FinanceCurrency, number>>;

type MonthRange = { start: string; end: string };
export type MonthlyCashflowEntry = {
  amount: number;
  currency: string | null;
  direction: string;
  entry_type: string;
  occurred_on: string;
};

export function financeMonthRange(now = new Date()): MonthRange {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit" }).formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  return {
    start: `${year}-${String(month).padStart(2, "0")}-01`,
    end: new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10),
  };
}

export function summarizeMonthlyCashflow(entries: readonly MonthlyCashflowEntry[], { start, end }: MonthRange): MonthlyCashflowTotals {
  const totals: MonthlyCashflowTotals = { income: { TWD: 0, KRW: 0, JPY: 0 }, expense: { TWD: 0, KRW: 0, JPY: 0 } };
  for (const entry of entries) {
    if (entry.entry_type === "opening_cash" || entry.occurred_on < start || entry.occurred_on >= end) continue;
    if (entry.direction !== "income" && entry.direction !== "expense") continue;
    const currency = entry.currency || "TWD";
    if (currency !== "TWD" && currency !== "KRW" && currency !== "JPY") continue;
    totals[entry.direction][currency] += entry.amount;
  }
  return totals;
}
