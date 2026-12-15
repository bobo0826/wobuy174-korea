import assert from "node:assert/strict";
import { test } from "node:test";
import { isArchivedSettlementOrder, settlementOrderOption } from "../lib/finance-settlement-orders.ts";

const order = {
  id: "order-id",
  order_number: "20261215001",
  order_date: "2026-12-15",
  order_source: "general",
  status: "已出貨",
  reconciliation_status: "未付款",
  customer_id: "customer-id",
  customers: { name: "測試客戶" },
  live_sale_claims: null,
};

test("both general and converted live-sale orders are eligible for settlement", () => {
  assert.equal(settlementOrderOption(order)?.order_source, "general");
  const liveSale = settlementOrderOption({
    ...order,
    order_source: "live_sale",
    customers: [{ name: "連線測試客戶" }],
    live_sale_claims: { claim_number: "LS-01", live_sale_campaigns: { status: "已結單" } },
  });
  assert.equal(liveSale?.order_source, "live_sale");
  assert.equal(liveSale?.customer_name, "連線測試客戶");
  assert.equal(liveSale?.claim_number, "LS-01");
});

test("paid, canceled, unlinked, and archived orders cannot appear in the settlement selector", () => {
  for (const changes of [
    { reconciliation_status: "已付款" },
    { status: "已取消" },
    { customer_id: null },
    { order_source: "live_sale", live_sale_claims: [{ live_sale_campaigns: [{ status: "已封存" }] }] },
  ]) {
    assert.equal(settlementOrderOption({ ...order, ...changes }), null);
  }
  assert.equal(isArchivedSettlementOrder(null), false);
});
