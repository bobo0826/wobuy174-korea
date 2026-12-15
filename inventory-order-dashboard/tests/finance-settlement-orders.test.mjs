import assert from "node:assert/strict";
import { test } from "node:test";
import { isArchivedSettlementOrder, searchSettlementOrders, settlementOrderOption } from "../lib/finance-settlement-orders.ts";

const order = {
  id: "order-id",
  order_number: "20261215001",
  order_date: "2026-12-15",
  total: 1288,
  order_source: "general",
  status: "已出貨",
  reconciliation_status: "未付款",
  customer_id: "customer-id",
  customers: { name: "一般測試客戶", line_name: "Demo Anna" },
  live_sale_claims: null,
};

test("both general and converted live-sale orders are eligible for settlement", () => {
  assert.equal(settlementOrderOption(order)?.order_source, "general");
  assert.equal(settlementOrderOption(order)?.total, 1288);
  const liveSale = settlementOrderOption({
    ...order,
    order_source: "live_sale",
    total: 2750,
    customers: [{ name: "連線測試客戶", line_name: "Demo Betty" }],
    live_sale_claims: { claim_number: "LS-01", live_sale_campaigns: { status: "已結單" } },
  });
  assert.equal(liveSale?.order_source, "live_sale");
  assert.equal(liveSale?.customer_name, "連線測試客戶");
  assert.equal(liveSale?.customer_line_name, "Demo Betty");
  assert.equal(liveSale?.claim_number, "LS-01");
  assert.equal(liveSale?.total, 2750);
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

test("search supports order number, customer, LINE name, and live sale claim number", () => {
  const general = settlementOrderOption(order);
  const live = settlementOrderOption({
    ...order, id: "live-order", order_number: "20261215002", order_source: "live_sale",
    customers: { name: "連線測試客戶", line_name: "Demo Betty" },
    live_sale_claims: { claim_number: "LS-KR-001", live_sale_campaigns: { status: "已結單" } },
  });
  const orders = [general, live];
  assert.deepEqual(searchSettlementOrders(orders, "  "), orders);
  assert.deepEqual(searchSettlementOrders(orders, "２０２６１２１５００１"), [general]);
  assert.deepEqual(searchSettlementOrders(orders, "連線測試"), [live]);
  assert.deepEqual(searchSettlementOrders(orders, "dEmO anna"), [general]);
  assert.deepEqual(searchSettlementOrders(orders, "ｌｓ－ｋｒ betty"), [live]);
  assert.deepEqual(searchSettlementOrders(orders, "找不到"), []);
});
