export const defaultProductCategories: Record<string, string[]> = {
  韓國: ["棉被", "美妝", "藥局", "潮牌", "專櫃", "食品", "文創", "大創", "正版IP", "襪子", "其他"],
  日本: ["藥妝", "3COIN", "正版IP", "專櫃", "批發", "食品", "其他"],
  大陸: ["其他"],
  台灣: ["其他"],
  其他: ["其他"],
};

export type ProductCategoryDraft = { original: string; name: string };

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
