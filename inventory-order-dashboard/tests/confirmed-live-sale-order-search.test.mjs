import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmedOrderSearch } from "../lib/confirmed-live-sale-order-search.ts";

const row = {
  claim_number: "LS-KR202612-048",
  customer_name: "測試客戶",
  line_name: "Demo Betty",
  campaign: { name: "韓國連線", campaign_code: "KR202612" },
  claim_total: 1200,
  order: {
    order_number: "20261221048",
    total: 1238,
    order_items: [{ product_name: "測試秒睡枕" }],
  },
};

test("matches the current order total exactly in common formats", () => {
  for (const query of ["1238", "1,238", "NT$ 1,238", "１２３８元", " TWD 1238 "]) {
    assert.equal(confirmedOrderSearch(query)(row), true, query);
  }
  for (const query of ["1200", "238", "NT$ 123", "1,23,8", "NT$ 20261221048"]) {
    assert.equal(confirmedOrderSearch(query)(row), false, query);
  }
  assert.equal(confirmedOrderSearch("0元")({ ...row, order: { ...row.order, total: 0 } }), true);
});

test("keeps order number, campaign, customer and product text search", () => {
  for (const query of [" ", "21048", "ls-kr202612-048", "韓國連線", "demo betty", "測試客戶", "秒睡枕"]) {
    assert.equal(confirmedOrderSearch(query)(row), true, query);
  }
  assert.equal(confirmedOrderSearch("找不到")(row), false);
});
