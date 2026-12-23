import assert from "node:assert/strict";
import { test } from "node:test";
import { layoutConfirmationSlipImage, wrapConfirmationImageText } from "../lib/confirmation-slip-image.ts";

const measure = (text) => Array.from(text).length * 12;

test("wraps long Chinese product names and preserves the whole text", () => {
  const name = "限定商品款式非常長但應該完整出現在訂單圖片";
  const lines = wrapConfirmationImageText(name, 60, measure);
  assert.ok(lines.length > 1);
  assert.equal(lines.join(""), name);
  assert.ok(lines.every((line) => measure(line) <= 60));
});

test("includes all rows and the customer totals on a single image without internal fields", () => {
  const base = {
    number: "LS-DEMO-019",
    date: "2026/12/23",
    customer: "測試訂購者",
    subtotal: 420,
    shipping: { method: "賣貨便", fee: 38, total: 458 },
    shippingRule: "門市自取免運；賣貨便運費 NT$ 38。",
  };
  const items = Array.from({ length: 40 }, (_, i) => ({
    name: "示範商品" + (i + 1), specification: "藍色", quantity: 2, unitPrice: 100, cost: 80, netProfit: 20,
  }));
  const image = layoutConfirmationSlipImage({ ...base, items }, measure);
  const shortImage = layoutConfirmationSlipImage({ ...base, items: items.slice(0, 1) }, measure);
  assert.ok(image.height > shortImage.height + 39 * 50);
  const runs = image.text.map(({ text }) => text);
  for (const value of ["LS-DEMO-019", "測試訂購者", "示範商品40", "規格：藍色", "含運合計", "NT$ 458"]) {
    assert.ok(runs.includes(value), value);
  }
  assert.ok(image.text.every(({ y }) => y >= 0 && y < image.height));
  assert.ok(!runs.some((value) => /成本|淨利|截圖訂單|關閉預覽/.test(value)));
});

test("does not invent a shipping amount when the preferred delivery is unknown", () => {
  const image = layoutConfirmationSlipImage({
    number: "LS-DEMO", customer: "—", date: "—", items: [], subtotal: 0, shipping: null, shippingRule: "",
  }, measure);
  assert.ok(image.text.some(({ text }) => text === "待確認配送方式"));
  assert.ok(!image.text.some(({ text }) => text === "含運合計"));
});
