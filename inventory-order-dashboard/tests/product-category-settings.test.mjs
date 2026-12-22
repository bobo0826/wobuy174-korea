import assert from "node:assert/strict";
import { test } from "node:test";
import { defaultProductCategories, moveProductCategory, validateProductCategoryChanges } from "../lib/product-category-settings.ts";

test("Japan retains wholesale and Korea uses socks", () => {
  assert.ok(defaultProductCategories.日本.includes("批發"));
  assert.ok(!defaultProductCategories.日本.includes("襪子"));
  assert.ok(defaultProductCategories.韓國.includes("襪子"));
  assert.ok(!defaultProductCategories.韓國.includes("批發"));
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
