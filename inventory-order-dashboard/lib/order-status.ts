export const orderStatuses = ["預購中", "已備貨", "未出貨", "已出貨", "已取消"] as const;
export const editableOrderStatuses = ["預購中", "已備貨", "未出貨", "已取消"] as const;
export const orderPaymentStatuses = ["未付款", "已付款"] as const;
export const bulkOrderTargets = [...orderStatuses, ...orderPaymentStatuses] as const;

export type OrderStatus = typeof orderStatuses[number];
export type OrderPaymentStatus = typeof orderPaymentStatuses[number];
export type BulkOrderTarget = typeof bulkOrderTargets[number];

export const isOrderStatus = (status: string): status is OrderStatus => orderStatuses.some((value) => value === status);
export const isOrderPaymentStatus = (status: string): status is OrderPaymentStatus => orderPaymentStatuses.some((value) => value === status);
export const isOpenOrder = (status: string) => status === "預購中" || status === "已備貨" || status === "未出貨";

export function canBulkAdjustOrder(order: { status: string; reconciliation_status: string }, target: BulkOrderTarget): boolean {
  if (order.status === "已取消") return false;
  if (isOrderPaymentStatus(target)) return order.reconciliation_status !== target;
  return isOpenOrder(order.status) && order.status !== target;
}
