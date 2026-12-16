export const maxOrderAmount = 2_147_483_647;

export function parseOrderAmount(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !/^\d+$/.test(value.trim()))) return null;
  const amount = Number(value);
  return Number.isInteger(amount) && amount >= 0 && amount <= maxOrderAmount ? amount : null;
}

type Related<T> = T | T[] | null | undefined;
type Campaign = { status: string };
type Claim = { status: string; live_sale_campaigns: Related<Campaign> };
export type OrderAmountState = {
  order_source?: string;
  status: string;
  reconciliation_status: string;
  live_sale_claims?: Related<Claim>;
};

const related = <T>(value: Related<T>): T[] => Array.isArray(value) ? value : value ? [value] : [];

export function confirmedOrderAmountLock(order: OrderAmountState): string | null {
  if (order.order_source !== "live_sale") return "此功能適用於已結單的連線訂單。";
  const campaign = related(order.live_sale_claims)
    .filter((claim) => claim.status === "已轉訂單")
    .flatMap((claim) => related(claim.live_sale_campaigns));
  if (!campaign.length) return "找不到這筆訂單所屬的連線檔期。";
  if (campaign.some((item) => item.status === "已封存")) return "已封存檔期不能修改金額。";
  if (order.status === "已取消") return "已取消訂單不能修改金額。";
  if (order.reconciliation_status !== "未付款") return "這筆訂單已付款，不能直接修改金額。";
  return null;
}

export const orderAmountAdjustment = (total: number, subtotal: number, deliveryFee: number) => total - subtotal - deliveryFee;

export function totalWithAdjustment(subtotal: number, deliveryFee: number, adjustment: number) {
  return parseOrderAmount(subtotal + deliveryFee + adjustment);
}

export function profitAfterAmountChange(netProfit: number, currentTotal: number, newTotal: number): number | null {
  const result = netProfit + newTotal - currentTotal;
  return Number.isInteger(result) && result >= -2_147_483_648 && result <= maxOrderAmount ? result : null;
}

export function formatOrderAmountAdjustment(adjustment: number): string {
  return `${adjustment < 0 ? "−" : "+"}NT$ ${Math.abs(adjustment).toLocaleString("zh-TW")}`;
}
