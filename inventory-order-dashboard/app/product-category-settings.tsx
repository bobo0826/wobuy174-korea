"use client";

import { useEffect, useState } from "react";
import { defaultProductCategories, moveProductCategory, validateProductCategoryChanges, type ProductCategoryDraft } from "@/lib/product-category-settings";

const countries = Object.keys(defaultProductCategories);
const fieldClass = "h-10 min-w-0 w-full rounded-lg border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm outline-none focus:border-[#86A28E]";
const actionClass = "h-10 shrink-0 whitespace-nowrap rounded-lg border border-[#E6E1DB] px-3 text-sm font-semibold text-[#5E7665] hover:bg-[#EEF5EF] disabled:cursor-not-allowed disabled:opacity-40";
const toDraft = (categories: string[]): ProductCategoryDraft[] => categories.map((name) => ({ original: name, name }));

export function ProductCategorySettings({ canEdit, onRenamed }: { canEdit: boolean; onRenamed: () => void }) {
  const [country, setCountry] = useState(countries[0]);
  const [saved, setSaved] = useState<string[]>([]);
  const [draft, setDraft] = useState<ProductCategoryDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const changed = draft.some((item, index) => item.original !== saved[index] || item.name !== item.original);
  const disabled = !canEdit || loading || saving;

  useEffect(() => {
    const request = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/product-categories?${new URLSearchParams({ country })}`, { cache: "no-store", signal: request.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? "無法讀取商品分類。");
        if (!result.managed) throw new Error("分類修改與排序尚未啟用。");
        if (request.signal.aborted) return;
        const names: string[] = (result.categories ?? []).map((option: { name: string }) => option.name);
        setSaved(names);
        setDraft(toDraft(names));
      } catch (reason) {
        if (!request.signal.aborted) setError(reason instanceof Error ? reason.message : "無法讀取商品分類。");
      } finally {
        if (!request.signal.aborted) setLoading(false);
      }
    })();
    return () => request.abort();
  }, [country, version]);

  const resetRead = () => {
    if (changed && !window.confirm("尚未儲存分類變更，要捨棄嗎？")) return false;
    setLoading(true);
    setSaved([]);
    setDraft([]);
    setError("");
    setNotice("");
    return true;
  };

  const save = async () => {
    if (disabled || !changed) return;
    const validation = validateProductCategoryChanges(saved, draft);
    setNotice("");
    if (!validation) {
      setError("分類名稱請填寫 1 到 60 個字，且不能重複。");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/product-categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country, ...validation }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法儲存分類設定。");
      const names: string[] = (result.categories ?? []).map((option: { name: string }) => option.name);
      setSaved(names);
      setDraft(toDraft(names));
      setNotice(`${country}的分類設定已儲存。`);
      if (validation.changes.some((item) => item.original !== item.name)) onRenamed();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法儲存分類設定。");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#E9E5DF] bg-white p-5 sm:p-6" aria-labelledby="product-category-settings">
      <p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PRODUCT CATEGORIES</p>
      <h2 id="product-category-settings" className="mt-2 text-xl font-semibold">商品分類設定</h2>
      <p className="mt-2 text-sm leading-6 text-[#807A72]">選擇國家後可修改名稱、用上移或下移調整順序，再一起儲存。改名會同步同國家的商品分類，不更動訂單或數量。</p>
      {!canEdit && <p className="mt-2 text-sm text-[#807A72]">僅系統管理員可修改分類設定。</p>}
      <div className="mt-4 flex flex-wrap items-end justify-between gap-2">
        <label className="min-w-32 text-sm font-semibold text-[#58534C]">分類國家
          <select className={`mt-1 block ${fieldClass}`} value={country} disabled={saving} onChange={(event) => { if (resetRead()) setCountry(event.target.value); }}>
            {countries.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <button type="button" className={actionClass} disabled={loading || saving} onClick={() => { if (resetRead()) setVersion((value) => value + 1); }}>重新載入分類</button>
      </div>
      {loading && <p className="mt-4 text-sm text-[#807A72]">正在讀取分類…</p>}
      {draft.length > 0 && <ol className="mt-4 divide-y divide-[#F0EDE8] rounded-xl border border-[#E9E5DF]">
        {draft.map((item, index) => <li key={item.original} className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-2 px-2 py-2 sm:px-3">
          <span aria-hidden="true" className="text-center text-xs font-semibold tabular-nums text-[#807A72]">{index + 1}</span>
          <input aria-label={`${item.original}的分類名稱`} className={fieldClass} maxLength={60} value={item.name} disabled={disabled}
            onChange={(event) => setDraft((items) => items.map((current) => current.original === item.original ? { ...current, name: event.target.value } : current))} />
          {canEdit && <div className="flex gap-1">
            <button type="button" aria-label={`上移 ${item.original}`} className={actionClass} disabled={disabled || index === 0} onClick={() => setDraft((items) => moveProductCategory(items, index, -1))}>↑<span className="hidden sm:inline"> 上移</span></button>
            <button type="button" aria-label={`下移 ${item.original}`} className={actionClass} disabled={disabled || index === draft.length - 1} onClick={() => setDraft((items) => moveProductCategory(items, index, 1))}>↓<span className="hidden sm:inline"> 下移</span></button>
          </div>}
        </li>)}
      </ol>}
      {error && <p role="alert" className="mt-3 rounded-lg bg-[#FFF7F0] px-3 py-2 text-sm text-[#9B562A]">{error}</p>}
      {notice && <p role="status" className="mt-3 rounded-lg bg-[#EEF5EF] px-3 py-2 text-sm text-[#45634C]">{notice}</p>}
      {canEdit && <div className="mt-4 flex justify-end gap-2">
        {changed && <button type="button" className={actionClass} disabled={disabled} onClick={() => { setDraft(toDraft(saved)); setError(""); setNotice(""); }}>取消變更</button>}
        <button type="button" className="h-10 rounded-xl bg-[#292824] px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40" disabled={disabled || !changed} onClick={() => { void save(); }}>{saving ? "儲存中…" : "儲存分類設定"}</button>
      </div>}
    </section>
  );
}
