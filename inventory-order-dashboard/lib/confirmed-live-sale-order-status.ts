export const confirmedOrderFilters = ["全部", "未出貨", "已出貨"] as const;

export type ConfirmedOrderFilter = typeof confirmedOrderFilters[number] | "未通知" | "已通知";

export function isConfirmedOrderFilter(value: string): value is ConfirmedOrderFilter {
  // Keep accepting notification filters from older clients.
  return value === "未通知" || value === "已通知" || confirmedOrderFilters.some((filter) => filter === value);
}

export function isUnshippedOrder(status: string): boolean {
  return status === "預購中" || status === "未出貨";
}

export function matchesConfirmedOrderFilter(
  filter: ConfirmedOrderFilter,
  orderStatus: string,
  displayStatus: string,
): boolean {
  if (filter === "全部") return true;
  if (filter === "未出貨") return isUnshippedOrder(orderStatus);
  return displayStatus === filter;
}
