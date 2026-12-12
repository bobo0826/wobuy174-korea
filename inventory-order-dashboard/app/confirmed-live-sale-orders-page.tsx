"use client";

import { useEffect, useMemo, useState } from "react";
import { confirmedOrderFilters, isUnshippedOrder } from "@/lib/confirmed-live-sale-order-status";

type NotificationStatus = "未通知" | "已通知";
type DisplayStatus = NotificationStatus | "已出貨";
type OrderStatus = "預購中" | "未出貨" | "已出貨" | "已取消";

type ConfirmedLiveSaleOrder = {
  id: string;
  claim_number: string;
  customer_name: string;
  line_name: string;
  notification_status: NotificationStatus;
  claim_total: number;
  created_at: string;
  campaign: { id: string; name: string; campaign_code: string } | null;
  display_status: DisplayStatus;
  order: {
    id: string;
    order_number: string;
    order_date: string;
    status: OrderStatus;
    payment_method: string;
    reconciliation_status: string;
    delivery_method: string;
    total: number;
    order_items: Array<{ id: string; product_name: string; quantity: number }>;
  };
};

type Pagination = { page: number; pageSize: number; total: number; totalPages: number };
type CampaignOption = { id: string; name: string; campaign_code: string; status: string; start_date: string };

const outlineButton = "inline-flex h-10 items-center justify-center rounded-xl border border-[#DED9D1] bg-white px-3 text-sm font-semibold text-[#5E7665] disabled:cursor-not-allowed disabled:opacity-45";
const currency = (value: number) => `NT$ ${value.toLocaleString("zh-TW")}`;

function Pill({ children, tone }: { children: React.ReactNode; tone: "green" | "orange" | "blue" | "stone" }) {
  const tones = {
    green: "bg-[#E7F0E8] text-[#477154]",
    orange: "bg-[#FAECDD] text-[#A66932]",
    blue: "bg-[#E5EEF2] text-[#4B6D79]",
    stone: "bg-[#F0EDE8] text-[#6F6960]",
  };
  return <span className={`inline-flex min-h-6 items-center justify-center rounded-full px-2.5 py-1 text-center text-[11px] font-semibold leading-none ${tones[tone]}`}>{children}</span>;
}

function orderTone(status: OrderStatus) {
  return status === "預購中" ? "orange" : status === "未出貨" ? "blue" : status === "已出貨" ? "green" : "stone";
}

function confirmedTone(status: DisplayStatus) {
  return status === "未通知" ? "orange" : status === "已通知" ? "blue" : "green";
}

export function ConfirmedLiveSaleOrdersPage() {
  const [orders, setOrders] = useState<ConfirmedLiveSaleOrder[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignOption[]>([]);
  const [campaignId, setCampaignId] = useState(() => typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("campaignId")?.trim() ?? "");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [status, setStatus] = useState<(typeof confirmedOrderFilters)[number]>("全部");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [pagination, setPagination] = useState<Pagination>({ page: 1, pageSize: 50, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [notificationStatus, setNotificationStatus] = useState<NotificationStatus>("未通知");
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const selectedCampaign = campaigns.find((campaign) => campaign.id === campaignId) ?? null;
  const campaignHref = selectedCampaign ? `/?view=liveSale&campaignId=${encodeURIComponent(selectedCampaign.id)}` : "/?view=liveSale";

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    setPage(1);
  }, [campaignId, debouncedQuery, endDate, startDate, status]);

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: "50" });
        if (debouncedQuery) params.set("query", debouncedQuery);
        if (startDate) params.set("startDate", startDate);
        if (endDate) params.set("endDate", endDate);
        if (status !== "全部") params.set("status", status);
        if (campaignId) params.set("campaignId", campaignId);
        const response = await fetch(`/api/live-sale/confirmed-orders?${params.toString()}`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? "無法讀取已結單訂單。 ");
        if (active) {
          const nextCampaigns = result.campaigns ?? [];
          setCampaigns(nextCampaigns);
          if (!campaignId && nextCampaigns.length) setCampaignId(nextCampaigns[0].id);
          setOrders(result.orders ?? []);
          setPagination(result.pagination ?? { page, pageSize: 50, total: 0, totalPages: 1 });
          setLoadError("");
        }
      } catch (reason) {
        if (active) setLoadError(reason instanceof Error ? reason.message : "無法讀取已結單訂單。 ");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [campaignId, debouncedQuery, endDate, page, reloadKey, startDate, status]);

  useEffect(() => {
    setSelectedIds([]);
  }, [campaignId, debouncedQuery, endDate, page, startDate, status]);

  const selectedOrders = useMemo(() => orders.filter((item) => selectedIds.includes(item.id)), [orders, selectedIds]);
  const printableOrders = selectedOrders.filter((item) => item.order.status !== "已取消");
  const shippableOrders = selectedOrders.filter((item) => isUnshippedOrder(item.order.status));
  const allVisibleSelected = Boolean(orders.length) && orders.every((item) => selectedIds.includes(item.id));

  const toggleOrder = (id: string) => {
    setSelectedIds((current) => current.includes(id) ? current.filter((currentId) => currentId !== id) : [...current, id]);
  };

  const toggleVisible = () => {
    setSelectedIds((current) => allVisibleSelected ? current.filter((id) => !orders.some((item) => item.id === id)) : [...new Set([...current, ...orders.map((item) => item.id)])]);
  };

  const printSelected = () => {
    if (!printableOrders.length) {
      setError("請至少選擇一筆未取消的已結單訂單列印出貨單。 ");
      return;
    }
    const params = new URLSearchParams({ orderIds: printableOrders.map((item) => item.order.id).join(",") });
    window.open(`/shipping-slip?${params.toString()}`, "_blank", "noopener,noreferrer");
  };

  const exportSelected = () => {
    if (!selectedOrders.length) {
      setError("請至少選擇一筆已結單訂單匯出。 ");
      return;
    }
    const cell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const rows = [
      ["一般訂單編號", "喊單編號", "檔期", "客戶名稱", "LINE@名稱", "商品", "總金額", "付款方式", "付款狀態", "訂單狀況", "配送方式"],
      ...selectedOrders.map((item) => [
        item.order.order_number,
        item.claim_number,
        item.campaign?.name ?? "—",
        item.customer_name,
        item.line_name,
        item.order.order_items.map((line) => `${line.product_name} × ${line.quantity}`).join("；"),
        item.order.total,
        item.order.payment_method,
        item.order.reconciliation_status,
        item.display_status,
        item.order.delivery_method,
      ]),
    ];
    const blob = new Blob([`\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\n")}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "已結單訂單.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const applyBulkStatus = async (nextStatus: DisplayStatus) => {
    if (bulkSaving || loading || loadError) return;
    if (!selectedOrders.length) {
      setError("請先勾選要修改的已結單訂單。 ");
      return;
    }
    const ship = nextStatus === "已出貨";
    const targets = ship ? shippableOrders : selectedOrders;
    if (!targets.length) {
      setError("選取的訂單皆已出貨或已取消，沒有可出貨的訂單。 ");
      return;
    }
    const skipped = selectedOrders.length - targets.length;
    const message = ship
      ? `確認將 ${targets.length} 筆訂單標記為已出貨？系統會逐筆扣除庫存。${skipped ? `\n已出貨或已取消的 ${skipped} 筆訂單會略過。` : ""}`
      : `確認將 ${targets.length} 筆已結單訂單改為「${nextStatus}」？`;
    if (!window.confirm(message)) return;

    setBulkSaving(true);
    setError("");
    setNotice("");
    const failures: string[] = [];
    for (const item of targets) {
      try {
        const response = ship
          ? await fetch(`/api/orders/${item.order.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "complete" }),
          })
          : await fetch(`/api/live-sale/claims/${item.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "setNotification", notificationStatus: nextStatus }),
          });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? "更新失敗。 ");
      } catch (reason) {
        failures.push(`${item.order.order_number}：${reason instanceof Error ? reason.message : "更新失敗。"}`);
      }
    }
    setSelectedIds([]);
    setReloadKey((value) => value + 1);
    setBulkSaving(false);
    const succeeded = targets.length - failures.length;
    if (failures.length) setError(`已更新 ${succeeded} 筆，${failures.length} 筆未完成：${failures.join("；")}`);
    else setNotice(`已更新 ${succeeded} 筆已結單訂單為「${nextStatus}」。${skipped ? `已略過 ${skipped} 筆。` : ""}`);
  };

  const openOrder = (orderId: string) => {
    window.open(`/orders/${encodeURIComponent(orderId)}`, "_blank", "noopener,noreferrer");
  };

  const deleteOrders = async (targets: ConfirmedLiveSaleOrder[]) => {
    const deletable = targets.filter((item) => item.order.status !== "已出貨");
    if (!deletable.length) {
      setError("已出貨訂單已扣除庫存，無法直接刪除；請以庫存調整方式修正。");
      return;
    }
    if (!window.confirm(`確認刪除 ${deletable.length} 筆未出貨的已結單訂單？此動作會一併刪除對應的一般訂單，且無法復原。`)) return;
    setBulkSaving(true);
    setError("");
    setNotice("");
    const failures: string[] = [];
    for (const item of deletable) {
      try {
        const response = await fetch(`/api/live-sale/claims/${item.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "delete" }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? "刪除失敗。");
      } catch (reason) {
        failures.push(`${item.order.order_number}：${reason instanceof Error ? reason.message : "刪除失敗。"}`);
      }
    }
    setSelectedIds((current) => current.filter((id) => !deletable.some((item) => item.id === id)));
    setReloadKey((value) => value + 1);
    setBulkSaving(false);
    if (failures.length) setError(`${failures.length} 筆未刪除：${failures.join("；")}`);
    else setNotice(`已刪除 ${deletable.length} 筆未出貨的已結單訂單。`);
  };

  return <main className="min-h-screen bg-[#F8F7F4] px-5 py-7 text-[#292824] sm:px-8 sm:py-10">
    <div className="mx-auto max-w-[1440px]">
      <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <a href="/?view=orders" className="text-sm font-semibold text-[#5E7665]">← 返回訂單管理</a>
          <p className="mt-5 text-[11px] font-bold tracking-[.18em] text-[#A09A90]">LIVE SALE ORDERS</p>
          <h1 className="mt-2 text-[29px] font-semibold tracking-[-.055em]">已結單訂單管理</h1>
          <p className="mt-2 text-sm text-[#7B766E]">每次只顯示一個連線檔期的已結單訂單；可批量列印、匯出、更新通知／出貨狀況或刪除未出貨訂單。</p>
        </div>
        <a href={campaignHref} className="inline-flex h-11 items-center justify-center rounded-xl border border-[#DED9D1] bg-white px-4 text-sm font-semibold text-[#5E7665]">連線檔期</a>
      </div>

      {loadError && <p role="alert" className="mb-5 rounded-xl border border-[#F1D4C4] bg-[#FFF7F0] px-4 py-3 text-sm font-semibold text-[#9B562A]">{loadError}</p>}
      {error && <p role="alert" className="mb-5 rounded-xl border border-[#F1D4C4] bg-[#FFF7F0] px-4 py-3 text-sm font-semibold text-[#9B562A]">{error}</p>}
      {notice && <p role="status" className="mb-5 rounded-xl border border-[#D9E5DB] bg-[#EEF5EF] px-4 py-3 text-sm font-semibold text-[#477154]">{notice}</p>}

      <section className="overflow-hidden rounded-2xl border border-[#E9E5DF] bg-white">
        <div className="flex flex-col gap-4 border-b border-[#F0EDE8] p-5 sm:p-6">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="w-full max-w-md space-y-2">
              <label className="block text-xs font-semibold text-[#6D675E]">連線檔期
                <select aria-label="選擇連線檔期" value={campaignId} onChange={(event) => setCampaignId(event.target.value)} className="mt-1 h-10 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-semibold text-[#403C36] outline-none">
                  <option value="" disabled>選擇連線檔期</option>
                  {campaigns.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}（{campaign.campaign_code}）</option>)}
                </select>
              </label>
              <label className="flex h-10 w-full items-center gap-2 rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm text-[#928C84]">⌕<input value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-0 flex-1 bg-transparent outline-none" placeholder="搜尋訂單、檔期、客戶或商品" /></label>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex h-10 min-w-0 items-center gap-1 rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-2 text-xs text-[#6D675E]">起日<input aria-label="起始日期" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="min-w-0 flex-1 bg-transparent text-xs outline-none" /></label>
                <label className="flex h-10 min-w-0 items-center gap-1 rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-2 text-xs text-[#6D675E]">迄日<input aria-label="結束日期" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className="min-w-0 flex-1 bg-transparent text-xs outline-none" /></label>
              </div>
              {(startDate || endDate) && <button onClick={() => { setStartDate(""); setEndDate(""); }} className="h-9 px-2 text-sm font-semibold text-[#5E7665]">清除日期</button>}
            </div>
            <span className="text-xs text-[#807A71]">本頁 {orders.length} 筆／共 {pagination.total} 筆</span>
          </div>
          <div role="group" aria-label="篩選訂單狀況" className="flex flex-wrap gap-2">
            {confirmedOrderFilters.map((item) => (
              <button key={item} type="button" aria-pressed={status === item} onClick={() => setStatus(item)} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${status === item ? "bg-[#292824] text-white" : "bg-[#F4F1ED] text-[#706A61]"}`}>
                {item}
              </button>
            ))}
          </div>
          <div className="space-y-3 rounded-xl border border-[#D9E4DE] bg-[#F5F8F5] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#4B5F50]" id="bulk-shipment-selection">
                {bulkSaving ? "處理中…" : selectedOrders.length ? `已選取 ${selectedOrders.length} 筆，可出貨 ${shippableOrders.length} 筆` : "勾選訂單後可批量出貨"}
              </p>
              <button type="button" onClick={() => { void applyBulkStatus("已出貨"); }} disabled={!shippableOrders.length || bulkSaving || loading || Boolean(loadError)} aria-describedby="bulk-shipment-selection" className="inline-flex h-10 items-center justify-center whitespace-nowrap rounded-xl bg-[#48664F] px-3 text-sm font-semibold text-white hover:bg-[#3E5945] disabled:cursor-not-allowed disabled:opacity-45">批量已出貨</button>
            </div>
            {selectedOrders.length > 0 && <div className="flex flex-wrap gap-2 border-t border-[#D9E4DE] pt-3">
              <button onClick={printSelected} disabled={!printableOrders.length || bulkSaving} className={outlineButton}>批量列印出貨單</button>
              <button onClick={exportSelected} disabled={bulkSaving} className={outlineButton}>批量匯出訂單</button>
              <div className="flex flex-wrap gap-2">
                <select aria-label="通知狀態" value={notificationStatus} onChange={(event) => setNotificationStatus(event.target.value as NotificationStatus)} disabled={bulkSaving} className="h-10 rounded-xl border border-[#DED9D1] bg-white px-3 text-sm font-semibold text-[#5E7665] disabled:opacity-45"><option>未通知</option><option>已通知</option></select>
                <button onClick={() => { void applyBulkStatus(notificationStatus); }} disabled={bulkSaving || loading || Boolean(loadError)} className={outlineButton}>修改通知狀態</button>
              </div>
              <button onClick={() => { void deleteOrders(selectedOrders); }} disabled={bulkSaving} className="inline-flex h-10 items-center justify-center rounded-xl border border-[#F0D6C2] bg-white px-3 text-sm font-semibold text-[#A35F37] disabled:opacity-45">刪除未出貨訂單</button>
              <button onClick={() => setSelectedIds([])} disabled={bulkSaving} className="h-10 px-2 text-sm font-semibold text-[#5E7665]">取消選取</button>
            </div>}
          </div>
        </div>

        <div className="divide-y divide-[#F0EDE8] md:hidden">
          {loading ? (
            <p className="px-5 py-10 text-center text-[#8D877E]">載入已結單訂單中…</p>
          ) : orders.length ? (
            orders.map((item) => (
              <article key={item.id} onClick={() => openOrder(item.order.id)} className="grid min-w-0 cursor-pointer grid-cols-[1rem_6.25rem_2.5rem_minmax(0,1fr)_auto_auto] items-center gap-x-1.5 px-3 py-2.5 hover:bg-[#FCFBF9]">
                <input aria-label={`選取訂單 ${item.order.order_number}`} type="checkbox" checked={selectedIds.includes(item.id)} onClick={(event) => event.stopPropagation()} onChange={() => toggleOrder(item.id)} className="h-4 w-4 shrink-0 accent-[#5D7B64]" />
                <span className="w-[100px] shrink-0 whitespace-nowrap text-left text-[12px] font-bold tracking-[-.02em] text-[#5E7665]">{item.order.order_number}</span>
                <span className="shrink-0 text-xs font-medium text-[#A09A90]">{item.order.order_date.slice(5).replace("-", "/")}</span>
                <span className="min-w-0 truncate text-[15px] font-extrabold leading-none text-[#403C36]">{item.customer_name || "未指定"}</span>
                <b aria-label="訂單金額" className="justify-self-end whitespace-nowrap text-sm text-[#403C36]">{currency(item.order.total || item.claim_total)}</b>
                <span className="flex justify-self-end gap-1" aria-label={`訂單狀況 ${item.display_status}；付款狀態 ${item.order.reconciliation_status}`}>
                  <Pill tone={confirmedTone(item.display_status)}>{item.display_status}</Pill>
                  <Pill tone={item.order.reconciliation_status === "已付款" ? "green" : "orange"}>{item.order.reconciliation_status}</Pill>
                </span>
              </article>
            ))
          ) : (
            <p className="px-5 py-10 text-center text-[#8D877E]">找不到符合條件的已結單訂單。</p>
          )}
        </div>
        <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[1250px] text-left text-sm"><thead className="bg-[#FBFAF8] text-[11px] text-[#928C83]"><tr><th className="w-12 px-4 py-3"><input aria-label="選取全部目前列表已結單訂單" type="checkbox" checked={allVisibleSelected} onChange={toggleVisible} /></th><th className="px-3 py-3">一般訂單編號</th><th className="px-3 py-3">檔期</th><th className="px-3 py-3">訂單日期</th><th className="px-3 py-3">客戶</th><th className="px-3 py-3">商品</th><th className="px-3 py-3">總金額</th><th className="px-3 py-3">付款方式</th><th className="px-3 py-3">付款狀態</th><th className="px-3 py-3">訂單狀況</th><th className="px-3 py-3">一般訂單狀態</th><th className="px-6 py-3 text-right">操作</th></tr></thead><tbody className="divide-y divide-[#F0EDE8]">{loading ? <tr><td colSpan={12} className="px-6 py-10 text-center text-[#8D877E]">載入已結單訂單中…</td></tr> : orders.length ? orders.map((item) => <tr key={item.id} onClick={() => openOrder(item.order.id)} className="cursor-pointer hover:bg-[#FCFBF9]"><td className="px-4 py-4"><input aria-label={`選取訂單 ${item.order.order_number}`} type="checkbox" checked={selectedIds.includes(item.id)} onClick={(event) => event.stopPropagation()} onChange={() => toggleOrder(item.id)} /></td><td className="px-3 py-4 font-semibold">{item.order.order_number}<small className="mt-1 block text-xs font-normal text-[#938D84]">喊單 {item.claim_number}</small></td><td className="px-3 py-4"><p className="font-medium">{item.campaign?.name ?? "—"}</p><small className="mt-1 block text-xs text-[#938D84]">{item.campaign?.campaign_code ?? ""}</small></td><td className="px-3 py-4 text-[#777168]">{item.order.order_date}</td><td className="px-3 py-4"><p>{item.customer_name || "未指定"}</p>{item.line_name && <small className="mt-1 block text-xs text-[#938D84]">{item.line_name}</small>}</td><td className="px-3 py-4">{item.order.order_items.reduce((sum, line) => sum + line.quantity, 0)} 件</td><td className="px-3 py-4 font-medium">{currency(item.order.total || item.claim_total)}</td><td className="px-3 py-4 text-[#625D55]">{item.order.payment_method}</td><td className="px-3 py-4"><Pill tone={item.order.reconciliation_status === "已付款" ? "green" : "orange"}>{item.order.reconciliation_status}</Pill></td><td className="px-3 py-4"><Pill tone={confirmedTone(item.display_status)}>{item.display_status}</Pill></td><td className="px-3 py-4"><Pill tone={orderTone(item.order.status)}>{item.order.status}</Pill></td><td className="px-6 py-4 text-right"><div className="flex justify-end gap-3"><button onClick={(event) => { event.stopPropagation(); openOrder(item.order.id); }} className="text-sm font-semibold text-[#5E7665]">查看／修改</button>{item.order.status !== "已出貨" && <button onClick={(event) => { event.stopPropagation(); void deleteOrders([item]); }} disabled={bulkSaving} className="text-sm font-semibold text-[#A35F37] disabled:opacity-45">刪除</button>}</div></td></tr>) : <tr><td colSpan={12} className="px-6 py-10 text-center text-[#8D877E]">找不到符合條件的已結單訂單。</td></tr>}</tbody></table></div>
        <div className="flex items-center justify-between gap-3 border-t border-[#F0EDE8] px-5 py-4 text-sm"><span className="text-[#807A71]">第 {pagination.page}／{pagination.totalPages} 頁</span><div className="flex gap-2"><button onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={loading || pagination.page <= 1} className={outlineButton}>上一頁</button><button onClick={() => setPage((current) => Math.min(pagination.totalPages, current + 1))} disabled={loading || pagination.page >= pagination.totalPages} className={outlineButton}>下一頁</button></div></div>
      </section>
    </div>
  </main>;
}
