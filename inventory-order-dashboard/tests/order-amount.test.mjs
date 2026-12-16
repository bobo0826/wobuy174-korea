import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmedOrderAmountLock, maxOrderAmount, orderAmountAdjustment, parseOrderAmount, profitAfterAmountChange, totalWithAdjustment } from "../lib/order-amount.ts";

const converted = {
  order_source: "live_sale",
  status: "已出貨",
  reconciliation_status: "未付款",
  live_sale_claims: [{ status: "已轉訂單", live_sale_campaigns: { status: "已結單" } }],
};

test("unpaid confirmed orders allow an amount-only edit even after shipping", () => {
  assert.equal(confirmedOrderAmountLock(converted), null);
  assert.equal(confirmedOrderAmountLock({ ...converted, status: "已備貨" }), null);
  assert.ok(confirmedOrderAmountLock({ ...converted, order_source: "general" }));
  assert.ok(confirmedOrderAmountLock({ ...converted, reconciliation_status: "已付款" }));
  assert.ok(confirmedOrderAmountLock({ ...converted, status: "已取消" }));
  assert.ok(confirmedOrderAmountLock({ ...converted, live_sale_claims: null }));
  assert.ok(confirmedOrderAmountLock({ ...converted, live_sale_claims: { status: "已轉訂單", live_sale_campaigns: [{ status: "已封存" }] } }));
});

test("amount validation accepts zero and rejects blank, fractional, negative or oversized values", () => {
  for (const invalid of [null, undefined, "", " ", false, -1, 1.5, "1.5", "1e2", maxOrderAmount + 1]) {
    assert.equal(parseOrderAmount(invalid), null);
  }
  assert.equal(parseOrderAmount(0), 0);
  assert.equal(parseOrderAmount(" 520 "), 520);
});

test("a price change preserves its adjustment on later edits and retains recorded costs", () => {
  assert.equal(orderAmountAdjustment(500, 520, 38), -58);
  assert.equal(totalWithAdjustment(720, 38, -58), 700);
  assert.equal(totalWithAdjustment(20, 0, -58), null);
  assert.equal(profitAfterAmountChange(158, 558, 500), 100);
  assert.equal(profitAfterAmountChange(158, 558, 0), -400);
});
