export const defaultProductCategories: Record<string, string[]> = {
  韓國: ["棉被", "美妝", "藥局", "潮牌", "專櫃", "食品", "文創", "大創", "正版IP", "襪子", "其他"],
  日本: ["藥妝", "3COIN", "正版IP", "專櫃", "批發", "食品", "其他"],
  大陸: ["其他"],
  台灣: ["其他"],
  其他: ["其他"],
};

export type ProductCategoryDraft = { original: string; name: string };
export type ProductCategoryUsage = {
  product_count: number;
  live_product_count: number;
  subcategory_count: number;
};
export type ProductCategoryDetail = { name: string } & ProductCategoryUsage;

export function categoryDeleteBlocker(category: ProductCategoryUsage) {
  if (category.product_count > 0 || category.live_product_count > 0) return "有商品，無法刪除";
  if (category.subcategory_count > 0) return "有子分類，無法刪除";
  return null;
}

export function moveProductCategory<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const next = index + direction;
  if (index < 0 || index >= items.length || next < 0 || next >= items.length) return items;
  const result = items.slice();
  [result[index], result[next]] = [result[next], result[index]];
  return result;
}

export function validProductCategoryName(name: string) {
  return name.length > 0 && Array.from(name).length <= 60 && name !== "全部商品種類";
}

export function validateProductCategoryChanges(expected: unknown, changes: unknown) {
  if (!Array.isArray(expected) || !Array.isArray(changes) || expected.length !== changes.length
    || expected.length < 1 || expected.length > 500 || expected.some((value) => typeof value !== "string")
    || new Set(expected).size !== expected.length) return null;

  const normalized: ProductCategoryDraft[] = [];
  for (const entry of changes) {
    if (!entry || typeof entry.original !== "string" || typeof entry.name !== "string"
      || !expected.includes(entry.original)) return null;
    const name = entry.name.trim();
    if (!validProductCategoryName(name)) return null;
    normalized.push({ original: entry.original, name });
  }
  if (new Set(normalized.map((entry) => entry.original)).size !== expected.length
    || new Set(normalized.map((entry) => entry.name)).size !== expected.length) return null;
  return { expected: expected as string[], changes: normalized };
}

export function validateProductCategoryEdits(expected: unknown, changes: unknown, removed: unknown) {
  if (!Array.isArray(expected) || !Array.isArray(changes) || !Array.isArray(removed)
    || Math.max(expected.length, changes.length, removed.length) > 500
    || expected.some((name) => typeof name !== "string") || new Set(expected).size !== expected.length) return null;

  const usedOriginals = new Set<string>();
  const names = new Set<string>();
  const cleaned: { original: string | null; name: string }[] = [];
  for (const original of removed) {
    if (typeof original !== "string" || !expected.includes(original) || usedOriginals.has(original)) return null;
    usedOriginals.add(original);
  }
  const removedNames = new Set(usedOriginals);
  for (const entry of changes) {
    if (!entry || typeof entry.name !== "string") return null;
    const original: unknown = entry.original;
    const name = entry.name.trim();
    if (!validProductCategoryName(name) || names.has(name) || removedNames.has(name)) return null;
    if (original === null) {
      if (expected.includes(name)) return null;
    } else {
      if (typeof original !== "string" || !expected.includes(original) || usedOriginals.has(original)) return null;
      if (name !== original && expected.includes(name)) return null;
      usedOriginals.add(original);
    }
    names.add(name);
    cleaned.push({ original, name });
  }
  if (usedOriginals.size !== expected.length) return null;
  return { expected: expected as string[], changes: cleaned, removed: removed as string[] };
}
