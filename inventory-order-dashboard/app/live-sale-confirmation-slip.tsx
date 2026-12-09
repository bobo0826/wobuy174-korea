"use client";

import { useEffect, useRef } from "react";
import { getLiveSaleShipping, liveSaleShippingRule } from "@/lib/live-sale-shipping";

type ConfirmationItem = {
  key: string;
  name: string;
  specification: string;
  quantity: number;
  unitPrice: number;
};

const currency = (value: number) => `NT$ ${value.toLocaleString("zh-TW")}`;
const dateFormat = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export default function LiveSaleConfirmationSlip({ number, createdAt, customer, preferredDelivery, items, onClose }: {
  number: string;
  createdAt: string;
  customer: string;
  preferredDelivery?: string | null;
  items: ConfirmationItem[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  const date = new Date(createdAt);
  const subtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const shipping = preferredDelivery ? getLiveSaleShipping(preferredDelivery, subtotal) : null;

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="live-sale-slip-title"
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-[#F8F7F4] px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(0.75rem+env(safe-area-inset-top))] text-[#292824] sm:px-6 sm:pt-6"
    >
      <div className="mx-auto max-w-2xl">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-[#58544D]">可截圖下方已儲存的明細給客人確認。</p>
          <button
            type="button"
            autoFocus
            onClick={() => dialog.current?.close()}
            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[#CFCAC1] bg-white px-3 text-sm font-semibold text-[#454139]"
          >
            關閉預覽
          </button>
        </div>
        <section className="rounded-2xl border border-[#CFCAC1] bg-white">
          <header className="border-b border-[#E6E1DB] px-4 py-5 sm:px-6">
            <p className="text-xs font-bold tracking-[.16em] text-[#4A6954]">wobuy174＿</p>
            <h2 id="live-sale-slip-title" className="mt-1 text-2xl font-bold">訂單明細確認</h2>
            <p className="mt-2 text-sm leading-6 text-[#58544D]">請確認商品品項、規格與數量。</p>
            <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-[#F5F3EE] p-3 text-sm sm:grid-cols-3">
              <div className="min-w-0"><dt className="text-[#58544D]">喊單編號</dt><dd className="mt-0.5 break-words font-semibold">{number}</dd></div>
              <div className="min-w-0"><dt className="text-[#58544D]">喊單日期</dt><dd className="mt-0.5 font-semibold tabular-nums">{Number.isNaN(date.getTime()) ? "—" : dateFormat.format(date)}</dd></div>
              <div className="col-span-2 min-w-0 sm:col-span-1"><dt className="text-[#58544D]">訂購者</dt><dd className="mt-0.5 break-words font-semibold">{customer || "—"}</dd></div>
            </dl>
          </header>
          <ul className="divide-y divide-[#E6E1DB]" aria-label="商品明細">
            {items.map((item) => (
              <li key={item.key} className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)] sm:items-center sm:px-6">
                <div className="min-w-0">
                  <p className="font-bold leading-snug [overflow-wrap:anywhere]">{item.name}</p>
                  {item.specification && <p className="mt-1 text-sm text-[#58544D] [overflow-wrap:anywhere]">規格：{item.specification}</p>}
                </div>
                <dl className="grid grid-cols-[minmax(0,0.6fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 rounded-lg bg-[#F8F7F4] px-2 py-1.5 text-sm tabular-nums">
                  <div><dt className="text-[#58544D]">數量</dt><dd className="font-semibold [overflow-wrap:anywhere]">{item.quantity}</dd></div>
                  <div className="text-right"><dt className="text-[#58544D]">單價</dt><dd className="font-semibold [overflow-wrap:anywhere]">{currency(item.unitPrice)}</dd></div>
                  <div className="text-right"><dt className="text-[#58544D]">小計</dt><dd className="font-bold [overflow-wrap:anywhere]">{currency(item.quantity * item.unitPrice)}</dd></div>
                </dl>
              </li>
            ))}
          </ul>
          <footer className="space-y-2 rounded-b-2xl border-t border-[#CFCAC1] bg-[#F1F5F0] px-4 py-4 sm:px-6">
            <dl className="space-y-2 text-sm tabular-nums">
              <div className="flex flex-wrap justify-between gap-x-3"><dt>商品小計</dt><dd className="font-semibold">{currency(subtotal)}</dd></div>
              <div className="flex flex-wrap justify-between gap-x-3"><dt>預計配送</dt><dd className="font-semibold">{shipping?.method ?? "待確認"}</dd></div>
              <div className="flex flex-wrap justify-between gap-x-3"><dt>運費</dt><dd className="font-semibold">{shipping ? (shipping.fee ? currency(shipping.fee) : "免運") : "待確認配送方式"}</dd></div>
              {shipping && <div className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-[#D7E1D4] pt-2 font-bold"><dt>含運合計</dt><dd className="text-xl">{currency(shipping.total)}</dd></div>}
            </dl>
            <p className="text-sm leading-5 text-[#4C594F]">{liveSaleShippingRule}</p>
          </footer>
        </section>
      </div>
    </dialog>
  );
}
