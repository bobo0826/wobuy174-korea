export const confirmedOrderFilters = ["全部", "已備貨", "未出貨", "已出貨", "未付款"] as const;

export type ConfirmedOrderFilter = typeof confirmedOrderFilters[number] | "未通知" | "已通知";

export function isConfirmedOrderFilter(value: string): value is ConfirmedOrderFilter {
  // Keep accepting notification filters from older clients.
  return value === "未通知" || value === "已通知" || confirmedOrderFilters.some((filter) => filter === value);
}

export function matchesConfirmedOrderFilter(
  filter: ConfirmedOrderFilter,
  orderStatus: string,
  displayStatus: string,
  paymentStatus: string,
): boolean {
  if (filter === "全部") return true;
  if (filter === "未出貨") return orderStatus === "預購中" || orderStatus === "未出貨";
  if (filter === "未付款") return orderStatus !== "已取消" && paymentStatus === "未付款";
  if (filter === "未通知" || filter === "已通知") return displayStatus === filter;
  return orderStatus === filter;
}
