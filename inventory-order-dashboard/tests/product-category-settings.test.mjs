import assert from "node:assert/strict";
import { test } from "node:test";
import { categoryDeleteBlocker, defaultProductCategories, moveProductCategory, validateProductCategoryChanges, validateProductCategoryEdits } from "../lib/product-category-settings.ts";

test("Japan retains wholesale and Korea uses socks", () => {
  assert.ok(defaultProductCategories.日本.includes("批發"));
  assert.ok(!defaultProductCategories.日本.includes("襪子"));
  assert.ok(defaultProductCategories.韓國.includes("襪子"));
  assert.ok(!defaultProductCategories.韓國.includes("批發"));
});

test("explicitly tracks new, renamed and removed categories without allowing silent omissions", () => {
  const expected = ["棉被", "清倉", "襪子"];
  const changes = [
    { original: null, name: " 文具 " },
    { original: "襪子", name: "襪類" },
    { original: "棉被", name: "棉被" },
  ];
  assert.deepEqual(validateProductCategoryEdits(expected, changes, ["清倉"]), {
    expected,
    changes: [{ original: null, name: "文具" }, ...changes.slice(1)],
    removed: ["清倉"],
  });
  assert.equal(validateProductCategoryEdits(expected, changes, []), null);
  assert.equal(validateProductCategoryEdits(expected, changes, ["棉被", "清倉"]), null);
  assert.equal(validateProductCategoryEdits(expected, [{ original: null, name: "清倉" }, ...changes.slice(1)], ["清倉"]), null);
  assert.deepEqual(validateProductCategoryEdits(["其他"], [], ["其他"]), { expected: ["其他"], changes: [], removed: ["其他"] });
});

test("locks delete for regular products, campaign products or child categories", () => {
  const empty = { product_count: 0, live_product_count: 0, subcategory_count: 0 };
  assert.equal(categoryDeleteBlocker(empty), null);
  assert.equal(categoryDeleteBlocker({ ...empty, product_count: 1 }), "有商品，無法刪除");
  assert.equal(categoryDeleteBlocker({ ...empty, live_product_count: 2 }), "有商品，無法刪除");
  assert.equal(categoryDeleteBlocker({ ...empty, subcategory_count: 1 }), "有子分類，無法刪除");
});

test("category movement swaps one pair without mutating the saved list", () => {
  const names = ["第一個", "第二個", "第三個"];
  assert.deepEqual(moveProductCategory(names, 1, -1), ["第二個", "第一個", "第三個"]);
  assert.deepEqual(moveProductCategory(names, 1, 1), ["第一個", "第三個", "第二個"]);
  assert.equal(moveProductCategory(names, 0, -1), names);
  assert.equal(moveProductCategory(names, 2, 1), names);
  assert.deepEqual(names, ["第一個", "第二個", "第三個"]);
});

test("validates ordered renames and rejects blank names, duplicates, and missing categories", () => {
  const expected = ["美妝", "襪子"];
  const changes = [{ original: "襪子", name: " 襪類 " }, { original: "美妝", name: "美妝" }];
  assert.deepEqual(validateProductCategoryChanges(expected, changes), {
    expected,
    changes: [{ original: "襪子", name: "襪類" }, { original: "美妝", name: "美妝" }],
  });
  assert.equal(validateProductCategoryChanges(expected, changes.slice(0, 1)), null);
  assert.equal(validateProductCategoryChanges(expected, [changes[0], changes[0]]), null);
  for (const name of ["", "美妝", "全部商品種類", "字".repeat(61)]) {
    assert.equal(validateProductCategoryChanges(expected, [{ ...changes[0], name }, changes[1]]), null);
  }
});
