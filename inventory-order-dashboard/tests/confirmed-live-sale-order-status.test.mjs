import assert from "node:assert/strict";
import test from "node:test";
import { confirmedOrderFilters, isConfirmedOrderFilter, matchesConfirmedOrderFilter } from "../lib/confirmed-live-sale-order-status.ts";
import { canBulkAdjustOrder, isOpenOrder, orderStatuses } from "../lib/order-status.ts";

test("confirmed and general orders present the requested status choices", () => {
  assert.deepEqual(confirmedOrderFilters, ["全部", "已備貨", "未出貨", "已出貨", "未付款"]);
  assert.deepEqual(orderStatuses, ["預購中", "已備貨", "未出貨", "已出貨", "已取消"]);
});

test("unshipped filter includes preorders and unshipped orders regardless of notification", () => {
  assert.equal(isConfirmedOrderFilter("未出貨"), true);
  for (const orderStatus of ["預購中", "未出貨"]) {
    for (const notification of ["未通知", "已通知"]) {
      assert.equal(matchesConfirmedOrderFilter("未出貨", orderStatus, notification, "未付款"), true);
    }
  }
  assert.equal(matchesConfirmedOrderFilter("未出貨", "已出貨", "已出貨", "未付款"), false);
  assert.equal(matchesConfirmedOrderFilter("未出貨", "已取消", "未通知", "未付款"), false);
  assert.equal(matchesConfirmedOrderFilter("未出貨", "已備貨", "已通知", "未付款"), false);
  assert.equal(matchesConfirmedOrderFilter("已備貨", "已備貨", "未通知", "已付款"), true);
});

test("payment is independent of shipment; canceled orders are not collectible", () => {
  assert.equal(matchesConfirmedOrderFilter("未付款", "已出貨", "已出貨", "未付款"), true);
  assert.equal(matchesConfirmedOrderFilter("未付款", "已備貨", "已通知", "已付款"), false);
  assert.equal(matchesConfirmedOrderFilter("未付款", "已取消", "未通知", "未付款"), false);
});

test("bulk options can ship prepared orders but cannot reopen shipped or canceled orders", () => {
  assert.equal(isOpenOrder("已備貨"), true);
  assert.equal(canBulkAdjustOrder({ status: "已備貨", reconciliation_status: "未付款" }, "已出貨"), true);
  assert.equal(canBulkAdjustOrder({ status: "未出貨", reconciliation_status: "已付款" }, "已備貨"), true);
  assert.equal(canBulkAdjustOrder({ status: "已出貨", reconciliation_status: "未付款" }, "已備貨"), false);
  assert.equal(canBulkAdjustOrder({ status: "已出貨", reconciliation_status: "未付款" }, "已付款"), true);
  assert.equal(canBulkAdjustOrder({ status: "已取消", reconciliation_status: "未付款" }, "已備貨"), false);
  assert.equal(canBulkAdjustOrder({ status: "已備貨", reconciliation_status: "未付款" }, "已備貨"), false);
});

test("existing notification and shipment filters retain their behavior", () => {
  assert.equal(matchesConfirmedOrderFilter("全部", "已取消", "未通知", "未付款"), true);
  assert.equal(matchesConfirmedOrderFilter("已通知", "未出貨", "已通知", "未付款"), true);
  assert.equal(matchesConfirmedOrderFilter("未通知", "未出貨", "已通知", "未付款"), false);
  assert.equal(matchesConfirmedOrderFilter("已出貨", "已出貨", "已出貨", "未付款"), true);
  assert.equal(isConfirmedOrderFilter("其他"), false);
});
