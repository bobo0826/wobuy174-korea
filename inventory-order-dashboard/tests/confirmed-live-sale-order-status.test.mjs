import assert from "node:assert/strict";
import test from "node:test";
import { confirmedOrderFilters, isConfirmedOrderFilter, matchesConfirmedOrderFilter } from "../lib/confirmed-live-sale-order-status.ts";

test("the page only offers all, unshipped, and shipped filters", () => {
  assert.deepEqual(confirmedOrderFilters, ["全部", "未出貨", "已出貨"]);
});

test("unshipped filter includes preorders and unshipped orders regardless of notification", () => {
  assert.equal(isConfirmedOrderFilter("未出貨"), true);
  for (const orderStatus of ["預購中", "未出貨"]) {
    for (const notification of ["未通知", "已通知"]) {
      assert.equal(matchesConfirmedOrderFilter("未出貨", orderStatus, notification), true);
    }
  }
  assert.equal(matchesConfirmedOrderFilter("未出貨", "已出貨", "已出貨"), false);
  assert.equal(matchesConfirmedOrderFilter("未出貨", "已取消", "未通知"), false);
});

test("existing notification and shipment filters retain their behavior", () => {
  assert.equal(matchesConfirmedOrderFilter("全部", "已取消", "未通知"), true);
  assert.equal(matchesConfirmedOrderFilter("已通知", "未出貨", "已通知"), true);
  assert.equal(matchesConfirmedOrderFilter("未通知", "未出貨", "已通知"), false);
  assert.equal(matchesConfirmedOrderFilter("已出貨", "已出貨", "已出貨"), true);
  assert.equal(isConfirmedOrderFilter("其他"), false);
});
