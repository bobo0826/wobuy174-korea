type OrderedItem = { product_id: string | null; quantity: number };
type StockClaim = {
  id: string;
  claim_number: string;
  created_at: string;
  status: string;
  items: ReadonlyArray<OrderedItem & { id?: string }>;
  converted_order?: { status: string; order_items?: OrderedItem[] } | null;
};
type Draft = {
  claimId?: string;
  items: Array<{ key: string; productId: string; quantity: number }>;
};

// 缺貨件數：零表示數量足夠，null 表示尚無可核對的商品庫存。
export type ItemShortage = number | null;

export function allocateLiveSaleStock(
  stockByProduct: ReadonlyMap<string, number>,
  claims: readonly StockClaim[],
  draft?: Draft,
) {
  const remaining = new Map(stockByProduct);
  const claimsById = new Map<string, Map<string, ItemShortage>>();
  const allocate = (productId: string | null, quantity: number): ItemShortage => {
    if (!productId || !Number.isInteger(quantity) || quantity <= 0) return null;
    const stock = remaining.get(productId);
    if (stock === undefined || !Number.isFinite(stock)) return null;
    const assigned = Math.min(quantity, Math.max(0, stock));
    remaining.set(productId, stock - assigned);
    return quantity - assigned;
  };
  const allocateDraft = (items: Draft["items"]) =>
    new Map(items.map((item) => [item.key, allocate(item.productId, item.quantity)]));
  let draftItems = new Map<string, ItemShortage>();

  const ordered = [...claims].sort((left, right) =>
    Date.parse(left.created_at) - Date.parse(right.created_at) ||
    left.claim_number.localeCompare(right.claim_number, "zh-TW", { numeric: true }) ||
    left.id.localeCompare(right.id),
  );

  for (const claim of ordered) {
    const converted = claim.converted_order;
    if (claim.status === "已取消" ||
      (claim.status === "已轉訂單" && (converted?.status === "已出貨" || converted?.status === "已取消"))) continue;

    if (draft?.claimId === claim.id) {
      draftItems = allocateDraft(draft.items);
      continue;
    }

    if (claim.status === "已轉訂單") {
      // 轉單後仍未出貨，要把一般訂單目前的需求留在同一個分配順序。
      for (const item of converted?.order_items ?? claim.items) allocate(item.product_id, item.quantity);
      continue;
    }

    const items = new Map<string, ItemShortage>();
    for (const item of claim.items) {
      const shortage = allocate(item.product_id, item.quantity);
      if (item.id) items.set(item.id, shortage);
    }
    claimsById.set(claim.id, items);
  }

  if (draft && !draft.claimId) draftItems = allocateDraft(draft.items);
  return { claimsById, draftItems };
}
