"use client";

import { useEffect, useRef, useState } from "react";
import { createConfirmationSlipPng } from "@/lib/confirmation-slip-image";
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
const toolbarButton = "inline-flex min-h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-semibold disabled:cursor-wait disabled:opacity-60";

function downloadImage(url: string, filename: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export default function LiveSaleConfirmationSlip({ number, createdAt, customer, preferredDelivery, items, onClose }: {
  number: string;
  createdAt: string;
  customer: string;
  preferredDelivery?: string | null;
  items: ConfirmationItem[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const imageUrl = useRef("");
  const [capturing, setCapturing] = useState(false);
  const [image, setImage] = useState<{ url: string; file: File; canShare: boolean } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    return () => {
      if (imageUrl.current) URL.revokeObjectURL(imageUrl.current);
    };
  }, []);

  const date = new Date(createdAt);
  const formattedDate = Number.isNaN(date.getTime()) ? "—" : dateFormat.format(date);
  const subtotal = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const shipping = preferredDelivery ? getLiveSaleShipping(preferredDelivery, subtotal) : null;

  const captureOrder = async () => {
    if (capturing) return;
    setCapturing(true);
    setError("");
    try {
      const blob = await createConfirmationSlipPng({
        number, customer, date: formattedDate, items, subtotal, shipping, shippingRule: liveSaleShippingRule,
      });
      if (!dialog.current?.open) return;
      const filename = `訂單明細-${number.replace(/[^a-zA-Z0-9-]/g, "") || "喊單"}.png`;
      const file = new File([blob], filename, { type: "image/png" });
      const url = URL.createObjectURL(file);
      if (imageUrl.current) URL.revokeObjectURL(imageUrl.current);
      imageUrl.current = url;
      setImage({ url, file, canShare: typeof navigator.share === "function" && Boolean(navigator.canShare?.({ files: [file] })) });
      downloadImage(url, filename);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法產生圖片，請再試一次。");
    } finally {
      setCapturing(false);
    }
  };

  const shareOrder = async () => {
    if (!image?.canShare) return;
    setError("");
    try {
      await navigator.share({ files: [image.file] });
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) setError("無法開啟分享，請使用「下載圖片」。");
    }
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="live-sale-slip-title"
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-[#F8F7F4] px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-[calc(0.75rem+env(safe-area-inset-top))] text-[#292824] sm:px-6 sm:pt-6"
    >
      <div className="mx-auto max-w-2xl">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-[#58544D]">可將下方明細存成單張圖片給客人確認。</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => { void captureOrder(); }} disabled={capturing} className={toolbarButton + " bg-[#3C5D48] text-white hover:bg-[#324F3D]"}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4"><path d="M4 7h4l2-3h4l2 3h4v13H4z"/><circle cx="12" cy="13" r="3"/></svg>
              {capturing ? "產生圖片中…" : "截圖訂單"}
            </button>
            <button type="button" autoFocus onClick={() => dialog.current?.close()} className={toolbarButton + " border border-[#CFCAC1] bg-white text-[#454139]"}>
              關閉預覽
            </button>
          </div>
        </div>
        {image && <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-[#EAF0E8] px-3 py-2 text-sm text-[#3C5D48]">
          <span role="status">圖片已產生，請查看下載項目。</span>
          <a href={image.url} download={image.file.name} className="font-semibold underline underline-offset-2">下載圖片</a>
          {image.canShare && <button type="button" onClick={() => { void shareOrder(); }} className="font-semibold underline underline-offset-2">分享圖片</button>}
        </div>}
        {error && <p role="alert" className="mb-3 rounded-xl bg-[#FFF3EA] p-3 text-sm text-[#954E29]">{error}</p>}
        <section className="rounded-2xl border border-[#CFCAC1] bg-white">
          <header className="border-b border-[#E6E1DB] px-4 py-5 sm:px-6">
            <p className="text-xs font-bold tracking-[.16em] text-[#4A6954]">wobuy174＿</p>
            <h2 id="live-sale-slip-title" className="mt-1 text-2xl font-bold">訂單明細確認</h2>
            <p className="mt-2 text-sm leading-6 text-[#58544D]">請確認商品品項、規格與數量。</p>
            <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 rounded-xl bg-[#F5F3EE] p-3 text-sm sm:grid-cols-3">
              <div className="min-w-0"><dt className="text-[#58544D]">喊單編號</dt><dd className="mt-0.5 break-words font-semibold">{number}</dd></div>
              <div className="min-w-0"><dt className="text-[#58544D]">喊單日期</dt><dd className="mt-0.5 font-semibold tabular-nums">{formattedDate}</dd></div>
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
