import assert from "node:assert/strict";
import test from "node:test";
import { countsTowardLiveSaleDemand, summarizePendingLiveSaleStock } from "../lib/live-sale-availability.ts";

const buyer = (id, quantity, day) => ({
  claimId: id,
  claimNumber: `LS-${day}`,
  customerName: id,
  quantity,
  createdAt: `2026-12-${day}T00:00:00Z`,
});

test("pending demand excludes shipped orders and canceled claims or orders", () => {
  assert.equal(countsTowardLiveSaleDemand("待結帳"), true);
  assert.equal(countsTowardLiveSaleDemand("已轉訂單", "未出貨"), true);
  assert.equal(countsTowardLiveSaleDemand("已轉訂單", "預購中"), true);
  assert.equal(countsTowardLiveSaleDemand("已轉訂單", "已出貨"), false);
  assert.equal(countsTowardLiveSaleDemand("已轉訂單", "已取消"), false);
  assert.equal(countsTowardLiveSaleDemand("已取消"), false);
});

test("two historical purchases with one already shipped do not create a shortage at stock one", () => {
  const history = [
    { status: "已轉訂單", orderStatus: "已出貨", source: buyer("shipped", 1, "01") },
    { status: "待結帳", source: buyer("pending", 1, "02") },
  ];
  const pending = history.filter((row) => countsTowardLiveSaleDemand(row.status, row.orderStatus)).map((row) => row.source);
  assert.equal(history.reduce((total, row) => total + row.source.quantity, 0), 2);
  assert.deepEqual(summarizePendingLiveSaleStock(1, pending), {
    pendingShipmentQuantity: 1,
    shortageQuantity: 0,
    purchaseQuantity: 0,
    affectedCustomers: [],
  });
});

test("real shortages report only unfilled quantities in claim order", () => {
  const summary = summarizePendingLiveSaleStock(2, [buyer("later", 2, "03"), buyer("first", 1, "02")]);
  assert.equal(summary.pendingShipmentQuantity, 3);
  assert.equal(summary.shortageQuantity, 1);
  assert.equal(summary.purchaseQuantity, 1);
  assert.deepEqual(summary.affectedCustomers, [{ claimId: "later", claimNumber: "LS-03", customerName: "later", quantity: 1 }]);
});

test("missing stock only needs review when there is pending demand", () => {
  assert.equal(summarizePendingLiveSaleStock(null, [buyer("pending", 1, "02")]).shortageQuantity, null);
  assert.equal(summarizePendingLiveSaleStock(null, []).shortageQuantity, 0);
});
