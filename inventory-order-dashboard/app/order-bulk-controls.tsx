"use client";

import { useState } from "react";
import { bulkOrderTargets, canBulkAdjustOrder, isOrderPaymentStatus, orderPaymentStatuses, orderStatuses, type BulkOrderTarget } from "@/lib/order-status";

type BulkOrderRow = { id: string; order_number: string; status: string; reconciliation_status: string };

export function planBulkOrderChange(selectedOrders: BulkOrderRow[], target: BulkOrderTarget) {
  const eligible = selectedOrders.filter((order) => canBulkAdjustOrder(order, target));
  const skipped = selectedOrders.length - eligible.length;
  const effect = target === "已出貨" ? "出貨時會扣除庫存；庫存不足的訂單會保留原狀。" : "不會調整庫存。";
  const prompt = `確認將 ${eligible.length} 筆訂單設為「${target}」？${effect}${skipped ? `\n已有相同狀態或不能調整的 ${skipped} 筆將略過。` : ""}`;
  return { eligible, skipped, prompt };
}

export async function saveBulkOrderChange(eligible: BulkOrderRow[], target: BulkOrderTarget, skipped: number) {
  const failures: string[] = [];
  const failedIds: string[] = [];
  const body = JSON.stringify(isOrderPaymentStatus(target)
    ? { action: "setPaymentStatus", paymentStatus: target }
    : { action: "setStatus", status: target });
  for (const order of eligible) {
    try {
      const result = await fetch(`/api/orders/${encodeURIComponent(order.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body,
      });
      if (!result.ok) {
        const data = await result.json().catch(() => null);
        throw new Error(data?.message || "更新失敗。");
      }
    } catch (reason) {
      failures.push(`${order.order_number}：${reason instanceof Error ? reason.message : "更新失敗。"}`);
      failedIds.push(order.id);
    }
  }
  const succeeded = eligible.length - failures.length;
  const summary = `已將 ${succeeded} 筆訂單設為「${target}」。${skipped ? `已略過 ${skipped} 筆。` : ""}`;
  return {
    succeeded,
    failedIds,
    notice: succeeded ? summary : "",
    error: failures.length ? `${failures.length} 筆未更新：${failures.join("；")}` : "",
  };
}

export function OrderBulkControls({ orders, disabled, onApply }: { orders: BulkOrderRow[]; disabled: boolean; onApply: (target: BulkOrderTarget) => void }) {
  const [target, setTarget] = useState<BulkOrderTarget>("已備貨");
  const canApply = orders.some((order) => canBulkAdjustOrder(order, target));
  return <div className="flex flex-wrap items-center gap-2">
    <select aria-label="批量調整目標狀態" value={target} onChange={(event) => {
      const value = bulkOrderTargets.find((item) => item === event.target.value);
      if (value) setTarget(value);
    }} disabled={disabled} className="h-10 rounded-xl border border-[#DED9D1] bg-white px-3 text-sm font-semibold text-[#5E7665] disabled:opacity-45">
      <optgroup label="訂單狀態">{orderStatuses.map((status) => <option key={status}>{status}</option>)}</optgroup>
      <optgroup label="付款狀態">{orderPaymentStatuses.map((status) => <option key={status}>{status}</option>)}</optgroup>
    </select>
    <button type="button" disabled={disabled || !canApply} onClick={() => onApply(target)} className="inline-flex h-10 items-center justify-center rounded-xl border border-[#DED9D1] bg-white px-3 text-sm font-semibold text-[#5E7665] disabled:cursor-not-allowed disabled:opacity-45">批量調整</button>
  </div>;
}
