"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  categoryDeleteBlocker, defaultProductCategories, moveProductCategory, validProductCategoryName,
  validateProductCategoryEdits, type ProductCategoryDetail,
} from "@/lib/product-category-settings";

const countries = Object.keys(defaultProductCategories);
const paths = {
  layers: "M3 7l9-4 9 4-9 4-9-4zm0 5l9 4 9-4M3 17l9 4 9-4",
  plus: "M12 5v14M5 12h14",
  up: "M6 14l6-6 6 6",
  down: "M6 10l6 6 6-6",
  edit: "M12 20h9M15.5 5.5l3 3M4 20l4.5-1 11-11a2.1 2.1 0 0 0-3-3l-11 11L4 20Z",
  trash: "M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M6 10h12v10H6zM12 14v2",
  check: "m5 12 4 4L19 6",
  restore: "M9 7H4v-5m0 5 4-3a8 8 0 1 1-4 9",
};

function Icon({ name, size = "h-4 w-4" }: { name: keyof typeof paths; size?: string }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className={size}><path d={paths[name]} /></svg>;
}

type Row = ProductCategoryDetail & { key: string; original: string | null };
type Editor = { key: string | null; name: string };
const draftOf = (categories: ProductCategoryDetail[]): Row[] =>
  categories.map((category) => ({ ...category, key: "saved:" + category.name, original: category.name }));
const buttonBase = "inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#557864] disabled:cursor-not-allowed disabled:opacity-45";
const secondary = buttonBase + " border border-[#DDDCD2] bg-white text-[#4F6254] hover:bg-[#F3F5EF]";
const primary = buttonBase + " bg-[#345642] text-white hover:bg-[#294736]";
const iconButton = "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#59675D] transition-colors hover:bg-[#EBF0E8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#557864] disabled:cursor-not-allowed disabled:text-[#AAAFA6] disabled:hover:bg-transparent";
const inputClass = "h-10 min-w-0 w-full rounded-lg border border-[#B7C5B8] bg-white px-3 text-sm text-[#29392F] outline-none focus:ring-2 focus:ring-[#DDE8DD]";

export function ProductCategorySettings({ canEdit, onRenamed }: { canEdit: boolean; onRenamed: () => void }) {
  const [country, setCountry] = useState(countries[0]);
  const [saved, setSaved] = useState<ProductCategoryDetail[]>([]);
  const [draft, setDraft] = useState<Row[]>([]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const pendingKey = useRef(0);
  const deleted = saved.filter((item) => !draft.some((row) => row.original === item.name));
  const changed = draft.length !== saved.length
    || draft.some((row, index) => row.original !== saved[index]?.name || row.name !== row.original);
  const editable = canEdit && ready && !loading && !saving;

  useEffect(() => {
    const request = new AbortController();
    void (async () => {
      try {
        const params = new URLSearchParams({ country, details: "1" });
        const response = await fetch("/api/product-categories?" + params, { cache: "no-store", signal: request.signal });
        const result = await response.json();
        if (!response.ok || !result.managed) throw new Error(result.message ?? "無法讀取商品分類。");
        if (request.signal.aborted) return;
        const items = (result.categories ?? []) as ProductCategoryDetail[];
        setSaved(items);
        setDraft(draftOf(items));
        setReady(true);
      } catch (reason) {
        if (!request.signal.aborted) setError(reason instanceof Error ? reason.message : "無法讀取商品分類。");
      } finally {
        if (!request.signal.aborted) setLoading(false);
      }
    })();
    return () => request.abort();
  }, [country, version]);

  const clearFeedback = () => { setError(""); setNotice(""); };
  const resetRead = () => {
    if ((changed || editor) && !window.confirm("尚未儲存分類變更，要捨棄嗎？")) return false;
    setLoading(true);
    setReady(false);
    setSaved([]);
    setDraft([]);
    setEditor(null);
    clearFeedback();
    return true;
  };

  const openEditor = (key: string | null, name: string) => {
    if (!editable) return;
    clearFeedback();
    setEditor({ key, name });
  };

  const commitEditor = (event: FormEvent) => {
    event.preventDefault();
    if (!editor || !editable) return;
    const name = editor.name.trim();
    if (!validProductCategoryName(name)) {
      setError("分類名稱請填寫 1 到 60 個字，不能使用保留的名稱。");
      return;
    }
    const original = draft.find((row) => row.key === editor.key)?.original ?? null;
    if (draft.some((row) => row.key !== editor.key && row.name === name)
      || saved.some((row) => row.name === name && row.name !== original)) {
      setError("已有同名分類。若分類已移除，可按「復原」取回。");
      return;
    }
    if (editor.key === null) {
      const newRow: Row = { key: "new:" + ++pendingKey.current, original: null, name, product_count: 0, live_product_count: 0, subcategory_count: 0 };
      setDraft((current) => [...current, newRow]);
    } else {
      setDraft((current) => current.map((row) => row.key === editor.key ? { ...row, name } : row));
    }
    clearFeedback();
    setEditor(null);
  };

  const remove = (row: Row) => {
    if (!editable || editor || categoryDeleteBlocker(row)) return;
    setDraft((current) => current.filter((item) => item.key !== row.key));
    clearFeedback();
  };

  const restore = (item: ProductCategoryDetail) => {
    const index = saved.findIndex((row) => row.name === item.name);
    setDraft((current) => [...current.slice(0, index), ...draftOf([item]), ...current.slice(index)]);
    clearFeedback();
  };

  const save = async () => {
    if (!editable || editor || !changed) return;
    const validation = validateProductCategoryEdits(saved.map((item) => item.name), draft, deleted.map((item) => item.name));
    clearFeedback();
    if (!validation) {
      setError("分類名稱不可空白或重複，請確認後再儲存。");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/product-categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country, ...validation }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法儲存分類設定。");
      const items = (result.categories ?? []) as ProductCategoryDetail[];
      setSaved(items);
      setDraft(draftOf(items));
      setNotice(country + "的分類設定已儲存。");
      if (validation.changes.some((item) => item.original !== null && item.original !== item.name)) onRenamed();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法儲存分類設定。");
    } finally {
      setSaving(false);
    }
  };

  const editForm = (adding: boolean) => (
    <form className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-[#DCE6DA] bg-[#F2F6EE] p-2.5" onSubmit={commitEditor}>
      <input aria-label={adding ? "新分類名稱" : "修改分類名稱"} placeholder="輸入分類名稱" className={"min-w-28 flex-1 " + inputClass}
        maxLength={60} value={editor?.name ?? ""} onChange={(event) => setEditor((current) => current ? { ...current, name: event.target.value } : null)}
        onKeyDown={(event) => { if (event.key === "Escape") { setEditor(null); clearFeedback(); } }} autoFocus />
      <div className="ml-auto flex shrink-0 gap-2">
        <button type="button" className={secondary} onClick={() => { setEditor(null); clearFeedback(); }}>取消</button>
        <button type="submit" className={primary}>{adding ? "加入清單" : "完成改名"}</button>
      </div>
    </form>
  );

  return (
    <section className="min-w-0 overflow-hidden rounded-[22px] border border-[#DDDCD1] bg-white shadow-[0_5px_22px_rgba(42,59,36,0.04)]" aria-labelledby="product-category-settings">
      <div className="border-b border-[#E5E7DB] bg-[#F2F5EB] px-4 py-5 sm:px-6 sm:py-6">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[13px] bg-[#DDE9D9] text-[#345642]"><Icon name="layers" size="h-6 w-6" /></span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-[.18em] text-[#617561]">PRODUCT CATEGORIES</p>
              <h2 id="product-category-settings" className="mt-0.5 text-xl font-bold tracking-tight text-[#293B2F] sm:text-2xl">商品分類設定</h2>
            </div>
          </div>
          {canEdit && <button type="button" className={primary + " h-10"} disabled={!editable || Boolean(editor)}
            onClick={() => openEditor(null, "")}><Icon name="plus" /> 新增分類</button>}
        </div>
        <p className="mt-3 text-sm leading-6 text-[#586859]">按國家管理分類。只有需要改名的那一列會展開，變更會在儲存後生效。</p>
      </div>

      <div className="px-3.5 pb-4 pt-4 sm:px-6">
        <div className="flex flex-wrap gap-1.5" aria-label="分類國家" role="group">
          {countries.map((value) => <button key={value} type="button" aria-pressed={country === value}
            className={buttonBase + (country === value ? " border border-[#415C49] bg-[#E5EDE1] text-[#2E4D39]" : " border border-[#E9E7DF] bg-[#FAF9F6] text-[#615E55] hover:bg-[#F1F2EA]")}
            disabled={saving} onClick={() => { if (value !== country && resetRead()) setCountry(value); }}>{value}</button>)}
        </div>
        {!canEdit && <p className="mt-3 text-sm text-[#716D63]">只有系統管理員可以修改分類。</p>}
        {editor?.key === null && <div className="mt-3">{editForm(true)}</div>}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pb-2">
          <h3 className="text-sm font-bold text-[#39493D]">{country} · 分類順序 <span className="ml-1 rounded-full bg-[#F3F2ED] px-2 py-0.5 text-xs font-medium tabular-nums text-[#6D6A61]">{draft.length} 項</span></h3>
          <span className="inline-flex items-center gap-1 text-xs text-[#6B6F65]"><Icon name="lock" size="h-3.5 w-3.5" /> 有商品或子分類時鎖定刪除</span>
        </div>
        {loading && <p className="rounded-xl bg-[#F7F7F3] px-4 py-5 text-sm text-[#666F64]">正在讀取分類…</p>}
        {!loading && ready && draft.length === 0 && <p className="rounded-xl border border-dashed border-[#DDDCD2] px-4 py-6 text-center text-sm text-[#706D62]">目前沒有分類，可從上方新增。</p>}
        {draft.length > 0 && <ol className="divide-y divide-[#EDECE5] overflow-hidden rounded-xl border border-[#E6E5DC]" aria-label={country + "商品分類"}>
          {draft.map((row, index) => {
            const blocker = categoryDeleteBlocker(row);
            const counts = [
              row.product_count > 0 ? row.product_count + " 個商品" : "",
              row.live_product_count > 0 ? row.live_product_count + " 個檔期品項" : "",
              row.subcategory_count > 0 ? row.subcategory_count + " 個子分類" : "",
            ].filter(Boolean);
            const actionsDisabled = !editable || Boolean(editor);
            return <li key={row.key} className="px-2 py-2.5 odd:bg-[#FDFDFB] sm:px-3">
              <div className="grid min-w-0 grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-1 sm:gap-3">
                <span aria-hidden="true" className="text-center text-xs font-semibold tabular-nums text-[#817F73]">{String(index + 1).padStart(2,"0")}</span>
                <div className="min-w-0 py-0.5">
                  <p className="break-words text-sm font-semibold leading-5 text-[#343D35]">{row.name}</p>
                  <p className="text-xs leading-4 text-[#6D7166]">{counts.join(" · ") || (row.original === null ? "待新增" : "尚未使用")}</p>
                </div>
                {canEdit && <div className="flex shrink-0 items-center sm:gap-0.5">
                  <button type="button" aria-label={"上移 " + row.name} title="上移" className={iconButton} disabled={actionsDisabled || index === 0} onClick={() => { setDraft((items) => moveProductCategory(items, index, -1)); clearFeedback(); }}><Icon name="up" /></button>
                  <button type="button" aria-label={"下移 " + row.name} title="下移" className={iconButton} disabled={actionsDisabled || index === draft.length - 1} onClick={() => { setDraft((items) => moveProductCategory(items, index, 1)); clearFeedback(); }}><Icon name="down" /></button>
                  <button type="button" aria-label={"改名 " + row.name} title="改名" className={iconButton} disabled={actionsDisabled} onClick={() => openEditor(row.key, row.name)}><Icon name="edit" /></button>
                  <button type="button" aria-label={"刪除 " + row.name + (blocker ? "（" + blocker + "）" : "")} title={blocker ?? "移除分類"} className={iconButton + (blocker ? "" : " text-[#94614D] hover:bg-[#FAEEE7]")}
                    disabled={actionsDisabled || Boolean(blocker)} onClick={() => remove(row)}><Icon name={blocker ? "lock" : "trash"} /></button>
                </div>}
              </div>
              {editor?.key === row.key && <div className="mt-2 sm:ml-9">{editForm(false)}</div>}
            </li>;
          })}
        </ol>}
        {deleted.length > 0 && <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-lg bg-[#F9F2E8] px-2.5 py-2 text-xs text-[#795944]">
          <b>待刪除：</b>
          {deleted.map((item) => <button type="button" key={item.name} disabled={!editable || Boolean(editor)} aria-label={"復原刪除 " + item.name}
            className="inline-flex items-center gap-1 rounded-md border border-[#E4D7CA] bg-white px-2 py-1 text-xs font-medium disabled:opacity-45" onClick={() => restore(item)}><Icon name="restore" size="h-3 w-3" /> {item.name}</button>)}
        </div>}
        {error && <p role="alert" className="mt-3 rounded-lg bg-[#FFF0E8] px-3 py-2 text-sm text-[#8B4D32]">{error}</p>}
        {notice && <p role="status" className="mt-3 rounded-lg bg-[#EDF5E9] px-3 py-2 text-sm font-medium text-[#35533F]">{notice}</p>}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEAE1] bg-[#F9F9F4] px-3.5 py-3 sm:px-6">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#60685E]">
          {changed ? <span className="h-2 w-2 rounded-full bg-[#B47D40]" /> : <Icon name="check" size="h-3.5 w-3.5" />}
          {changed ? "有尚未儲存的修改" : ready ? "沒有待儲存的修改" : "分類設定"}
        </div>
        <div className="ml-auto flex flex-wrap justify-end gap-1.5">
          {!loading && (!ready || error) && <button type="button" disabled={saving} className={secondary} onClick={() => { if (resetRead()) setVersion((value) => value + 1); }}>重新載入</button>}
          {canEdit && changed && <button type="button" disabled={!editable} className={secondary}
            onClick={() => { setDraft(draftOf(saved)); setEditor(null); clearFeedback(); }}>取消變更</button>}
          {canEdit && <button type="button" className={primary} disabled={!editable || !changed || Boolean(editor)} onClick={() => { void save(); }}>{saving ? "儲存中…" : "儲存分類設定"}</button>}
        </div>
      </div>
    </section>
  );
}
