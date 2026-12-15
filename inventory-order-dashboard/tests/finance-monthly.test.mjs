import assert from "node:assert/strict";
import { test } from "node:test";
import { financeMonthRange, summarizeMonthlyCashflow } from "../lib/finance-monthly.ts";

test("the month changes at midnight in Taipei, including at year end", () => {
  assert.deepEqual(financeMonthRange(new Date("2026-12-31T15:59:59Z")), { start: "2026-12-01", end: "2027-01-01" });
  assert.deepEqual(financeMonthRange(new Date("2026-12-31T16:00:00Z")), { start: "2027-01-01", end: "2027-02-01" });
});

test("monthly totals keep currencies and directions separate and exclude opening cash and other months", () => {
  const entry = (occurred_on, direction, currency, amount, entry_type = "customer_payment") => ({ occurred_on, direction, currency, amount, entry_type });
  const month = { start: "2026-12-01", end: "2027-01-01" };
  const totals = summarizeMonthlyCashflow([
    entry("2026-11-30", "income", "TWD", 10000),
    entry("2026-12-01", "income", "TWD", 1250),
    entry("2026-12-02", "income", null, 500),
    entry("2026-12-15", "expense", "KRW", 32000, "supplier_payment"),
    entry("2026-12-31", "expense", "JPY", 2000, "supplier_payment"),
    entry("2026-12-31", "income", "JPY", 4000),
    entry("2026-12-31", "income", "KRW", 50000, "opening_cash"),
    entry("2027-01-01", "expense", "TWD", 20000, "supplier_payment"),
  ], month);
  assert.deepEqual(totals, { income: { TWD: 1750, KRW: 0, JPY: 4000 }, expense: { TWD: 0, KRW: 32000, JPY: 2000 } });
});
