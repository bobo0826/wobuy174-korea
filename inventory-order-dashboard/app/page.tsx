"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { editableOrderStatuses } from "@/lib/order-status";
import { defaultProductCategories as productCategoriesByCountry } from "@/lib/product-category-settings";
import { InstallAppButton } from "./pwa-install";
import { ProductCategorySettings } from "./product-category-settings";

const deferredPage = () => <section className="rounded-2xl border border-[#E9E5DF] bg-white p-8 text-center text-sm font-semibold text-[#7B766E]">頁面載入中…</section>;
const Dashboard = dynamic(() => import("./dashboard-summary").then((module) => module.Dashboard), { loading: deferredPage });
const FinancePage = dynamic(() => import("./finance-page").then((module) => module.FinancePage), { loading: deferredPage });
const LiveSalePage = dynamic(() => import("./live-sale-page").then((module) => module.LiveSalePage), { loading: deferredPage });
const OrdersV2 = dynamic(() => import("./orders-page-v2").then((module) => module.OrdersV2), { loading: deferredPage });
const ProductOrderHistory = dynamic(() => import("./product-order-history").then((module) => module.ProductOrderHistory), { loading: deferredPage });
const PurchasesPageV2 = dynamic(() => import("./purchases-page-v3").then((module) => module.PurchasesPageV2), { loading: deferredPage });

type View =
  | "dashboard"
  | "orders"
  | "liveSale"
  | "products"
  | "product"
  | "inventory"
  | "stock"
  | "purchases"
  | "finance"
  | "reports"
  | "settings"
  | "customers"
  | "suppliers"
  | "create"
  | "newProduct"
  | "editProduct"
  | "importProducts"
  | "newPurchase";
type Tone = "green" | "orange" | "blue" | "stone";

type MobileToolbarTarget = "liveSale" | "orders" | "products" | "stock" | "more";
type MobileToolbarConfig = [MobileToolbarTarget, MobileToolbarTarget, MobileToolbarTarget];

const defaultMobileToolbar: MobileToolbarConfig = ["liveSale", "orders", "products"];
const mobileToolbarTargets: Record<MobileToolbarTarget, { label: string; icon: string }> = {
  liveSale: { label: "連線", icon: "🛍️" },
  orders: { label: "訂單", icon: "💰" },
  products: { label: "商品", icon: "📦" },
  stock: { label: "庫存", icon: "🧺" },
  more: { label: "更多", icon: "〰" },
};

function isMobileToolbarConfig(value: unknown): value is MobileToolbarConfig {
  return Array.isArray(value)
    && value.length === 3
    && value.every((target) => typeof target === "string" && target in mobileToolbarTargets);
}

const catalogViews = new Set<View>([
  "liveSale",
  "products",
  "product",
  "inventory",
  "stock",
  "purchases",
  "create",
  "newProduct",
  "editProduct",
  "importProducts",
  "newPurchase",
]);

type CurrentUser = {
  id: string;
  email: string;
  displayName: string;
  role: "admin" | "staff";
};

type ManagedUser = {
  id: string;
  email: string;
  display_name: string;
  role: "admin" | "staff";
  created_at: string;
};

type Product = {
  id: number | string;
  name: string;
  country: string;
  category: string;
  subcategory: string;
  specification: string;
  note: string;
  sku: string;
  cost: number;
  localPrice: number;
  staffPrice: number;
  retailPrice: number;
  available: number;
  reserved: number;
  incoming: number;
  preorder: number;
  sold: number;
  safety: number;
  tone: string;
  supplierId?: string | null;
  supplierName?: string;
};

type StoredProduct = {
  id: string;
  sku: string;
  name: string;
  country: string;
  category: string;
  subcategory: string;
  specification: string;
  note: string;
  cost: number;
  local_price: number;
  staff_price: number;
  retail_price: number;
  available_stock: number;
  reserved_stock: number;
  incoming_stock: number;
  preorder_stock?: number;
  sold_stock?: number;
  safety_stock: number;
  supplier_id: string | null;
  suppliers?: { name: string } | null;
};

type Customer = {
  id: string;
  name: string;
  line_name: string;
  customer_category: "員工" | "社群";
  preferred_delivery_method: "自取" | "賣貨便";
  phone: string;
  address: string;
  created_at: string;
  updated_at: string;
};

type Supplier = {
  id: string;
  name: string;
  country: string;
  transaction_method: string;
  moq: string;
  payment_method: "現金" | "轉帳" | "信用卡";
  created_at: string;
  updated_at: string;
};

type PurchaseOrderItem = {
  id: string;
  product_id: string | null;
  product_name: string;
  unit_cost: number;
  local_unit_cost: number;
  quantity: number;
  received_quantity: number;
};

type PurchaseOrder = {
  id: string;
  purchase_number: string;
  supplier_id: string | null;
  supplier_name: string;
  order_date: string | null;
  arrival_date: string | null;
  // 保留給已存在的採購單資料使用；新介面改顯示到貨時間。
  expected_arrival_date?: string | null;
  payment_terms: string;
  currency_code: string;
  shipping_fee: number;
  status: "草稿" | "已送出" | "部分收貨" | "待收貨" | "已完成" | "已取消";
  total: number;
  received_at: string | null;
  created_at: string;
  updated_at: string;
  purchase_order_items: PurchaseOrderItem[];
};

type InventoryAdjustment = {
  id: string;
  product_id: string;
  quantity_change: number;
  reason: string;
  note: string;
  performed_by: string;
  created_at: string;
  products: { name: string; sku: string } | null;
};

type ProductChangeLog = {
  id: string;
  change_note: string;
  changed_by: string;
  changes: { changedFields?: string[]; before?: Record<string, unknown>; after?: Record<string, unknown> };
  created_at: string;
};

type ReceiptCostEntry = {
  id: string;
  unit_cost: number;
  local_unit_cost: number;
  received_quantity: number;
  purchase_orders: {
    purchase_number: string;
    order_date: string | null;
    currency_code: string;
  } | null;
};

type GlobalSearchOrder = {
  id: string;
  order_number: string;
  order_date: string;
  status: string;
  customers: { name: string; line_name: string } | null;
  order_items: Array<{ product_name: string }>;
};

// 商品清單只顯示資料庫內建立或匯入的實際商品，不再混入預設示範資料。
const products: Array<Product & { id: number }> = [];
const blankProduct: Product = { id: "", name: "", country: "", category: "", subcategory: "", specification: "", note: "", sku: "", cost: 0, localPrice: 0, staffPrice: 0, retailPrice: 0, available: 0, reserved: 0, incoming: 0, preorder: 0, sold: 0, safety: 0, tone: "#E9E1D5" };

const productTones = ["#E9E1D5", "#DFE4E0", "#EADAD0", "#E6DCE3", "#DCE4E8"];
const toProduct = (record: StoredProduct): Product => ({
  id: record.id,
  name: record.name,
  country: record.country,
  category: record.category,
  subcategory: record.subcategory ?? "",
  specification: record.specification,
  note: record.note ?? "",
  sku: record.sku,
  cost: record.cost,
  localPrice: Number(record.local_price) || 0,
  staffPrice: record.staff_price,
  retailPrice: record.retail_price,
  available: record.available_stock,
  reserved: record.reserved_stock,
  incoming: record.incoming_stock,
  preorder: record.preorder_stock ?? 0,
  sold: record.sold_stock ?? 0,
  safety: record.safety_stock,
  tone: productTones[record.name.length % productTones.length],
  supplierId: record.supplier_id,
  supplierName: record.suppliers?.name ?? "",
});

const productSubcategoriesByCountry: Record<string, Record<string, string[]>> = {
  "韓國": {
    "棉被": ["涼感被", "四季被", "秒睡枕", "睡袋", "枕頭套"],
    "正版IP": ["三麗鷗", "吉伊卡哇", "寶可夢", "米飛兔", "PINGU", "地區限定", "其他"],
  },
  "日本": {
    "正版IP": ["三麗鷗", "吉伊卡哇", "寶可夢", "米菲", "任天堂"],
  },
};

const subcategoryOptionsFor = (country: string, category: string) => productSubcategoriesByCountry[country]?.[category] ?? [];
const taxonomyLabel = (product: Pick<Product, "country" | "category" | "subcategory">) => [product.country, product.category, product.subcategory].filter(Boolean).join(" · ");

type CustomCategory = { name: string };
type CustomSubcategory = { id: string; name: string };

function uniqueSubcategories(...groups: string[][]) {
  return Array.from(new Set(groups.flat().map((name) => name.trim()).filter(Boolean)));
}

function useProductCategoryOptions(country: string) {
  const [loaded, setLoaded] = useState<{ country: string; names: string[]; managed: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    if (!country) return;

    const load = async () => {
      try {
        const params = new URLSearchParams({ country });
        const response = await fetch(`/api/product-categories?${params.toString()}`, { cache: "no-store" });
        const result = await response.json();
        if (response.ok && active) {
          setLoaded({ country, managed: result.managed === true, names: (result.categories as CustomCategory[] ?? []).map((item) => item.name) });
        }
      } catch {
        // 預設分類仍可使用；自訂分類會在下次成功讀取時出現。
      }
    };

    void load();
    return () => { active = false; };
  }, [country]);

  const addCustomCategory = async (name: string) => {
    const response = await fetch("/api/product-categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ country, name }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message ?? "無法新增商品分類。");
    const savedName = typeof result.category?.name === "string" ? result.category.name : name.trim();
    setLoaded((current) => ({
      country, managed: current?.country === country && current.managed,
      names: uniqueSubcategories(current?.country === country ? current.names : [], [savedName]),
    }));
    return savedName;
  };

  const current = loaded?.country === country ? loaded : null;
  return { options: current?.managed ? current.names : uniqueSubcategories(productCategoriesByCountry[country] ?? [], current?.names ?? []), addCustomCategory };
}

function useProductSubcategoryOptions(country: string, category: string) {
  const [customSubcategories, setCustomSubcategories] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    if (!country || !category) {
      setCustomSubcategories([]);
      return () => { active = false; };
    }

    const load = async () => {
      try {
        const params = new URLSearchParams({ country, category });
        const response = await fetch(`/api/product-subcategories?${params.toString()}`);
        const result = await response.json();
        if (response.ok && active) {
          setCustomSubcategories((result.subcategories as CustomSubcategory[] ?? []).map((item) => item.name));
        }
      } catch {
        // 預設分類仍可使用；自訂分類會在下次成功讀取時出現。
      }
    };

    void load();
    return () => { active = false; };
  }, [country, category]);

  const addCustomSubcategory = async (name: string) => {
    const response = await fetch("/api/product-subcategories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ country, category, name }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message ?? "無法新增自訂子分類。");
    const savedName = typeof result.subcategory?.name === "string" ? result.subcategory.name : name.trim();
    setCustomSubcategories((current) => uniqueSubcategories(current, [savedName]));
    return savedName;
  };

  return {
    options: uniqueSubcategories(subcategoryOptionsFor(country, category), customSubcategories),
    addCustomSubcategory,
  };
}

const nav: { id: Exclude<View, "create" | "product">; label: string; no: string }[] = [
  { id: "dashboard", label: "營運總覽", no: "01" },
  { id: "orders", label: "訂單管理", no: "02" },
  { id: "customers", label: "客戶管理", no: "03" },
  { id: "products", label: "商品資料庫", no: "04" },
  { id: "inventory", label: "庫存管理", no: "05" },
  { id: "stock", label: "庫存總覽", no: "06" },
  { id: "purchases", label: "採購與供應商", no: "07" },
  { id: "finance", label: "收支管理", no: "08" },
  { id: "reports", label: "報表中心", no: "09" },
  { id: "settings", label: "系統設定", no: "10" },
];

const currency = (value: number) => `NT$ ${value.toLocaleString("zh-TW")}`;
const localCurrencyOptions = [
  { code: "KRW", label: "韓元 KRW" },
  { code: "JPY", label: "日圓 JPY" },
  { code: "CNY", label: "人民幣 CNY" },
  { code: "USD", label: "美元 USD" },
  { code: "TWD", label: "新台幣 TWD" },
];
const localCurrency = (value: number, code: string) => `${code} ${value.toLocaleString("zh-TW", { maximumFractionDigits: 2 })}`;
const localPriceSymbol = (country: string) => ({ 韓國: "₩", 日本: "¥", 大陸: "CN¥", 台灣: "NT$", 其他: "$" }[country] ?? "$");
const taipeiToday = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
};
const firstOrderNumberForDate = (date: string) => `${date.replaceAll("-", "")}001`;
const buttonClass = "inline-flex h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#292824]";
const statusClass: Record<Tone, string> = { green: "bg-[#E7F0E8] text-[#477154]", orange: "bg-[#FAECDD] text-[#A66932]", blue: "bg-[#E5EEF2] text-[#4B6D79]", stone: "bg-[#F3F1ED] text-[#68645C]" };

function Primary({ children, onClick, className = "", disabled = false, type = "button" }: { children: React.ReactNode; onClick?: () => void; className?: string; disabled?: boolean; type?: "button" | "submit" }) {
  return <button type={type} onClick={onClick} disabled={disabled} className={`${buttonClass} bg-[#292824] text-white hover:bg-[#46423D] disabled:cursor-not-allowed disabled:opacity-45 ${className}`}>{children}</button>;
}

function Secondary({ children, onClick, className = "", disabled = false, type = "button" }: { children: React.ReactNode; onClick?: () => void; className?: string; disabled?: boolean; type?: "button" | "submit" }) {
  return <button type={type} onClick={onClick} disabled={disabled} className={`${buttonClass} border border-[#E5E1DB] bg-white text-[#58544D] hover:bg-[#FCFBF9] disabled:cursor-not-allowed disabled:opacity-45 ${className}`}>{children}</button>;
}

function Pill({ children, tone = "stone" }: { children: React.ReactNode; tone?: Tone }) {
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusClass[tone]}`}>{children}</span>;
}

function ProductTile({ product, small = false }: { product: Product; small?: boolean }) {
  return <span aria-hidden="true" style={{ backgroundColor: product.tone }} className={`flex shrink-0 items-center justify-center rounded-xl p-1 text-[10px] font-black tracking-[.12em] text-[#6A6157] ${small ? "h-9 w-9" : "h-11 w-11"}`}>{product.category.slice(0, 2)}</span>;
}

function Header({ eyebrow, title, description, children }: { eyebrow: string; title: string; description: string; children?: React.ReactNode }) {
  return <div className="mb-7 flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div className="min-w-0"><p className="text-[11px] font-bold tracking-[.18em] text-[#A09A90]">{eyebrow}</p><h1 className="mt-2 break-words text-[24px] font-semibold leading-tight tracking-[-.045em] text-[#292824] sm:text-[33px]">{title}</h1><p className="mt-2 max-w-2xl break-words text-sm leading-6 text-[#7B766E]">{description}</p></div>{children && <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end [&>*]:min-w-[calc(50%-0.25rem)] [&>*]:flex-1 sm:[&>*]:min-w-0 sm:[&>*]:flex-none">{children}</div>}</div>;
}

function Metric({ label, value, note, accent = false }: { label: string; value: string; note: string; accent?: boolean }) {
  return <div className={`rounded-2xl border p-5 ${accent ? "border-[#D9E4DE] bg-[#EEF4EF]" : "border-[#E9E5DF] bg-white"}`}><p className="text-xs font-semibold tracking-wide text-[#807A72]">{label}</p><p className="mt-4 text-2xl font-semibold tracking-[-.05em] text-[#292824]">{value}</p><p className="mt-2 text-xs text-[#8B847A]">{note}</p></div>;
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-[#E9E5DF] bg-white ${className}`}>{children}</section>;
}

function Search({ placeholder = "搜尋商品、SKU、條碼或訂單", value, onChange }: { placeholder?: string; value?: string; onChange?: (value: string) => void }) {
  return <label className="flex h-11 w-full max-w-none flex-1 items-center gap-2 rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm text-[#928C84] sm:max-w-md"><span>⌕</span><input value={value} onChange={(event) => onChange?.(event.target.value)} className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-[#AAA39A]" placeholder={placeholder} /></label>;
}

function ProductCategoryPicker({ country, value, onChange, inputClass }: { country: string; value: string; onChange: (value: string) => void; inputClass: string }) {
  const { options, addCustomCategory } = useProductCategoryOptions(country);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const canChooseCountry = Boolean(country);

  const add = async () => {
    if (!newName.trim()) {
      setError("請填寫商品分類名稱。");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const savedName = await addCustomCategory(newName);
      onChange(savedName);
      setNewName("");
      setAdding(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法新增商品分類。");
    } finally {
      setSaving(false);
    }
  };

  return <label className="text-sm font-semibold text-[#58534C]">商品分類
    <select value={value} onChange={(event) => onChange(event.target.value)} disabled={!canChooseCountry} className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-50`}>
      <option value="">{canChooseCountry ? "請選擇商品分類" : "請先選擇國家"}</option>
      {options.map((option) => <option key={option}>{option}</option>)}
    </select>
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button type="button" disabled={!canChooseCountry || saving} onClick={() => { setAdding((current) => !current); setError(""); }} className="text-xs font-semibold text-[#5E7665] disabled:cursor-not-allowed disabled:opacity-45">{adding ? "取消新增" : `＋ 新增「${country || "此國家"}」商品分類`}</button>
    </div>
    {adding && <div className="mt-3 flex flex-col gap-2 sm:flex-row"><input value={newName} onChange={(event) => setNewName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void add(); } }} maxLength={60} placeholder="例如：家居用品" className="h-10 min-w-0 flex-1 rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none placeholder:text-[#AAA39A]" /><button type="button" disabled={saving} onClick={() => { void add(); }} className="h-10 rounded-xl bg-[#292824] px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45">{saving ? "新增中…" : "儲存商品分類"}</button></div>}
    {error && <small className="mt-2 block font-normal text-xs text-[#A35F37]">{error}</small>}
  </label>;
}

function ProductSubcategoryPicker({ country, category, value, onChange, inputClass }: { country: string; category: string; value: string; onChange: (value: string) => void; inputClass: string }) {
  const { options: savedOptions } = useProductSubcategoryOptions(country, category);
  const canChooseParent = Boolean(country && category);
  const options = uniqueSubcategories(savedOptions, value ? [value] : []);

  // 沒有對應子分類時，避免顯示一個無法操作的欄位；已有資料則仍保留供修改。
  if (!options.length && !value) return null;

  return <label className="col-span-2 text-sm font-semibold text-[#58534C]">商品子分類
    <select value={value} onChange={(event) => onChange(event.target.value)} disabled={!canChooseParent} className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-50`}>
      <option value="">{canChooseParent ? "請選擇商品子分類" : "請先選擇國家與商品分類"}</option>
      {options.map((option) => <option key={option}>{option}</option>)}
    </select>
  </label>;
}

function ProductSearchAdd({ products, onAdd, placeholder = "搜尋貨號、商品名稱或分類" }: { products: Product[]; onAdd: (product: Product) => void; placeholder?: string }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const keyword = query.trim().toLowerCase();
  const matches = useMemo(() => products.filter((product) => [product.sku, product.name, product.country, product.category, product.subcategory, product.specification].join(" ").toLowerCase().includes(keyword)), [products, keyword]);
  return <div className="relative min-w-0 flex-1"><label className="flex h-11 items-center gap-2 rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm text-[#928C84]">⌕<input value={query} onFocus={() => setOpen(true)} onChange={(event) => { setQuery(event.target.value); setOpen(true); }} className="min-w-0 flex-1 bg-transparent text-[#58534C] outline-none placeholder:text-[#AAA39A]" placeholder={placeholder} /></label>{open && <div className="absolute z-20 mt-2 max-h-80 w-full overflow-y-auto rounded-xl border border-[#E6E1DB] bg-white p-1 shadow-lg">{matches.length ? <><p className="px-3 pb-1 pt-2 text-[11px] font-semibold text-[#938D84]">顯示 {matches.length} 項可加入商品</p>{matches.map((product) => <button key={product.id} type="button" onClick={() => { onAdd(product); setQuery(""); setOpen(false); }} className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-3 text-left hover:bg-[#F8F6F2]"><span className="min-w-0"><b className="block truncate text-sm text-[#46413B]">{product.sku}｜{product.name}</b><small className="mt-1 block truncate text-xs text-[#8D877E]">{taxonomyLabel(product)}{product.specification ? ` · ${product.specification}` : ""}</small></span><span className="shrink-0 text-xs font-semibold text-[#5E7665]">加入商品</span></button>)}</> : <p className="px-3 py-4 text-sm text-[#8D877E]">找不到可加入的商品。</p>}</div>}</div>;
}

function LegacyDashboard({ go }: { go: (view: View) => void }) {
  const bars = [42, 65, 50, 76, 58, 92, 84];
  return <>
    <Header eyebrow="21 JULY 2026" title="營運總覽" description="早安，怡文。今天的訂單與庫存狀態都整理在這裡。"><Secondary onClick={() => go("stock")}>查看庫存總覽</Secondary><Primary onClick={() => go("create")}>＋ 建立訂單</Primary></Header>
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="今日已確認訂單" value="18 筆" note="較昨日 + 12.5%" accent /><Metric label="待處理訂單" value="06 筆" note="3 筆待確認，3 筆備貨中" /><Metric label="低庫存品項" value="04 項" note="立即查看補貨建議" /><Metric label="可售庫存總值" value="NT$ 186,400" note="以目前可售庫存估算" /></section>
    <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,.8fr)]"><Card className="p-5 sm:p-6"><div className="flex items-start justify-between"><div><h2 className="font-semibold text-[#292824]">訂單趨勢</h2><p className="mt-1 text-sm text-[#898379]">近 7 日已確認訂單</p></div><Pill>7 月 15 日 — 21 日</Pill></div><div className="mt-8 flex h-48 items-end justify-between gap-2 sm:gap-4">{bars.map((height, i) => <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-2"><span className={`w-full max-w-9 rounded-t-lg ${i === 6 ? "bg-[#738C7A]" : "bg-[#DDE7DF]"}`} style={{ height: `${height}%` }} /><small className="text-[10px] text-[#9B958C]">{15 + i}</small></div>)}</div><div className="mt-4 flex justify-between border-t border-[#F0EDE8] pt-4 text-xs text-[#7A756E]"><span>本週訂單</span><strong className="text-[#3F5F48]">124 筆 · +18.4%</strong></div></Card><Card className="p-5 sm:p-6"><div className="flex justify-between"><div><h2 className="font-semibold text-[#292824]">待處理事項</h2><p className="mt-1 text-sm text-[#898379]">今天優先完成的工作</p></div><button onClick={() => go("orders")} className="text-sm font-semibold text-[#5E7665]">查看全部</button></div><div className="mt-4 divide-y divide-[#F0EDE8]">{[["03", "筆訂單待確認", "確認後將立即扣除可售庫存", "orders"], ["04", "項商品庫存不足", "建議建立採購單補貨", "stock"], ["02", "張採購單待收貨", "預計今天到貨", "purchases"]].map(([number, title, note, target]) => <button key={title} onClick={() => go(target as View)} className="flex w-full items-center gap-3 py-4 text-left"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F1EC] text-xs font-bold text-[#625D55]">{number}</span><span className="min-w-0 flex-1"><b className="block text-sm text-[#48443E]">{title}</b><small className="block pt-1 text-xs text-[#958F86]">{note}</small></span><span className="text-[#AAA39A]">→</span></button>)}</div></Card></section>
    <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(300px,.8fr)]"><Card className="overflow-hidden"><div className="flex items-center justify-between px-5 py-5 sm:px-6"><div><h2 className="font-semibold text-[#292824]">近期訂單</h2><p className="mt-1 text-sm text-[#898379]">最新建立與處理中的訂單</p></div><button onClick={() => go("orders")} className="text-sm font-semibold text-[#5E7665]">訂單管理 →</button></div><div className="overflow-x-auto"><table className="w-full min-w-[590px] text-left"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">訂單編號</th><th className="px-3 py-3">客戶</th><th className="px-3 py-3">金額</th><th className="px-3 py-3">狀態</th><th className="px-6 py-3 text-right">時間</th></tr></thead><tbody className="divide-y divide-[#F0EDE8] text-sm">{[["#WB-260721-018", "林小安", "NT$ 2,520", "已確認", "green", "10:42"], ["#WB-260721-017", "陳語彤", "NT$ 1,180", "待確認", "orange", "10:18"], ["#WB-260721-016", "許惠晴", "NT$ 3,360", "備貨中", "blue", "09:56"]].map(([id, person, amount, status, tone, time]) => <tr key={id}><td className="px-6 py-4 font-semibold text-[#4A4640]">{id}</td><td className="px-3 py-4 text-[#6F6960]">{person}</td><td className="px-3 py-4 font-medium">{amount}</td><td className="px-3 py-4"><Pill tone={tone as Tone}>{status}</Pill></td><td className="px-6 py-4 text-right text-[#8D877E]">{time}</td></tr>)}</tbody></table></div></Card><Card className="p-5 sm:p-6"><div className="flex justify-between"><div><h2 className="font-semibold text-[#292824]">低庫存提醒</h2><p className="mt-1 text-sm text-[#898379]">低於安全庫存的商品</p></div><button onClick={() => go("stock")} className="text-sm font-semibold text-[#5E7665]">總覽 →</button></div><div className="mt-5 space-y-4">{products.slice(1, 4).map((product, i) => <div key={product.id} className="flex items-center gap-3"><ProductTile product={product} small /><div className="min-w-0 flex-1"><b className="block truncate text-sm text-[#4C4842]">{product.name}</b><small className="block pt-1 text-xs text-[#969087]">可售 {i === 0 ? 8 : i === 1 ? 6 : 10} · 安全庫存 {product.safety}</small></div><Pill tone="orange">需補貨</Pill></div>)}</div></Card></section>
  </>;
}

function LegacyOrders({ created, go }: { created: boolean; go: (view: View) => void }) {
  const rows = [ ...(created ? [["#WB-260721-019", "王思妤", "3 項", "NT$ 2,430", "已確認", "green", "剛剛"]] : []), ["#WB-260721-018", "林小安", "4 項", "NT$ 2,520", "已確認", "green", "10:42"], ["#WB-260721-017", "陳語彤", "2 項", "NT$ 1,180", "待確認", "orange", "10:18"], ["#WB-260721-016", "許惠晴", "5 項", "NT$ 3,360", "備貨中", "blue", "09:56"] ];
  return <><Header eyebrow="ORDERS" title="訂單管理" description="集中處理訂單確認、備貨、出貨與取消作業。"><Primary onClick={() => go("create")}>＋ 建立訂單</Primary></Header><Card className="overflow-hidden"><div className="flex flex-col gap-4 border-b border-[#F0EDE8] p-5 sm:p-6"><div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><Search placeholder="搜尋訂單編號、客戶姓名或商品" /><span className="text-xs text-[#807A71]">共 28 筆訂單</span></div><div className="flex gap-2 overflow-x-auto">{["全部狀態", "草稿", "待確認", "已確認", "備貨中", "已出庫", "已取消"].map((status, i) => <button key={status} className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${i === 0 ? "bg-[#292824] text-white" : "bg-[#F4F1ED] text-[#706A61]"}`}>{status}</button>)}</div></div><div className="overflow-x-auto"><table className="w-full min-w-[825px] text-left"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">訂單編號</th><th className="px-3 py-3">建立日期</th><th className="px-3 py-3">客戶</th><th className="px-3 py-3">商品</th><th className="px-3 py-3">金額</th><th className="px-3 py-3">付款</th><th className="px-3 py-3">訂單狀態</th><th className="px-6 py-3">庫存狀態</th></tr></thead><tbody className="divide-y divide-[#F0EDE8] text-sm">{rows.map(([id, person, item, amount, status, tone, time]) => <tr key={id} className="hover:bg-[#FCFBF9]"><td className="px-6 py-4 font-semibold text-[#4A4640]">{id}</td><td className="px-3 py-4 text-[#777168]">07.21 {time}</td><td className="px-3 py-4 text-[#5C574F]">{person}</td><td className="px-3 py-4">{item}</td><td className="px-3 py-4 font-medium">{amount}</td><td className="px-3 py-4"><Pill tone="green">已付款</Pill></td><td className="px-3 py-4"><Pill tone={tone as Tone}>{status}</Pill></td><td className="px-6 py-4"><Pill tone={status === "待確認" ? "stone" : "green"}>{status === "待確認" ? "尚未扣除" : "庫存已保留"}</Pill></td></tr>)}</tbody></table></div></Card></>;
}

function Products({ catalog, openProduct, openNewProduct, openImportProducts, deleteProduct }: { catalog: Product[]; openProduct: (product: Product) => void; openNewProduct: () => void; openImportProducts: () => void; deleteProduct: (product: Product) => Promise<void> }) {
  const [countryFilter, setCountryFilter] = useState("全部國家");
  const [categoryFilter, setCategoryFilter] = useState("全部商品種類");
  const [subcategoryFilter, setSubcategoryFilter] = useState("全部子分類");
  const [statusFilter, setStatusFilter] = useState("全部狀態");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategory, setNewCategory] = useState("");
  const [categorySaving, setCategorySaving] = useState(false);
  const [categoryError, setCategoryError] = useState("");
  const countries = Object.keys(productCategoriesByCountry);
  const canChooseCategory = countryFilter !== "全部國家";
  const selectedCountry = canChooseCategory ? countryFilter : "";
  const selectedCategory = categoryFilter === "全部商品種類" ? "" : categoryFilter;
  const { options: categoryOptions, addCustomCategory } = useProductCategoryOptions(selectedCountry);
  const { options: customSubcategoryOptions } = useProductSubcategoryOptions(selectedCountry, selectedCategory);
  const subcategoryOptions = canChooseCategory && selectedCategory ? customSubcategoryOptions : [];
  const canChooseSubcategory = subcategoryOptions.length > 0;
  const visibleProducts = catalog.filter((product) => {
    const isLowStock = product.available <= product.safety;
    const matchesQuery = !query.trim() || [product.name, product.sku, product.country, product.category, product.subcategory, product.specification].join(" ").toLowerCase().includes(query.trim().toLowerCase());
    return (countryFilter === "全部國家" || product.country === countryFilter)
      && (categoryFilter === "全部商品種類" || product.category === categoryFilter)
      && (subcategoryFilter === "全部子分類" || product.subcategory === subcategoryFilter)
      && (statusFilter === "全部狀態" || (statusFilter === "低庫存" ? isLowStock : !isLowStock))
      && matchesQuery;
  });
  const selectClass = "product-filter-select h-10 w-full rounded-xl border border-[#E5E1DB] bg-white px-2 text-xs font-semibold text-[#58544D] outline-none disabled:cursor-not-allowed disabled:bg-[#F4F1EC] disabled:text-[#AAA39A] sm:h-9 sm:px-3";
  const addCategoryToSelectedCountry = async () => {
    if (!newCategory.trim()) {
      setCategoryError("請填寫商品分類名稱。");
      return;
    }
    setCategorySaving(true);
    setCategoryError("");
    try {
      const savedName = await addCustomCategory(newCategory);
      setCategoryFilter(savedName);
      setSubcategoryFilter("全部子分類");
      setNewCategory("");
      setAddingCategory(false);
      setNotice(`已在「${selectedCountry}」新增商品分類「${savedName}」。`);
    } catch (reason) {
      setCategoryError(reason instanceof Error ? reason.message : "無法新增商品分類。");
    } finally {
      setCategorySaving(false);
    }
  };
  const removeProduct = async (product: Product) => {
    if (typeof product.id !== "string") {
      setError("示範商品無法刪除；只有已儲存到資料庫的商品可以刪除。");
      return;
    }
    if (!window.confirm(`確定要刪除「${product.name}」嗎？此動作無法復原。`)) return;
    setDeletingId(product.id);
    setError("");
    setNotice("");
    try {
      await deleteProduct(product);
      setNotice(`「${product.name}」已從商品資料庫刪除。`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法刪除商品。");
    } finally {
      setDeletingId("");
    }
  };

  return <>
    <Header eyebrow="PRODUCT CATALOG" title="商品資料庫" description="集中管理商品、規格、價格與庫存設定。"><Secondary onClick={openImportProducts}>匯入商品</Secondary><Primary onClick={openNewProduct}>＋ 新增商品</Primary></Header>
    {notice && <Card className="mb-5 border-[#D9E5DB] bg-[#EEF5EF] p-4 text-sm font-semibold text-[#45634C]">{notice}</Card>}
    {error && <Card className="mb-5 border-[#F0D6C2] bg-[#FFF7F0] p-4 text-sm font-semibold text-[#9B562A]">{error}</Card>}
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-[#F0EDE8] p-5 sm:p-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><Search value={query} onChange={setQuery} placeholder="搜尋商品名稱、商品編號或條碼" /><span className="text-xs text-[#807A71]">顯示 {visibleProducts.length} 項商品</span></div>
        <div className="grid w-full grid-cols-2 gap-2 min-[480px]:grid-cols-4 sm:max-w-[665px]">
          <select aria-label="國家篩選" value={countryFilter} onChange={(event) => { setCountryFilter(event.target.value); setCategoryFilter("全部商品種類"); setSubcategoryFilter("全部子分類"); setAddingCategory(false); setNewCategory(""); setCategoryError(""); }} className={selectClass}><option>全部國家</option>{countries.map((country) => <option key={country}>{country}</option>)}</select>
          <select aria-label="商品分類篩選" value={categoryFilter} disabled={!canChooseCategory} onChange={(event) => { setCategoryFilter(event.target.value); setSubcategoryFilter("全部子分類"); }} className={selectClass}><option value="全部商品種類">{canChooseCategory ? "全部商品分類" : "請先選擇國家"}</option>{categoryOptions.map((category) => <option key={category}>{category}</option>)}</select>
          <select aria-label="商品子分類篩選" value={subcategoryFilter} disabled={!canChooseSubcategory} onChange={(event) => setSubcategoryFilter(event.target.value)} className={selectClass}><option value="全部子分類">{canChooseSubcategory ? "全部子分類" : categoryFilter === "全部商品種類" ? "請先選擇商品分類" : "此分類沒有子分類"}</option>{subcategoryOptions.map((subcategory) => <option key={subcategory}>{subcategory}</option>)}</select>
          <select aria-label="商品狀態篩選" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={selectClass}><option>全部狀態</option><option>正常庫存</option><option>低庫存</option></select>
        </div>
        {selectedCountry && <div className="rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 py-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-xs font-semibold text-[#5D584F]">國家：{selectedCountry}</p><p className="mt-1 text-xs text-[#938D84]">可直接新增此國家使用的商品分類，新增後會立即出現在篩選與商品表單中。</p></div><button type="button" disabled={categorySaving} onClick={() => { setAddingCategory((current) => !current); setCategoryError(""); }} className="shrink-0 text-xs font-semibold text-[#5E7665] disabled:cursor-not-allowed disabled:opacity-45">{addingCategory ? "取消新增" : `＋ 新增「${selectedCountry}」商品分類`}</button></div>
          {addingCategory && <div className="mt-3 flex flex-col gap-2 sm:flex-row"><input aria-label="新增商品分類名稱" value={newCategory} onChange={(event) => setNewCategory(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void addCategoryToSelectedCountry(); } }} maxLength={60} placeholder="例如：家居用品" className="h-10 min-w-0 flex-1 rounded-xl border border-[#E6E1DB] bg-white px-3 text-sm outline-none placeholder:text-[#AAA39A]" /><button type="button" disabled={categorySaving} onClick={() => { void addCategoryToSelectedCountry(); }} className="h-10 rounded-xl bg-[#292824] px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45">{categorySaving ? "新增中…" : "儲存商品分類"}</button></div>}
          {categoryError && <p className="mt-2 text-xs font-semibold text-[#A35F37]">{categoryError}</p>}
        </div>}
      </div>
      <div className="divide-y divide-[#F0EDE8] md:hidden">{visibleProducts.length ? visibleProducts.map((product) => <article key={product.id} onClick={() => openProduct(product)} className="flex min-w-0 cursor-pointer items-center gap-x-2 px-3 py-2.5 hover:bg-[#FCFBF9]"><span className="w-[78px] shrink-0 truncate font-mono text-[10px] text-[#6E695F]">{product.sku}</span><span className="min-w-0 flex-1"><b className="block truncate text-sm font-extrabold text-[#403C36]">{product.name}</b>{product.specification && <small className="mt-0.5 block truncate text-[11px] text-[#938D84]">{product.specification}</small>}</span><b className="shrink-0 whitespace-nowrap text-sm text-[#403C36]">{currency(product.retailPrice)}</b><Pill tone={product.available <= product.safety ? "orange" : "green"}>{product.available <= product.safety ? "低庫存" : "已上架"}</Pill></article>) : <p className="px-5 py-10 text-center text-sm text-[#8D877E]">找不到符合條件的商品。</p>}</div>
      <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[990px] text-left"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">商品</th><th className="px-3 py-3">商品編號</th><th className="px-3 py-3">分類</th><th className="px-3 py-3">一般售價</th><th className="px-3 py-3">可售庫存</th><th className="px-3 py-3">狀態</th><th className="px-6 py-3 text-right">操作</th></tr></thead><tbody className="divide-y divide-[#F0EDE8] text-sm">{visibleProducts.length ? visibleProducts.map((product) => <tr key={product.id} className="hover:bg-[#FCFBF9]"><td className="px-6 py-4"><button onClick={() => openProduct(product)} className="text-left"><b className="block text-[#4A4640]">{product.name}</b><small className="block pt-1 text-xs text-[#938D84]">{product.specification}</small></button></td><td className="px-3 py-4 font-mono text-xs text-[#6E695F]">{product.sku}</td><td className="px-3 py-4 text-[#625D55]">{taxonomyLabel(product)}</td><td className="px-3 py-4 font-medium">{currency(product.retailPrice)}</td><td className={`px-3 py-4 font-semibold ${product.available <= product.safety ? "text-[#A66932]" : "text-[#476B51]"}`}>{product.available}</td><td className="px-3 py-4"><Pill tone={product.available <= product.safety ? "orange" : "green"}>{product.available <= product.safety ? "低庫存" : "已上架"}</Pill></td><td className="px-6 py-4"><div className="flex items-center justify-end gap-4"><button onClick={() => openProduct(product)} className="text-sm font-semibold text-[#5E7665]">查看商品</button>{typeof product.id === "string" && <button onClick={() => { void removeProduct(product); }} disabled={deletingId === product.id} className="text-sm font-semibold text-[#A35F37] disabled:cursor-not-allowed disabled:opacity-45">{deletingId === product.id ? "刪除中…" : "刪除"}</button>}</div></td></tr>) : <tr><td colSpan={7} className="px-6 py-10 text-center text-sm text-[#8D877E]">找不到符合條件的商品。</td></tr>}</tbody></table></div>
    </Card>
  </>;
}

const isKoreaLiveProductPeriod = () => {
  const date = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Taipei" });
  return date >= "2026-11-27" && date <= "2026-12-02";
};

function NewProduct({ back, onCreated, initialProduct }: { back: () => void; onCreated: (product: Product) => void; initialProduct?: Product | null }) {
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [country, setCountry] = useState(initialProduct?.country ?? "");
  const [category, setCategory] = useState(initialProduct?.category ?? "");
  const [subcategory, setSubcategory] = useState(initialProduct?.subcategory ?? "");
  const [form, setForm] = useState({ sku: initialProduct?.sku ? `${initialProduct.sku}-COPY` : "", name: initialProduct?.name ?? "", specification: initialProduct?.specification ?? "", note: initialProduct?.note ?? "", cost: String(initialProduct?.cost ?? 0), localPrice: String(initialProduct?.localPrice ?? 0), staffPrice: String(initialProduct?.staffPrice ?? 0), retailPrice: String(initialProduct?.retailPrice ?? 0), availableStock: String(initialProduct?.available ?? 0), safetyStock: String(initialProduct?.safety ?? 0) });
  const inputClass = "mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none placeholder:text-[#AAA39A]";
  const updateForm = (field: keyof typeof form, value: string) => setForm((previous) => ({ ...previous, [field]: value }));
  const countryCurrencySymbol = localPriceSymbol(country);
  useEffect(() => {
    if (!initialProduct && isKoreaLiveProductPeriod()) setCountry("韓國");
  }, [initialProduct]);
  const saveProduct = async () => {
    setSaving(true);
    setSaveError("");

    try {
      const response = await fetch("/api/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, country, category, subcategory }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? result.message ?? "無法儲存商品。");
      if (!result.product) throw new Error("商品已送出但未取得建立結果，請重新整理商品資料庫確認。");
      onCreated(toProduct(result.product as StoredProduct));
      // 成功建立後直接回到清單，方便接續建立或查看剛新增的商品。
      back();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "無法儲存商品。");
    } finally {
      setSaving(false);
    }
  };

  return <>
    <Header eyebrow={initialProduct ? "DUPLICATE PRODUCT" : "NEW PRODUCT"} title={initialProduct ? "複製商品" : "新增商品"} description={initialProduct ? "已帶入原商品資料；請確認商品編號與內容後儲存。" : "建立商品基本資料、售價與初始庫存。"}><Secondary onClick={back}>← 返回商品資料庫</Secondary></Header>
    {saveError && <Card className="mb-5 border-[#F0D6C2] bg-[#FFF7F0] p-5"><b className="block text-[#965723]">商品尚未儲存</b><small className="mt-1 block text-sm text-[#A36B3C]">{saveError}</small></Card>}
    <Card className="mx-auto max-w-4xl p-5 sm:p-6">
      <p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PRODUCT FORM</p>
      <h2 className="mt-1 text-lg font-semibold">商品資料</h2>
      <p className="mt-2 text-sm text-[#807A72]">標示 <b className="text-[#A35F37]">*</b> 的欄位為必填。</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-[#58534C]"><span aria-hidden="true" className="mr-0.5 text-[#A35F37]">*</span>商品編號<input required value={form.sku} onChange={(event) => updateForm("sku", event.target.value)} placeholder="例如：KB-174-CR" className={inputClass} /></label>
        <label className="text-sm font-semibold text-[#58534C]"><span aria-hidden="true" className="mr-0.5 text-[#A35F37]">*</span>商品名稱<input required value={form.name} onChange={(event) => updateForm("name", event.target.value)} placeholder="例如：雲朵感純棉四季被" className={inputClass} /></label>
        <label className="text-sm font-semibold text-[#58534C]"><span aria-hidden="true" className="mr-0.5 text-[#A35F37]">*</span>國家<select required value={country} onChange={(event) => { setCountry(event.target.value); setCategory(""); setSubcategory(""); }} className={inputClass}><option value="">請選擇國家</option><option>韓國</option><option>日本</option><option>大陸</option><option>台灣</option><option>其他</option></select>{!initialProduct && isKoreaLiveProductPeriod() && <small className="mt-2 block font-normal text-xs text-[#5E7665]">韓國連線期間（11/27–12/2）已預設為韓國。</small>}</label>
        <ProductCategoryPicker country={country} value={category} onChange={(value) => { setCategory(value); setSubcategory(""); }} inputClass={inputClass} />
        <ProductSubcategoryPicker country={country} category={category} value={subcategory} onChange={setSubcategory} inputClass={inputClass} />
        <label className="sm:col-span-2 text-sm font-semibold text-[#58534C]">商品規格<input value={form.specification} onChange={(event) => updateForm("specification", event.target.value)} placeholder="例如：奶油白／單人" className={inputClass} /></label>
        <label className="text-sm font-semibold text-[#58534C]">最新成本<input type="number" min="0" value={form.cost} onChange={(event) => updateForm("cost", event.target.value)} className={inputClass} /></label>
        <label className="text-sm font-semibold text-[#58534C]"><span aria-hidden="true" className="mr-0.5 text-[#A35F37]">*</span>當地價格<div className="relative mt-2"><span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-bold text-[#635D55]">{countryCurrencySymbol}</span><input required type="number" min="0" step="0.01" value={form.localPrice} onChange={(event) => updateForm("localPrice", event.target.value)} className={`h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 ${countryCurrencySymbol.length > 1 ? "pl-12" : "pl-8"} text-sm font-normal outline-none`} /></div></label>
        <label className="text-sm font-semibold text-[#58534C]">員工價<input type="number" min="0" value={form.staffPrice} onChange={(event) => updateForm("staffPrice", event.target.value)} className={inputClass} /></label>
        <label className="text-sm font-semibold text-[#58534C]">一般售價<input type="number" min="0" value={form.retailPrice} onChange={(event) => updateForm("retailPrice", event.target.value)} className={inputClass} /></label>
        <label className="text-sm font-semibold text-[#58534C]">可售庫存<input type="number" min="0" value={form.availableStock} onChange={(event) => updateForm("availableStock", event.target.value)} className={inputClass} /></label>
        <label className="text-sm font-semibold text-[#58534C]">安全庫存<input type="number" min="0" value={form.safetyStock} onChange={(event) => updateForm("safetyStock", event.target.value)} className={inputClass} /></label>
        <label className="sm:col-span-2 text-sm font-semibold text-[#58534C]">備註<textarea value={form.note} onChange={(event) => updateForm("note", event.target.value)} placeholder="例如：限定款、預購商品或採購注意事項" className="mt-2 min-h-24 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] p-3 text-sm font-normal outline-none placeholder:text-[#AAA39A]" /></label>
      </div>
      <p className="mt-5 rounded-xl bg-[#F8F6F2] p-4 text-xs leading-5 text-[#746D63]">建立後可從商品頁面持續調整價格與庫存；當地價格會獨立保存，不影響台幣最新成本與售價。</p>
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Secondary onClick={back} disabled={saving}>取消新增</Secondary><Primary onClick={saveProduct} disabled={saving}>{saving ? "儲存中…" : "儲存商品"}</Primary></div>
    </Card>
  </>;
}

type ImportRow = {
  sku: string;
  name: string;
  country: string;
  category: string;
  subcategory: string;
  specification: string;
  note: string;
  cost: string;
  localPrice: string;
  staffPrice: string;
  retailPrice: string;
  availableStock: string;
  safetyStock: string;
};

const importTemplateHeaders = ["商品編號", "商品名稱", "國家", "商品分類", "商品子分類", "商品規格", "備註", "最新成本", "當地價格", "員工價", "一般售價", "可售庫存", "安全庫存"];
const importHeaderKeys: Record<string, keyof ImportRow> = {
  "商品編號": "sku", sku: "sku",
  "商品名稱": "name", name: "name",
  "國家": "country", country: "country",
  "商品分類": "category", "商品種類": "category", category: "category",
  "商品子分類": "subcategory", "子分類": "subcategory", subcategory: "subcategory",
  "商品規格": "specification", specification: "specification",
  "備註": "note", note: "note",
  "最新成本": "cost", "商品成本": "cost", cost: "cost",
  "當地價格": "localPrice", "當地成本": "localPrice", localprice: "localPrice",
  "員工價": "staffPrice", staffprice: "staffPrice",
  "一般售價": "retailPrice", retailprice: "retailPrice",
  "可售庫存": "availableStock", availablestock: "availableStock",
  "安全庫存": "safetyStock", safetystock: "safetyStock",
};

function parseCsvLine(line: string) {
  const cells: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"' && line[index + 1] === '"') { value += '"'; index += 1; }
    else if (character === '"') quoted = !quoted;
    else if (character === "," && !quoted) { cells.push(value.trim()); value = ""; }
    else value += character;
  }
  cells.push(value.trim());
  return cells;
}

function ImportProducts({ back, onImported }: { back: () => void; onImported: (products: Product[]) => void }) {
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [importing, setImporting] = useState(false);

  const downloadTemplate = () => {
    const sample = ["KR-001", "範例韓國商品", "韓國", "棉被", "四季被", "粉色／單入", "夏季限定", "200", "5000", "300", "450", "10", "3"];
    const csv = `\uFEFF${importTemplateHeaders.join(",")}\n${sample.join(",")}\n`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "wobuy174_商品匯入範本.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const readFile = async (file?: File) => {
    if (!file) return;
    setError("");
    setNotice("");
    const content = (await file.text()).replace(/^\uFEFF/, "");
    const lines = content.split(/\r?\n/).filter((line) => line.trim());
    const headers = parseCsvLine(lines[0] ?? "").map((header) => header.trim());
    const keys = headers.map((header) => importHeaderKeys[header] ?? importHeaderKeys[header.toLowerCase()]);
    if (!keys.includes("sku") || !keys.includes("name") || !keys.includes("country") || !keys.includes("category")) {
      setError("欄位不完整。請使用下載的 CSV 範本，或至少包含商品編號、商品名稱、國家、商品種類。");
      setRows([]);
      return;
    }
    const importedRows = lines.slice(1).map((line) => {
      const values = parseCsvLine(line);
      const row: ImportRow = { sku: "", name: "", country: "", category: "", subcategory: "", specification: "", note: "", cost: "0", localPrice: "0", staffPrice: "0", retailPrice: "0", availableStock: "0", safetyStock: "0" };
      keys.forEach((key, index) => { if (key) row[key] = values[index] ?? ""; });
      return row;
    }).filter((row) => row.sku || row.name);
    if (!importedRows.length) {
      setError("檔案中沒有可匯入的商品資料。");
      return;
    }
    setRows(importedRows);
    setFileName(file.name);
  };

  const importProducts = async () => {
    if (!rows.length) return;
    setImporting(true);
    setError("");
    setNotice("");
    const imported: Product[] = [];
    const failed: string[] = [];
    for (const row of rows) {
      try {
        const response = await fetch("/api/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(row) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? result.error ?? "無法儲存。");
        if (result.product) imported.push(toProduct(result.product as StoredProduct));
      } catch (reason) {
        failed.push(`${row.sku || row.name}：${reason instanceof Error ? reason.message : "無法儲存"}`);
      }
    }
    if (imported.length) onImported(imported);
    if (failed.length) setError(`已匯入 ${imported.length} 筆；${failed.length} 筆未完成。${failed.slice(0, 2).join("　")}`);
    else if (imported.length) {
      // 全部匯入成功時直接回到商品資料庫；部分失敗則停留頁面顯示問題資料。
      back();
    }
    setImporting(false);
  };

  return <>
    <Header eyebrow="PRODUCT IMPORT" title="匯入商品" description="上傳 CSV 檔案後，系統會逐筆建立商品資料與初始庫存。"><Secondary onClick={back}>← 返回商品資料庫</Secondary></Header>
    {notice && <Card className="mb-5 border-[#D9E5DB] bg-[#EEF5EF] p-5"><b className="block text-[#34563D]">匯入完成</b><p className="mt-1 text-sm text-[#57735D]">{notice}</p></Card>}
    {error && <Card className="mb-5 border-[#F0D6C2] bg-[#FFF7F0] p-5"><b className="block text-[#965723]">請確認匯入資料</b><p className="mt-1 text-sm leading-6 text-[#A36B3C]">{error}</p></Card>}
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
      <Card className="p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">CSV FILE</p><h2 className="mt-1 text-xl font-semibold">選擇商品檔案</h2><p className="mt-2 text-sm leading-6 text-[#807A72]">支援 CSV 格式。建議先下載範本，填寫完再上傳；商品編號不可重複。</p><div className="mt-6 rounded-2xl border border-dashed border-[#D9D4CC] bg-[#FCFBF9] p-6 text-center"><p className="text-sm font-semibold text-[#58534C]">{fileName || "尚未選擇檔案"}</p><p className="mt-1 text-xs text-[#918A81]">請上傳 .csv 檔案</p><label className={`${buttonClass} mt-5 cursor-pointer border border-[#E5E1DB] bg-white text-[#58544D] hover:bg-[#F8F6F2]`}><input className="sr-only" type="file" accept=".csv,text/csv" onChange={(event) => { void readFile(event.target.files?.[0]); }} />選擇 CSV 檔案</label></div>{rows.length > 0 && <div className="mt-6 overflow-x-auto rounded-xl border border-[#ECE8E2]"><table className="w-full min-w-[680px] text-left text-sm"><thead className="bg-[#FBFAF8] text-[11px] font-semibold text-[#928C83]"><tr><th className="px-4 py-3">商品編號</th><th className="px-3 py-3">商品名稱</th><th className="px-3 py-3">國家／分類</th><th className="px-3 py-3">一般售價</th><th className="px-4 py-3">可售庫存</th></tr></thead><tbody className="divide-y divide-[#F0EDE8]">{rows.slice(0, 8).map((row, index) => <tr key={`${row.sku}-${index}`}><td className="px-4 py-3 font-mono text-xs">{row.sku}</td><td className="px-3 py-3 font-semibold">{row.name}</td><td className="px-3 py-3 text-[#706A61]">{[row.country, row.category, row.subcategory].filter(Boolean).join(" · ")}</td><td className="px-3 py-3">{currency(Number(row.retailPrice) || 0)}</td><td className="px-4 py-3">{row.availableStock || 0}</td></tr>)}</tbody></table>{rows.length > 8 && <p className="border-t border-[#F0EDE8] px-4 py-3 text-xs text-[#8B847A]">另有 {rows.length - 8} 筆商品將一併匯入。</p>}</div>}</Card>
      <aside className="h-fit space-y-5 xl:sticky xl:top-6"><Card className="p-5"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">IMPORT GUIDE</p><h2 className="mt-1 text-lg font-semibold">匯入說明</h2><ol className="mt-4 space-y-3 text-sm leading-6 text-[#756F66]"><li>1. 下載 CSV 範本。</li><li>2. 填寫商品資料並保留第一列欄位名稱。</li><li>3. 選擇 CSV 檔案後確認預覽。</li><li>4. 按下匯入商品，完成後至商品資料庫查看。</li></ol><Secondary onClick={downloadTemplate} className="mt-5 w-full">下載 CSV 範本</Secondary></Card><Card className="p-5"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">READY TO IMPORT</p><h2 className="mt-1 text-lg font-semibold">待匯入商品</h2><p className="mt-3 text-3xl font-semibold tracking-[-.05em]">{rows.length} <span className="text-base text-[#847E75]">筆</span></p><Primary onClick={() => { void importProducts(); }} disabled={!rows.length || importing} className="mt-5 w-full">{importing ? "匯入中…" : "確認匯入商品"}</Primary></Card></aside>
    </div>
  </>;
}

function CustomerManagement() {
  const emptyForm = { name: "", lineName: "", customerCategory: "社群", preferredDeliveryMethod: "自取", phone: "", address: "" };
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [query, setQuery] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const listScroll = useRef(0);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadCustomers = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/customers");
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法讀取客戶資料。");
      setCustomers(result.customers ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法讀取客戶資料。");
    } finally { setLoading(false); }
  };

  useEffect(() => { void loadCustomers(); }, []);

  const openNew = () => { setEditing(null); setForm(emptyForm); setError(""); setNotice(""); setShowForm(true); };
  const openDetails = (customer: Customer) => {
    if (saving) return;
    listScroll.current = window.scrollY;
    setDetailId(customer.id);
    setShowForm(false);
    setEditing(null);
    setError("");
    setNotice("");
    window.scrollTo(0, 0);
  };
  const backToList = () => {
    setDetailId(null);
    setShowForm(false);
    setEditing(null);
    setError("");
    requestAnimationFrame(() => window.scrollTo(0, listScroll.current));
  };
  const openEdit = (customer: Customer) => { setEditing(customer); setForm({ name: customer.name, lineName: customer.line_name, customerCategory: customer.customer_category || "社群", preferredDeliveryMethod: customer.preferred_delivery_method || "自取", phone: customer.phone, address: customer.address }); setError(""); setNotice(""); setShowForm(true); };
  const updateForm = (field: keyof typeof emptyForm, value: string) => setForm((previous) => ({ ...previous, [field]: value }));
  const saveCustomer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/customers", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editing ? { ...form, id: editing.id } : form) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法儲存客戶資料。");
      setCustomers((previous) => editing ? previous.map((customer) => customer.id === result.customer.id ? result.customer : customer) : [result.customer, ...previous]);
      setNotice(editing ? "客戶資料已更新。" : "客戶資料已建立。" );
      setShowForm(false);
      setEditing(null);
      setForm(emptyForm);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "無法儲存客戶資料。"); }
    finally { setSaving(false); }
  };
  const removeCustomer = async (customer: Customer) => {
    if (removing || !window.confirm(`確定要刪除「${customer.name}」的客戶資料嗎？`)) return;
    setRemoving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/customers?id=${encodeURIComponent(customer.id)}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法刪除客戶資料。");
      setCustomers((previous) => previous.filter((item) => item.id !== customer.id));
      backToList();
      setNotice("客戶資料已刪除。");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "無法刪除客戶資料。"); }
    finally { setRemoving(false); }
  };
  const detail = customers.find((customer) => customer.id === detailId);
  const visibleCustomers = customers.filter((customer) => [customer.name, customer.line_name, customer.customer_category, customer.preferred_delivery_method, customer.phone, customer.address].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const inputClass = "mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none placeholder:text-[#AAA39A]";
  const categoryBadge = (category: Customer["customer_category"]) => <span className={`inline-flex shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${category === "員工" ? "bg-[#E8F0FF] text-[#456992]" : "bg-[#EAF5ED] text-[#456A4D]"}`}>{category || "社群"}</span>;

  return <>
    {detail ? (
      <Header eyebrow="CUSTOMER DETAIL" title={detail.name} description="客戶詳細資料">
        <Secondary onClick={backToList} disabled={saving || removing}>返回客戶管理</Secondary>
        {!showForm && <>
          <Secondary onClick={() => openEdit(detail)} disabled={removing}>編輯客戶</Secondary>
          <Secondary onClick={() => void removeCustomer(detail)} disabled={removing} className="border-[#F0D6C2] text-[#A35F37]">{removing ? "刪除中…" : "刪除客戶"}</Secondary>
        </>}
      </Header>
    ) : <Header eyebrow="CUSTOMERS" title="客戶管理" description="點一下客戶所在的列，即可查看詳細資料。"><Primary onClick={openNew} disabled={saving}>＋ 新增客戶</Primary></Header>}
    {notice && <Card className="mb-5 border-[#D9E5DB] bg-[#EEF5EF] p-4 text-sm font-semibold text-[#45634C]">{notice}</Card>}
    {error && <Card className="mb-5 border-[#F0D6C2] bg-[#FFF7F0] p-4 text-sm font-semibold text-[#9B562A]">{error}</Card>}
    {showForm && <Card className="mb-5 p-5 sm:p-6"><div className="flex items-center justify-between gap-4"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">CUSTOMER FORM</p><h2 className="mt-1 text-xl font-semibold">{editing ? "編輯客戶" : "新增客戶"}</h2></div><button aria-label="關閉客戶表單" onClick={() => setShowForm(false)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7E2DB] text-lg text-[#777168]">×</button></div><form onSubmit={saveCustomer} className="mt-5"><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold text-[#58534C]">客戶姓名<input required value={form.name} onChange={(event) => updateForm("name", event.target.value)} placeholder="例如：王思妤" className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">LINE@名稱<input value={form.lineName} onChange={(event) => updateForm("lineName", event.target.value)} placeholder="例如：@szu.yi" className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">類別<select value={form.customerCategory} onChange={(event) => updateForm("customerCategory", event.target.value)} className={inputClass}><option>員工</option><option>社群</option></select></label><label className="text-sm font-semibold text-[#58534C]">常用交易方式<select value={form.preferredDeliveryMethod} onChange={(event) => updateForm("preferredDeliveryMethod", event.target.value)} className={inputClass}><option>自取</option><option>賣貨便</option></select></label><label className="text-sm font-semibold text-[#58534C]">電話<input value={form.phone} onChange={(event) => updateForm("phone", event.target.value)} placeholder="例如：0912-456-789" className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">地址／取貨門市<input value={form.address} onChange={(event) => updateForm("address", event.target.value)} placeholder="例如：台南市中西區府前路一段 120 號／永康門市" className={inputClass} /></label></div><div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Secondary onClick={() => setShowForm(false)}>取消</Secondary><Primary type="submit" disabled={saving}>{saving ? "儲存中…" : "儲存客戶"}</Primary></div></form></Card>}
    {detail ? (!showForm && <Card className="p-5 sm:p-6">
      <h2 className="text-lg font-semibold">客戶資料</h2>
      <dl className="mt-4 grid grid-cols-2 gap-4 text-sm sm:gap-5">
        <div><dt className="mb-1 text-[#706A61]">類別</dt><dd>{categoryBadge(detail.customer_category)}</dd></div>
        <div><dt className="mb-1 text-[#706A61]">常用交易方式</dt><dd className="font-semibold">{detail.preferred_delivery_method || "自取"}</dd></div>
        <div className="min-w-0"><dt className="mb-1 text-[#706A61]">客戶姓名</dt><dd className="font-semibold [overflow-wrap:anywhere]">{detail.name}</dd></div>
        <div className="min-w-0"><dt className="mb-1 text-[#706A61]">LINE@名稱</dt><dd className="font-semibold [overflow-wrap:anywhere]">{detail.line_name || "—"}</dd></div>
        <div><dt className="mb-1 text-[#706A61]">電話</dt><dd className="break-words font-semibold">{detail.phone || "—"}</dd></div>
        <div className="col-span-2 min-w-0 sm:col-span-1"><dt className="mb-1 text-[#706A61]">地址／取貨門市</dt><dd className="whitespace-pre-wrap break-words font-semibold">{detail.address || "—"}</dd></div>
      </dl>
    </Card>) : <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-[#F0EDE8] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <Search value={query} onChange={setQuery} placeholder="搜尋客戶、LINE@、類別、方式、電話或門市" />
        <span className="text-xs text-[#807A71]">共 {customers.length} 位客戶</span>
      </div>
      <div className="divide-y divide-[#F0EDE8] md:hidden">{loading ? <p className="px-5 py-10 text-center text-sm text-[#8D877E]">載入客戶資料中…</p> : visibleCustomers.length ? visibleCustomers.map((customer) => (
        <button key={customer.id} type="button" aria-label={`查看 ${customer.name} 的客戶資料`} disabled={saving} onClick={() => openDetails(customer)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[#FCFBF9] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#5E7665]">
          {categoryBadge(customer.customer_category)}
          <span className="min-w-0 flex-1"><b className="block truncate text-base text-[#4A4640]">{customer.name}</b><small className="mt-0.5 block truncate text-xs text-[#807A72]">LINE@：{customer.line_name || "—"}</small></span>
          <span aria-hidden="true" className="text-lg text-[#5E7665]">›</span>
        </button>
      )) : <p className="px-5 py-10 text-center text-sm text-[#8D877E]">{query.trim() ? "找不到符合的客戶。" : "尚無客戶資料。請按「新增客戶」建立第一位客戶。"}</p>}</div>
      <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[650px] text-left">
        <thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">類別</th><th className="px-3 py-3">客戶姓名</th><th className="px-3 py-3">LINE@名稱</th><th className="whitespace-nowrap px-3 py-3">常用交易方式</th><th className="px-3 py-3">電話</th><th className="px-3 py-3">地址／取貨門市</th></tr></thead>
        <tbody className="divide-y divide-[#F0EDE8] text-sm">{loading ? <tr><td colSpan={6} className="px-6 py-10 text-center text-[#8D877E]">載入客戶資料中…</td></tr> : visibleCustomers.length ? visibleCustomers.map((customer) => (
          <tr key={customer.id} onClick={() => openDetails(customer)} className="cursor-pointer hover:bg-[#FCFBF9] focus-within:bg-[#FCFBF9]">
            <td className="px-6 py-4">{categoryBadge(customer.customer_category)}</td>
            <td className="px-3 py-4"><button type="button" aria-label={`查看 ${customer.name} 的客戶資料`} disabled={saving} onClick={(event) => { event.stopPropagation(); openDetails(customer); }} className="text-left font-semibold text-[#45634C] hover:underline focus-visible:underline [overflow-wrap:anywhere]">{customer.name}</button></td>
            <td className="px-3 py-4 text-[#625D55] [overflow-wrap:anywhere]">{customer.line_name || "—"}</td>
            <td className="px-3 py-4 text-[#625D55]">{customer.preferred_delivery_method || "自取"}</td>
            <td className="whitespace-nowrap px-3 py-4 text-[#625D55]">{customer.phone || "—"}</td>
            <td className="px-3 py-4 text-[#625D55] [overflow-wrap:anywhere]">{customer.address || "—"}</td>
          </tr>
        )) : <tr><td colSpan={6} className="px-6 py-10 text-center text-[#8D877E]">{query.trim() ? "找不到符合的客戶。" : "尚無客戶資料。請按「新增客戶」建立第一位客戶。"}</td></tr>}</tbody>
      </table></div>
    </Card>}
  </>;
}

function SupplierManagement() {
  const emptyForm = { name: "", country: "", transactionMethod: "", moq: "", paymentMethod: "轉帳" };
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [query, setQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const loadSuppliers = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/suppliers");
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法讀取供應商資料。");
      setSuppliers(result.suppliers ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法讀取供應商資料。");
    } finally { setLoading(false); }
  };

  useEffect(() => { void loadSuppliers(); }, []);

  const openNew = () => { setEditing(null); setForm(emptyForm); setError(""); setNotice(""); setShowForm(true); };
  const openEdit = (supplier: Supplier) => { setEditing(supplier); setForm({ name: supplier.name, country: supplier.country, transactionMethod: supplier.transaction_method, moq: supplier.moq, paymentMethod: supplier.payment_method }); setError(""); setNotice(""); setShowForm(true); };
  const updateForm = (field: keyof typeof emptyForm, value: string) => setForm((previous) => ({ ...previous, [field]: value }));
  const saveSupplier = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/suppliers", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editing ? { ...form, id: editing.id } : form) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法儲存供應商資料。");
      setSuppliers((previous) => editing ? previous.map((supplier) => supplier.id === result.supplier.id ? result.supplier : supplier) : [result.supplier, ...previous]);
      setNotice(editing ? "供應商資料已更新。" : "供應商資料已建立。");
      setShowForm(false);
      setEditing(null);
      setForm(emptyForm);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "無法儲存供應商資料。"); }
    finally { setSaving(false); }
  };
  const removeSupplier = async (supplier: Supplier) => {
    if (!window.confirm(`確定要刪除「${supplier.name}」的供應商資料嗎？`)) return;
    setError("");
    try {
      const response = await fetch(`/api/suppliers?id=${encodeURIComponent(supplier.id)}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法刪除供應商資料。");
      setSuppliers((previous) => previous.filter((item) => item.id !== supplier.id));
      setNotice("供應商資料已刪除。");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "無法刪除供應商資料。"); }
  };
  const visibleSuppliers = suppliers.filter((supplier) => [supplier.name, supplier.country, supplier.transaction_method, supplier.moq, supplier.payment_method].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const inputClass = "mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none placeholder:text-[#AAA39A]";
  const formatDate = (value: string) => new Intl.DateTimeFormat("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));

  return <>
    <Header eyebrow="SUPPLIERS" title="供應商管理" description="集中管理供應商資料、交易條件與最低訂購量。"><Primary onClick={openNew}>＋ 新增供應商</Primary></Header>
    {notice && <Card className="mb-5 border-[#D9E5DB] bg-[#EEF5EF] p-4 text-sm font-semibold text-[#45634C]">{notice}</Card>}
    {error && <Card className="mb-5 border-[#F0D6C2] bg-[#FFF7F0] p-4 text-sm font-semibold text-[#9B562A]">{error}</Card>}
    {showForm && <Card className="mb-5 p-5 sm:p-6"><div className="flex items-center justify-between gap-4"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">SUPPLIER FORM</p><h2 className="mt-1 text-xl font-semibold">{editing ? "編輯供應商" : "新增供應商"}</h2></div><button aria-label="關閉供應商表單" onClick={() => setShowForm(false)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7E2DB] text-lg text-[#777168]">×</button></div><form onSubmit={saveSupplier} className="mt-5"><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold text-[#58534C]">供應商名稱<input required value={form.name} onChange={(event) => updateForm("name", event.target.value)} placeholder="例如：Seoul Daily" className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">國家<input required value={form.country} onChange={(event) => updateForm("country", event.target.value)} placeholder="例如：韓國" className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">交易方式<input value={form.transactionMethod} onChange={(event) => updateForm("transactionMethod", event.target.value)} placeholder="例如：批發、代購、現貨採購" className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">MOQ<input value={form.moq} onChange={(event) => updateForm("moq", event.target.value)} placeholder="例如：10 件／NT$ 5,000" className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">付款方式<select value={form.paymentMethod} onChange={(event) => updateForm("paymentMethod", event.target.value)} className={inputClass}><option>現金</option><option>轉帳</option><option>信用卡</option></select></label></div><div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Secondary onClick={() => setShowForm(false)}>取消</Secondary><Primary type="submit" disabled={saving}>{saving ? "儲存中…" : "儲存供應商"}</Primary></div></form></Card>}
    <Card className="overflow-hidden"><div className="flex flex-col gap-3 border-b border-[#F0EDE8] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"><Search value={query} onChange={setQuery} placeholder="搜尋供應商名稱、國家或交易方式" /><span className="text-xs text-[#807A71]">共 {suppliers.length} 家供應商</span></div><div className="divide-y divide-[#F0EDE8] md:hidden">{loading ? <p className="px-5 py-10 text-center text-sm text-[#8D877E]">載入供應商資料中…</p> : visibleSuppliers.length ? visibleSuppliers.map((supplier) => <article key={supplier.id} className="p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><b className="block truncate text-base text-[#4A4640]">{supplier.name}</b><p className="mt-1 text-xs text-[#807A72]">{supplier.country} · 建立於 {formatDate(supplier.created_at)}</p></div><button onClick={() => openEdit(supplier)} className="shrink-0 text-sm font-semibold text-[#5E7665]">編輯</button></div><div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-[#F8F6F2] p-3 text-xs"><span className="text-[#817B72]">交易方式<b className="mt-1 block text-sm text-[#403C36]">{supplier.transaction_method || "—"}</b></span><span className="text-[#817B72]">付款方式<span className="mt-1 block"><Pill tone="green">{supplier.payment_method}</Pill></span></span><span className="col-span-2 text-[#817B72]">MOQ<b className="mt-1 block text-sm text-[#403C36]">{supplier.moq || "—"}</b></span></div><button onClick={() => { void removeSupplier(supplier); }} className="mt-3 text-sm font-semibold text-[#A35F37]">刪除供應商</button></article>) : <p className="px-5 py-10 text-center text-sm text-[#8D877E]">尚無供應商資料。請按「新增供應商」建立第一家供應商。</p>}</div><div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[980px] text-left"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">供應商名稱</th><th className="px-3 py-3">國家</th><th className="px-3 py-3">建立日期</th><th className="px-3 py-3">交易方式</th><th className="px-3 py-3">MOQ</th><th className="px-3 py-3">付款方式</th><th className="px-6 py-3 text-right">操作</th></tr></thead><tbody className="divide-y divide-[#F0EDE8] text-sm">{loading ? <tr><td colSpan={7} className="px-6 py-10 text-center text-[#8D877E]">載入供應商資料中…</td></tr> : visibleSuppliers.length ? visibleSuppliers.map((supplier) => <tr key={supplier.id} className="hover:bg-[#FCFBF9]"><td className="px-6 py-4 font-semibold text-[#4A4640]">{supplier.name}</td><td className="px-3 py-4 text-[#625D55]">{supplier.country}</td><td className="px-3 py-4 text-[#625D55]">{formatDate(supplier.created_at)}</td><td className="px-3 py-4 text-[#625D55]">{supplier.transaction_method || "—"}</td><td className="px-3 py-4 text-[#625D55]">{supplier.moq || "—"}</td><td className="px-3 py-4"><Pill tone="green">{supplier.payment_method}</Pill></td><td className="px-6 py-4 text-right"><button onClick={() => openEdit(supplier)} className="mr-4 text-sm font-semibold text-[#5E7665]">編輯</button><button onClick={() => { void removeSupplier(supplier); }} className="text-sm font-semibold text-[#A35F37]">刪除</button></td></tr>) : <tr><td colSpan={7} className="px-6 py-10 text-center text-[#8D877E]">尚無供應商資料。請按「新增供應商」建立第一家供應商。</td></tr>}</tbody></table></div></Card>
  </>;
}

function LegacyProductPage({ product, stock, back, openStock }: { product: Product; stock: number; back: () => void; openStock: () => void }) {
  const basic = [["商品編號", product.sku], ["商品名稱", product.name], ["國家", product.country], ["商品種類", product.category], ["商品規格", product.specification]];
  const price = [["商品成本", currency(product.cost)], ["員工價", currency(product.staffPrice)], ["一般售價", currency(product.retailPrice)]];
  return <><Header eyebrow="PRODUCT DETAIL" title={product.name} description={`商品編號：${product.sku}。完整管理商品資料、價格與庫存。`}><Secondary onClick={back}>← 返回商品資料庫</Secondary></Header><div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]"><div className="space-y-5"><Card className="p-5 sm:p-6"><div className="flex items-start gap-4"><ProductTile product={product}/><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PRODUCT PROFILE</p><h2 className="mt-1 text-xl font-semibold">{product.name}</h2><p className="mt-1 text-sm text-[#807A72]">{product.country} · {product.category} · {product.specification}</p></div><Pill tone="green">已上架</Pill></div><div className="mt-6 grid gap-px overflow-hidden rounded-xl border border-[#ECE8E2] bg-[#ECE8E2] sm:grid-cols-2">{basic.map(([label, value]) => <div key={label} className="bg-white p-4"><p className="text-xs font-semibold text-[#938D84]">{label}</p><p className="mt-2 text-sm font-semibold text-[#48433C]">{value}</p></div>)}</div></Card><Card className="p-5 sm:p-6"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PRICING</p><h2 className="mt-1 text-lg font-semibold">價格設定</h2></div><div className="mt-5 grid gap-3 sm:grid-cols-3">{price.map(([label, value]) => <div key={label} className="rounded-xl bg-[#F8F6F2] p-4"><p className="text-xs font-semibold text-[#8A8379]">{label}</p><p className="mt-2 text-lg font-semibold tracking-[-.03em] text-[#36322E]">{value}</p></div>)}</div><p className="mt-4 text-xs leading-5 text-[#938D84]">員工價僅供內部員工訂購時使用；一般售價會套用於新建立的客戶訂單。</p></Card></div><aside className="space-y-5"><Card className="p-5"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">INVENTORY</p><h2 className="mt-1 text-lg font-semibold">庫存資訊</h2><div className="mt-5 divide-y divide-[#F0EDE8]">{[["實際在庫", String(stock + product.reserved)], ["已保留", String(product.reserved)], ["可售庫存", String(stock)], ["到貨中", String(product.incoming)], ["安全庫存", String(product.safety)]].map(([label, value]) => <div key={label} className="flex justify-between py-3 text-sm"><span className="text-[#7A746B]">{label}</span><b className={label === "可售庫存" ? "text-[#45634C]" : "text-[#45413B]"}>{value}</b></div>)}</div><Secondary onClick={openStock} className="mt-5 w-full">調整庫存</Secondary></Card><Card className="p-5"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">RECENT ACTIVITY</p><h2 className="mt-1 text-lg font-semibold">最近異動</h2><div className="mt-5 space-y-4 text-sm">{[["今天 10:42", "訂單確認", "可售庫存 − 1"], ["昨天 16:20", "入庫完成", "實際在庫 + 24"], ["07.18 11:08", "庫存調整", "盤點差異 − 1"]].map(([time, action, change]) => <div key={time} className="border-l border-[#D7E4D9] pl-3"><p className="text-xs text-[#938D84]">{time}</p><p className="mt-1 font-semibold text-[#4A4640]">{action}</p><p className="mt-1 text-xs text-[#6C776D]">{change}</p></div>)}</div></Card></aside></div></>;
}

function ProductPage({ product, stock, back, openStock, copyProduct }: { product: Product; stock: number; back: () => void; openStock: () => void; copyProduct: () => void }) {
  const basic = [["商品編號", product.sku], ["商品名稱", product.name], ["國家", product.country], ["商品分類", product.category], ["商品子分類", product.subcategory || "—"], ["商品規格", product.specification], ["供應商", product.supplierName || "尚未指定供應商"], ["備註", product.note || "—"]];
  const price = [["商品成本", currency(product.cost)], ["員工價", currency(product.staffPrice)], ["一般售價", currency(product.retailPrice)]];
  return <><Header eyebrow="PRODUCT DETAIL" title={product.name} description={`商品編號：${product.sku}。完整管理商品資料、價格、供應商與庫存。`}><Secondary onClick={back}>← 返回商品資料庫</Secondary><Primary onClick={copyProduct}>複製商品</Primary></Header><div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]"><div className="space-y-5"><Card className="p-5 sm:p-6"><div className="flex items-start gap-4"><ProductTile product={product}/><div className="min-w-0 flex-1"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PRODUCT PROFILE</p><h2 className="mt-1 text-xl font-semibold">{product.name}</h2><p className="mt-1 text-sm text-[#807A72]">{product.country} · {product.category} · {product.specification}</p></div><Pill tone="green">已上架</Pill></div><div className="mt-6 grid gap-px overflow-hidden rounded-xl border border-[#ECE8E2] bg-[#ECE8E2] sm:grid-cols-2">{basic.map(([label, value]) => <div key={label} className={`bg-white p-4 ${label === "備註" ? "sm:col-span-2" : ""}`}><p className="text-xs font-semibold text-[#938D84]">{label}</p><p className="mt-2 whitespace-pre-wrap text-sm font-semibold leading-6 text-[#48433C]">{value}</p></div>)}</div></Card><Card className="p-5 sm:p-6"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PRICING</p><h2 className="mt-1 text-lg font-semibold">價格設定</h2></div><div className="mt-5 grid gap-3 sm:grid-cols-3">{price.map(([label, value]) => <div key={label} className="rounded-xl bg-[#F8F6F2] p-4"><p className="text-xs font-semibold text-[#8A8379]">{label}</p><p className="mt-2 text-lg font-semibold tracking-[-.03em] text-[#36322E]">{value}</p></div>)}</div><p className="mt-4 text-xs leading-5 text-[#938D84]">員工價僅供內部員工訂購時使用；一般售價會套用於新建立的客戶訂單。</p></Card></div><aside className="space-y-5"><Card className="p-5"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">INVENTORY</p><h2 className="mt-1 text-lg font-semibold">庫存資訊</h2><div className="mt-5 divide-y divide-[#F0EDE8]">{[["實際在庫", String(stock + product.reserved)], ["已保留", String(product.reserved)], ["可售庫存", String(stock)], ["到貨中", String(product.incoming)], ["安全庫存", String(product.safety)]].map(([label, value]) => <div key={label} className="flex justify-between py-3 text-sm"><span className="text-[#7A746B]">{label}</span><b className={label === "可售庫存" ? "text-[#45634C]" : "text-[#45413B]"}>{value}</b></div>)}</div><Secondary onClick={openStock} className="mt-5 w-full">調整庫存</Secondary></Card></aside></div></>;
}

const productFieldLabels: Record<string, string> = { sku: "商品編號", name: "商品名稱", country: "國家", category: "商品種類", specification: "商品規格", note: "商品備註", cost: "商品成本", staff_price: "員工價", retail_price: "一般售價", safety_stock: "安全庫存", supplier_id: "供應商" };
const productPriceFields = new Set(["cost", "staff_price", "retail_price"]);
const productChangeValue = (field: string, value: unknown) => productPriceFields.has(field) ? currency(Number(value) || 0) : value === null || value === undefined || value === "" ? "未設定" : String(value);

function ProductPageV2({ product, stock, back, openStock, copyProduct, editProduct }: { product: Product; stock: number; back: () => void; openStock: () => void; copyProduct: () => void; editProduct: () => void }) {
  const [history, setHistory] = useState<ProductChangeLog[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState("");
  useEffect(() => {
    if (typeof product.id !== "string") { setHistory([]); setHistoryLoading(false); return; }
    let active = true;
    const loadHistory = async () => {
      setHistoryLoading(true); setHistoryError("");
      try {
        const response = await fetch(`/api/products/${encodeURIComponent(product.id)}/history`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? "無法讀取商品異動紀錄。");
        if (active) setHistory(result.history ?? []);
      } catch (reason) {
        if (active) setHistoryError(reason instanceof Error ? reason.message : "無法讀取商品異動紀錄。");
      } finally { if (active) setHistoryLoading(false); }
    };
    void loadHistory();
    return () => { active = false; };
  }, [product.id]);
  const basic = [["商品編號", product.sku], ["商品名稱", product.name], ["國家", product.country], ["商品種類", product.category], ["商品規格", product.specification], ["供應商", product.supplierName || "尚未指定供應商"], ["備註", product.note || "—"]];
  const price = [["商品成本", currency(product.cost)], ["員工價", currency(product.staffPrice)], ["一般售價", currency(product.retailPrice)]];
  return <><Header eyebrow="PRODUCT DETAIL" title={product.name} description={`商品編號：${product.sku}。完整管理商品資料、價格、供應商與庫存。`}><Secondary onClick={back}>← 返回商品資料庫</Secondary><Secondary onClick={editProduct}>修改商品</Secondary><Primary onClick={copyProduct}>複製商品</Primary></Header><div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]"><div className="space-y-5"><Card className="p-5 sm:p-6"><div className="flex items-start gap-4"><ProductTile product={product}/><div className="min-w-0 flex-1"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PRODUCT PROFILE</p><h2 className="mt-1 text-xl font-semibold">{product.name}</h2><p className="mt-1 text-sm text-[#807A72]">{product.country} · {product.category} · {product.specification}</p></div><Pill tone="green">已上架</Pill></div><div className="mt-6 grid gap-px overflow-hidden rounded-xl border border-[#ECE8E2] bg-[#ECE8E2] sm:grid-cols-2">{basic.map(([label, value]) => <div key={label} className={`bg-white p-4 ${label === "備註" ? "sm:col-span-2" : ""}`}><p className="text-xs font-semibold text-[#938D84]">{label}</p><p className="mt-2 whitespace-pre-wrap text-sm font-semibold leading-6 text-[#48433C]">{value}</p></div>)}</div></Card><Card className="p-5 sm:p-6"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PRICING</p><h2 className="mt-1 text-lg font-semibold">價格設定</h2></div><div className="mt-5 grid gap-3 sm:grid-cols-3">{price.map(([label, value]) => <div key={label} className="rounded-xl bg-[#F8F6F2] p-4"><p className="text-xs font-semibold text-[#8A8379]">{label}</p><p className="mt-2 text-lg font-semibold tracking-[-.03em] text-[#36322E]">{value}</p></div>)}</div><p className="mt-4 text-xs leading-5 text-[#938D84]">價格異動會在下方歷程中保留修改時間、前後價格與本次備註。</p></Card><Card className="overflow-hidden"><div className="border-b border-[#F0EDE8] p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">CHANGE HISTORY</p><h2 className="mt-1 text-lg font-semibold">商品與價格異動紀錄</h2></div>{historyLoading ? <p className="p-6 text-sm text-[#8D877E]">載入異動紀錄中…</p> : historyError ? <p className="p-6 text-sm font-semibold text-[#A35F37]">{historyError}</p> : history.length ? <div className="divide-y divide-[#F0EDE8]">{history.map((entry) => { const fields = entry.changes?.changedFields ?? []; const before = entry.changes?.before ?? {}; const after = entry.changes?.after ?? {}; return <div key={entry.id} className="p-5 sm:p-6"><div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"><b className="text-sm text-[#4A4640]">{new Date(entry.created_at).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</b><small className="text-xs text-[#8D877E]">修改人：{entry.changed_by || "系統使用者"}</small></div>{entry.change_note && <p className="mt-3 rounded-xl bg-[#F8F6F2] px-3 py-2 text-sm leading-6 text-[#625D55]">本次備註：{entry.change_note}</p>}<div className="mt-3 flex flex-wrap gap-2">{fields.length ? fields.map((field) => <span key={field} className="rounded-lg border border-[#E9E5DF] bg-white px-2.5 py-1.5 text-xs text-[#625D55]"><b>{productFieldLabels[field] ?? field}</b>　{productChangeValue(field, before[field])} → {productChangeValue(field, after[field])}</span>) : <span className="text-xs text-[#938D84]">已留下修改備註，商品資料未變更。</span>}</div></div>; })}</div> : <p className="p-6 text-sm leading-6 text-[#8D877E]">尚無異動紀錄。按「修改商品」儲存後，這裡會保留每次價格與資料變動。</p>}</Card></div><aside className="space-y-5"><Card className="p-5"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">INVENTORY</p><h2 className="mt-1 text-lg font-semibold">庫存資訊</h2><div className="mt-5 divide-y divide-[#F0EDE8]">{[["實際在庫", String(stock + product.reserved)], ["已保留", String(product.reserved)], ["可售庫存", String(stock)], ["到貨中", String(product.incoming)], ["安全庫存", String(product.safety)]].map(([label, value]) => <div key={label} className="flex justify-between py-3 text-sm"><span className="text-[#7A746B]">{label}</span><b className={label === "可售庫存" ? "text-[#45634C]" : "text-[#45413B]"}>{value}</b></div>)}</div><Secondary onClick={openStock} className="mt-5 w-full">調整庫存</Secondary></Card></aside></div></>;
}

function ProductPageCostV3({ product, stock, back, backLabel = "商品資料庫", openStock, copyProduct, editProduct, openOrder }: { product: Product; stock: number; back: () => void; backLabel?: string; openStock: () => void; copyProduct: () => void; editProduct: () => void; openOrder: (id: string) => void }) {
  const [receiptCosts, setReceiptCosts] = useState<ReceiptCostEntry[]>([]);
  const [receiptCostsLoading, setReceiptCostsLoading] = useState(true);
  const [receiptCostsError, setReceiptCostsError] = useState("");
  const [orderHistoryOpen, setOrderHistoryOpen] = useState(false);

  useEffect(() => {
    if (typeof product.id !== "string") {
      setReceiptCosts([]);
      setReceiptCostsLoading(false);
      return;
    }
    let active = true;
    const loadReceiptCosts = async () => {
      setReceiptCostsLoading(true);
      setReceiptCostsError("");
      try {
        const response = await fetch(`/api/products/${encodeURIComponent(product.id)}/receipt-costs`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? "無法讀取入庫成本。 ");
        if (active) setReceiptCosts(result.receiptCosts ?? []);
      } catch (reason) {
        if (active) setReceiptCostsError(reason instanceof Error ? reason.message : "無法讀取入庫成本。 ");
      } finally {
        if (active) setReceiptCostsLoading(false);
      }
    };
    void loadReceiptCosts();
    return () => { active = false; };
  }, [product.id]);

  const basic = [["商品編號", product.sku], ["商品名稱", product.name], ["國家", product.country], ["商品種類", product.category], ["商品規格", product.specification], ["供應商", product.supplierName || "尚未指定供應商"], ["備註", product.note || "—"]];
  const price = [["最新成本", currency(product.cost)], ["當地價格", product.localPrice.toLocaleString("zh-TW", { maximumFractionDigits: 2 })], ["員工價", currency(product.staffPrice)], ["一般售價", currency(product.retailPrice)]];
  const dateLabel = (value: string | null | undefined) => value ? new Intl.DateTimeFormat("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value)) : "—";

  return <>
    <Header eyebrow="PRODUCT DETAIL" title={product.name} description={`商品編號：${product.sku}。管理商品資料、最新成本、入庫成本與庫存。`}><Secondary onClick={back} className="whitespace-nowrap">{backLabel}</Secondary><Secondary onClick={() => setOrderHistoryOpen(true)} className="whitespace-nowrap">查看訂單</Secondary><Secondary onClick={editProduct}>修改商品</Secondary><Primary onClick={copyProduct}>複製商品</Primary></Header>
    <div className="min-w-0 overflow-x-hidden">
    <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
      <div className="space-y-5">
        <Card className="p-5 sm:p-6"><div className="flex min-w-0 items-start gap-3 sm:gap-4"><ProductTile product={product}/><div className="min-w-0 flex-1"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PRODUCT PROFILE</p><h2 className="mt-1 break-words text-lg font-semibold leading-6 sm:text-xl">{product.name}</h2><p className="mt-1 break-words text-sm text-[#807A72]">{product.sku}{product.specification ? ` · ${product.specification}` : ""}</p><p className="mt-1 break-words text-xs text-[#938D84]">{taxonomyLabel(product)}</p></div><Pill tone="green">已上架</Pill></div><div className="mt-5 grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-[#ECE8E2] bg-[#ECE8E2] sm:grid-cols-2">{basic.map(([label, value]) => <div key={label} className={`min-w-0 bg-white p-3 sm:p-4 ${label === "備註" ? "sm:col-span-2" : ""}`}><p className="text-[11px] font-semibold text-[#938D84]">{label}</p><p className="mt-1.5 break-words whitespace-pre-wrap text-sm font-semibold leading-5 text-[#48433C]">{value}</p></div>)}</div></Card>
        <Card className="p-5 sm:p-6"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PRICING</p><h2 className="mt-1 text-lg font-semibold">價格設定</h2></div><div className="mt-5 grid grid-cols-4 gap-1.5 sm:gap-3">{price.map(([label, value]) => <div key={label} className="min-w-0 rounded-xl bg-[#F8F6F2] p-2.5 sm:p-4"><p className="truncate text-[10px] font-semibold text-[#8A8379] sm:text-xs">{label}</p><p className="mt-1 truncate text-sm font-semibold tracking-[-.03em] text-[#36322E] sm:mt-2 sm:text-lg">{value}</p></div>)}</div><p className="mt-4 text-xs leading-5 text-[#938D84]">當地價格依採購地幣別保存；最新成本則自動採用「下單日期最接近今天」的已入庫台幣單件成本。</p></Card>
        <Card className="overflow-hidden"><div className="border-b border-[#F0EDE8] p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">RECEIPT COSTS</p><h2 className="mt-1 text-lg font-semibold">每次入庫成本</h2></div>{receiptCostsLoading ? <p className="p-6 text-sm text-[#8D877E]">載入入庫成本中…</p> : receiptCostsError ? <p className="p-6 text-sm font-semibold text-[#A35F37]">{receiptCostsError}</p> : receiptCosts.length ? <div className="overflow-x-auto"><table className="product-receipt-cost-table w-full min-w-[680px] text-left text-sm"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">採購單編號</th><th className="px-3 py-3">下單日期</th><th className="px-3 py-3">入庫數量</th><th className="px-3 py-3">台幣單件成本</th><th className="px-6 py-3">當地貨幣成本</th></tr></thead><tbody className="divide-y divide-[#F0EDE8]">{receiptCosts.map((entry) => { const purchase = entry.purchase_orders; const localCost = Number(entry.local_unit_cost) || 0; return <tr key={entry.id}><td className="px-6 py-4 font-semibold text-[#4A4640]">{purchase?.purchase_number ?? "—"}</td><td className="px-3 py-4 text-[#625D55]">{dateLabel(purchase?.order_date)}</td><td className="px-3 py-4 text-[#625D55]">{entry.received_quantity} 件</td><td className="px-3 py-4 font-semibold text-[#4A4640]">{currency(Number(entry.unit_cost) || 0)}</td><td className="px-6 py-4 text-[#625D55]">{localCost > 0 ? localCurrency(localCost, purchase?.currency_code || "TWD") : "—"}</td></tr>; })}</tbody></table></div> : <p className="p-6 text-sm leading-6 text-[#8D877E]">尚無已入庫資料。確認採購單到貨並入庫後，成本會顯示在這裡。</p>}</Card>
      </div>
      <aside className="space-y-5"><Card className="p-5"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">INVENTORY</p><h2 className="mt-1 text-lg font-semibold">庫存資訊</h2><div className="mt-5 grid grid-cols-3 overflow-hidden rounded-xl border border-[#ECE8E2] bg-[#ECE8E2]">{[["實際在庫", String(stock + product.reserved)], ["已保留", String(product.reserved)], ["預購中", String(product.preorder)], ["到貨中", String(product.incoming || "—")], ["已售出", String(product.sold)], ["可售庫存", String(stock)]].map(([label, value]) => <div key={label} className="min-w-0 bg-white px-2 py-3 text-center"><p className="text-[10px] text-[#7A746B]">{label}</p><b className={`mt-1 block text-sm ${label === "可售庫存" ? "text-[#45634C]" : "text-[#45413B]"}`}>{value}</b></div>)}</div><Secondary onClick={openStock} className="mt-5 w-full">調整庫存</Secondary></Card></aside>
    </div>
    </div>
    <ProductOrderHistory productId={product.id} productName={product.name} open={orderHistoryOpen} onClose={() => setOrderHistoryOpen(false)} onOpenOrder={openOrder} />
  </>;
}

function EditProductCostV3({ product, back, onUpdated }: { product: Product; back: () => void; onUpdated: (product: Product) => void }) {
  const [country, setCountry] = useState(product.country);
  const [category, setCategory] = useState(product.category);
  const [subcategory, setSubcategory] = useState(product.subcategory);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState(product.supplierId ?? "");
  const [form, setForm] = useState({ sku: product.sku, name: product.name, specification: product.specification, note: product.note, cost: String(product.cost), localPrice: String(product.localPrice), staffPrice: String(product.staffPrice), retailPrice: String(product.retailPrice), safetyStock: String(product.safety) });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inputClass = "mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none placeholder:text-[#AAA39A]";
  const { options: categoryOptions } = useProductCategoryOptions(country);
  const updateForm = (field: keyof typeof form, value: string) => setForm((previous) => ({ ...previous, [field]: value }));
  useEffect(() => {
    let active = true;
    void fetch("/api/suppliers").then((response) => response.json().then((result) => { if (response.ok && active) setSuppliers(result.suppliers ?? []); })).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const save = async () => {
    if (typeof product.id !== "string") { setError("只有已儲存到資料庫的商品可以修改。"); return; }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/products", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update", id: product.id, ...form, country, category, subcategory, supplierId }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法儲存商品修改。");
      onUpdated(toProduct(result.product as StoredProduct));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法儲存商品修改。");
    } finally {
      setSaving(false);
    }
  };

  return <><Header eyebrow="EDIT PRODUCT" title="修改商品" description="調整商品資料、最新成本與售價。每次入庫成本會由採購到貨入庫自動帶入。"><Secondary onClick={back}>← 返回商品頁面</Secondary></Header>{error && <Card className="mb-5 border-[#F0D6C2] bg-[#FFF7F0] p-5 text-sm font-semibold text-[#9B562A]">{error}</Card>}<div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]"><div className="space-y-5"><Card className="p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">BASIC INFORMATION</p><h2 className="mt-1 text-lg font-semibold">商品基本資料</h2><div className="mt-5 grid grid-cols-2 gap-4"><label className="text-sm font-semibold text-[#58534C]">商品編號<input value={form.sku} onChange={(event) => updateForm("sku", event.target.value)} className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">商品名稱<input value={form.name} onChange={(event) => updateForm("name", event.target.value)} className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">國家<select value={country} onChange={(event) => { setCountry(event.target.value); setCategory(""); setSubcategory(""); }} className={inputClass}><option>韓國</option><option>日本</option><option>大陸</option><option>台灣</option><option>其他</option></select></label><label className="text-sm font-semibold text-[#58534C]">商品分類<select value={category} onChange={(event) => { setCategory(event.target.value); setSubcategory(""); }} className={inputClass}><option value="">請選擇商品分類</option>{categoryOptions.map((option) => <option key={option}>{option}</option>)}</select></label><ProductSubcategoryPicker country={country} category={category} value={subcategory} onChange={setSubcategory} inputClass={inputClass} /><label className="col-span-2 text-sm font-semibold text-[#58534C]">供應商<select value={supplierId} onChange={(event) => setSupplierId(event.target.value)} className={inputClass}><option value="">尚未指定供應商</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name} · {supplier.country}</option>)}</select></label><label className="col-span-2 text-sm font-semibold text-[#58534C]">商品規格<input value={form.specification} onChange={(event) => updateForm("specification", event.target.value)} className={inputClass} /></label><label className="col-span-2 text-sm font-semibold text-[#58534C]">商品備註<textarea value={form.note} onChange={(event) => updateForm("note", event.target.value)} className="mt-2 min-h-24 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] p-3 text-sm font-normal outline-none" /></label></div></Card><Card className="p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PRICING</p><h2 className="mt-1 text-lg font-semibold">價格設定</h2><div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><label className="text-sm font-semibold text-[#58534C]">最新成本<input type="number" min="0" value={form.cost} onChange={(event) => updateForm("cost", event.target.value)} className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">當地價格<input type="number" min="0" step="0.01" value={form.localPrice} onChange={(event) => updateForm("localPrice", event.target.value)} className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">員工價<input type="number" min="0" value={form.staffPrice} onChange={(event) => updateForm("staffPrice", event.target.value)} className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">一般售價<input type="number" min="0" value={form.retailPrice} onChange={(event) => updateForm("retailPrice", event.target.value)} className={inputClass} /></label></div><p className="mt-3 text-xs leading-5 text-[#938D84]">當地價格依商品採購地的幣別填寫，會獨立保存，不影響台幣最新成本與售價。</p></Card></div><aside className="h-fit rounded-2xl border border-[#E9E5DF] bg-white p-5 sm:p-6 xl:sticky xl:top-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">INVENTORY</p><h2 className="mt-1 text-lg font-semibold">庫存設定</h2><div className="mt-5 divide-y divide-[#F0EDE8]">{[["可售庫存", String(product.available)], ["已保留", String(product.reserved)], ["到貨中", String(product.incoming)]].map(([label, value]) => <div key={label} className="flex justify-between py-3 text-sm"><span className="text-[#7A746B]">{label}</span><b>{value}</b></div>)}</div><label className="mt-5 block text-sm font-semibold text-[#58534C]">安全庫存<input type="number" min="0" value={form.safetyStock} onChange={(event) => updateForm("safetyStock", event.target.value)} className={inputClass} /></label><p className="mt-5 rounded-xl bg-[#F8F6F2] p-4 text-xs leading-5 text-[#746D63]">可售庫存請從庫存總覽的「調整庫存」操作，才能保留正確的庫存異動紀錄。</p><Primary onClick={() => { void save(); }} disabled={saving} className="mt-5 w-full">{saving ? "儲存中…" : "儲存商品修改"}</Primary></aside></div></>;
}

function EditProductPage({ product, back, onUpdated }: { product: Product; back: () => void; onUpdated: (product: Product) => void }) {
  const [country, setCountry] = useState(product.country);
  const [category, setCategory] = useState(product.category);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState(product.supplierId ?? "");
  const [form, setForm] = useState({ sku: product.sku, name: product.name, specification: product.specification, note: product.note, cost: String(product.cost), staffPrice: String(product.staffPrice), retailPrice: String(product.retailPrice), safetyStock: String(product.safety) });
  const [changeNote, setChangeNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inputClass = "mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none placeholder:text-[#AAA39A]";
  const categoryOptions = productCategoriesByCountry[country] ?? [];
  const updateForm = (field: keyof typeof form, value: string) => setForm((previous) => ({ ...previous, [field]: value }));
  useEffect(() => { let active = true; void fetch("/api/suppliers").then((response) => response.json().then((result) => { if (response.ok && active) setSuppliers(result.suppliers ?? []); })).catch(() => undefined); return () => { active = false; }; }, []);
  const save = async () => {
    if (typeof product.id !== "string") { setError("只有已儲存到資料庫的商品可以修改。"); return; }
    setSaving(true); setError("");
    try {
      const response = await fetch("/api/products", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update", id: product.id, ...form, country, category, supplierId, changeNote }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法儲存商品修改。");
      onUpdated(toProduct(result.product as StoredProduct));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "無法儲存商品修改。"); } finally { setSaving(false); }
  };
  return <><Header eyebrow="EDIT PRODUCT" title="修改商品" description="調整商品資料與價格；每次儲存皆會保留本次備註與完整異動紀錄。"><Secondary onClick={back}>← 返回商品頁面</Secondary></Header>{error && <Card className="mb-5 border-[#F0D6C2] bg-[#FFF7F0] p-5 text-sm font-semibold text-[#9B562A]">{error}</Card>}<div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]"><div className="space-y-5"><Card className="p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">BASIC INFORMATION</p><h2 className="mt-1 text-lg font-semibold">商品基本資料</h2><div className="mt-5 grid grid-cols-2 gap-4"><label className="text-sm font-semibold text-[#58534C]">商品編號<input value={form.sku} onChange={(event) => updateForm("sku", event.target.value)} className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">商品名稱<input value={form.name} onChange={(event) => updateForm("name", event.target.value)} className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">國家<select value={country} onChange={(event) => { setCountry(event.target.value); setCategory(""); }} className={inputClass}><option>韓國</option><option>日本</option><option>大陸</option><option>台灣</option><option>其他</option></select></label><label className="text-sm font-semibold text-[#58534C]">商品種類<select value={category} onChange={(event) => setCategory(event.target.value)} className={inputClass}><option value="">請選擇商品種類</option>{categoryOptions.map((option) => <option key={option}>{option}</option>)}</select></label><label className="col-span-2 text-sm font-semibold text-[#58534C]">供應商<select value={supplierId} onChange={(event) => setSupplierId(event.target.value)} className={inputClass}><option value="">尚未指定供應商</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name} · {supplier.country}</option>)}</select></label><label className="col-span-2 text-sm font-semibold text-[#58534C]">商品規格<input value={form.specification} onChange={(event) => updateForm("specification", event.target.value)} className={inputClass} /></label><label className="col-span-2 text-sm font-semibold text-[#58534C]">商品備註<textarea value={form.note} onChange={(event) => updateForm("note", event.target.value)} className="mt-2 min-h-24 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] p-3 text-sm font-normal outline-none" /></label></div></Card><Card className="p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PRICING</p><h2 className="mt-1 text-lg font-semibold">價格設定</h2><div className="mt-5 grid gap-4 sm:grid-cols-3"><label className="text-sm font-semibold text-[#58534C]">商品成本<input type="number" min="0" value={form.cost} onChange={(event) => updateForm("cost", event.target.value)} className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">員工價<input type="number" min="0" value={form.staffPrice} onChange={(event) => updateForm("staffPrice", event.target.value)} className={inputClass} /></label><label className="text-sm font-semibold text-[#58534C]">一般售價<input type="number" min="0" value={form.retailPrice} onChange={(event) => updateForm("retailPrice", event.target.value)} className={inputClass} /></label></div></Card><Card className="p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">CHANGE NOTE</p><h2 className="mt-1 text-lg font-semibold">本次更改備註</h2><textarea value={changeNote} onChange={(event) => setChangeNote(event.target.value)} placeholder="例如：供應商調漲成本，9 月起調整售價" className="mt-5 min-h-28 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] p-3 text-sm outline-none" /><p className="mt-2 text-xs leading-5 text-[#938D84]">此備註會與前後價格、修改時間及操作人員一同保留在商品異動紀錄。</p></Card></div><aside className="h-fit rounded-2xl border border-[#E9E5DF] bg-white p-5 sm:p-6 xl:sticky xl:top-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">INVENTORY</p><h2 className="mt-1 text-lg font-semibold">庫存設定</h2><div className="mt-5 divide-y divide-[#F0EDE8]">{[["可售庫存", String(product.available)], ["已保留", String(product.reserved)], ["到貨中", String(product.incoming)]].map(([label, value]) => <div key={label} className="flex justify-between py-3 text-sm"><span className="text-[#7A746B]">{label}</span><b>{value}</b></div>)}</div><label className="mt-5 block text-sm font-semibold text-[#58534C]">安全庫存<input type="number" min="0" value={form.safetyStock} onChange={(event) => updateForm("safetyStock", event.target.value)} className={inputClass} /></label><p className="mt-5 rounded-xl bg-[#F8F6F2] p-4 text-xs leading-5 text-[#746D63]">可售庫存請從庫存總覽的「調整庫存」操作，才能保留正確的庫存異動紀錄。</p><Primary onClick={() => { void save(); }} disabled={saving} className="mt-5 w-full">{saving ? "儲存中…" : "儲存本次修改"}</Primary></aside></div></>;
}

function LegacyInventoryManagement({ go }: { go: (view: View) => void }) {
  return <><Header eyebrow="INVENTORY OPERATIONS" title="庫存管理" description="執行入庫、調整、盤點與倉庫調撥作業。"><Secondary onClick={() => go("stock")}>查看庫存總覽</Secondary><Primary onClick={() => go("stock")}>開始盤點</Primary></Header><div className="grid gap-4 md:grid-cols-3">{[["庫存調整", "記錄損壞、樣品、盤點差異等異動。", "＋ 新增調整"], ["倉庫調撥", "在不同倉庫或庫位間移動商品。", "＋ 建立調撥"], ["庫存盤點", "比對系統數量與實際數量，維持資料正確。", "開始盤點"]].map(([title, description, action], index) => <Card key={title} className="p-5"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F0F4EF] text-[11px] font-bold text-[#58715E]">0{index + 1}</span><h2 className="mt-5 text-lg font-semibold">{title}</h2><p className="mt-2 text-sm leading-6 text-[#817B72]">{description}</p><button onClick={() => go("stock")} className="mt-6 text-sm font-semibold text-[#5E7665]">{action} →</button></Card>)}</div><Card className="mt-5 overflow-hidden"><div className="flex items-center justify-between p-5 sm:p-6"><div><h2 className="font-semibold">近期庫存異動</h2><p className="mt-1 text-sm text-[#898379]">每次變動都會保留來源、數量與操作人員。</p></div><button onClick={() => go("stock")} className="text-sm font-semibold text-[#5E7665]">庫存總覽 →</button></div><div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">時間</th><th className="px-3 py-3">商品</th><th className="px-3 py-3">異動類型</th><th className="px-3 py-3">數量</th><th className="px-6 py-3">操作人員</th></tr></thead><tbody className="divide-y divide-[#F0EDE8] text-sm">{[["10:42","雲朵感純棉四季被","訂單確認","可售庫存 − 1","怡文"],["09:50","霧面日常隨行杯","庫存調整","實際在庫 + 12","小芸"],["昨天 16:20","刺繡小熊收納化妝包","採購收貨","實際在庫 + 30","怡文"]].map(row => <tr key={row[0]}>{row.map((cell, i) => <td key={i} className={`px-3 py-4 ${i === 0 || i === 4 ? "text-[#8D877E]" : "text-[#4F4A43]"} ${i === 0 || i === 4 ? "first:pl-6 last:pr-6" : ""}`}>{cell}</td>)}</tr>)}</tbody></table></div></Card></>;
}

function LegacyStockOverview({ stock, openProduct, adjustStock }: { stock: Record<string, number>; openProduct: (id: number) => void; adjustStock: (id: number, quantity: number) => void }) {
  const [countryFilter, setCountryFilter] = useState("全部國家");
  const [categoryFilter, setCategoryFilter] = useState("全部商品種類");
  const [statusFilter, setStatusFilter] = useState("全部狀態");
  const [query, setQuery] = useState("");
  const [adjusting, setAdjusting] = useState(false);
  const [adjustmentProductId, setAdjustmentProductId] = useState(products[0].id);
  const [adjustment, setAdjustment] = useState("0");
  const [adjustmentReason, setAdjustmentReason] = useState("盤點差異");
  const [notice, setNotice] = useState("");
  const countries = Object.keys(productCategoriesByCountry);
  const categoryOptions = countryFilter === "全部國家" ? Array.from(new Set(products.map((product) => product.category))) : productCategoriesByCountry[countryFilter] ?? [];
  const stockValue = (product: Product) => stock[String(product.id)] ?? product.available;
  const visibleProducts = products.filter((product) => {
    const lowStock = stockValue(product) <= product.safety;
    const matchesQuery = !query.trim() || [product.name, product.sku, product.country, product.category].join(" ").toLowerCase().includes(query.trim().toLowerCase());
    return (countryFilter === "全部國家" || product.country === countryFilter)
      && (categoryFilter === "全部商品種類" || product.category === categoryFilter)
      && (statusFilter === "全部狀態" || (statusFilter === "低庫存" ? lowStock : !lowStock))
      && matchesQuery;
  });
  const selectClass = "h-9 w-full rounded-xl border border-[#E5E1DB] bg-white px-3 text-xs font-semibold text-[#58544D] outline-none";
  const selectedProduct = products.find((product) => product.id === adjustmentProductId) ?? products[0];
  const adjustmentQuantity = Number(adjustment) || 0;
  const selectedAvailable = stockValue(selectedProduct);
  const canApplyAdjustment = adjustmentQuantity !== 0 && selectedAvailable + adjustmentQuantity >= 0;
  const actualTotal = products.reduce((total, product) => total + stockValue(product) + product.reserved, 0);
  const availableTotal = products.reduce((total, product) => total + stockValue(product), 0);
  const reservedTotal = products.reduce((total, product) => total + product.reserved, 0);
  const lowStockCount = products.filter((product) => stockValue(product) <= product.safety).length;
  const openAdjustment = () => {
    setAdjustmentProductId(visibleProducts[0]?.id ?? products[0].id);
    setAdjustment("0");
    setNotice("");
    setAdjusting(true);
  };
  const saveAdjustment = () => {
    if (!canApplyAdjustment) return;
    adjustStock(selectedProduct.id, adjustmentQuantity);
    setNotice(`${selectedProduct.name} 已${adjustmentQuantity > 0 ? "增加" : "扣除"} ${Math.abs(adjustmentQuantity)} 件。`);
    setAdjusting(false);
  };
  const exportStock = () => {
    const header = ["商品編號", "商品名稱", "國家", "商品種類", "實際在庫", "已保留", "可售庫存", "到貨中", "安全庫存"];
    const rows = products.map((product) => [product.sku, product.name, product.country, product.category, stockValue(product) + product.reserved, product.reserved, stockValue(product), product.incoming, product.safety]);
    const csv = `\uFEFF${[header, ...rows].map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "wobuy174_庫存總覽.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return <>
    <Header eyebrow="STOCK OVERVIEW" title="庫存總覽" description="以單一商品為單位，查看每筆可售、保留與到貨中的庫存。"><Secondary onClick={exportStock}>匯出庫存</Secondary><Primary onClick={openAdjustment}>＋ 調整庫存</Primary></Header>
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="實際在庫總量" value={`${actualTotal.toLocaleString("zh-TW")} 件`} note="包含 3 個庫位" /><Metric label="可售庫存總量" value={`${availableTotal.toLocaleString("zh-TW")} 件`} note="可立即建立新訂單" accent /><Metric label="已保留庫存" value={`${reservedTotal.toLocaleString("zh-TW")} 件`} note="已確認訂單所占用" /><Metric label="低庫存品項" value={`${String(lowStockCount).padStart(2, "0")} 項`} note="低於設定的安全庫存" /></section>
    {notice && <div role="status" className="mt-4 flex items-center justify-between rounded-xl border border-[#D9E5DB] bg-[#EEF5EF] px-4 py-3 text-sm font-semibold text-[#4D7054]"><span>{notice}</span><button aria-label="關閉提示" onClick={() => setNotice("")} className="text-[#5D7B63]">×</button></div>}
    <Card className="mt-5 overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-[#F0EDE8] p-5 sm:p-6"><div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><Search value={query} onChange={setQuery} placeholder="搜尋商品名稱、商品編號或庫位" /><span className="text-xs text-[#807A71]">顯示 {visibleProducts.length} 項商品</span></div><div className="grid w-full gap-2 sm:max-w-[497px] sm:grid-cols-3"><select aria-label="國家篩選" value={countryFilter} onChange={(event) => { setCountryFilter(event.target.value); setCategoryFilter("全部商品種類"); }} className={selectClass}><option>全部國家</option>{countries.map((country) => <option key={country}>{country}</option>)}</select><select aria-label="商品種類篩選" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className={selectClass}><option>全部商品種類</option>{categoryOptions.map((category) => <option key={category}>{category}</option>)}</select><select aria-label="庫存狀態篩選" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={selectClass}><option>全部狀態</option><option>正常庫存</option><option>低庫存</option></select></div></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">商品</th><th className="px-3 py-3">商品編號</th><th className="px-3 py-3">實際在庫</th><th className="px-3 py-3">已保留</th><th className="px-3 py-3">可售庫存</th><th className="px-3 py-3">到貨中</th><th className="px-3 py-3">安全庫存</th><th className="px-6 py-3 text-right">商品頁面</th></tr></thead><tbody className="divide-y divide-[#F0EDE8] text-sm">{visibleProducts.length ? visibleProducts.map((product) => { const available = stockValue(product); return <tr key={product.id} className="hover:bg-[#FCFBF9]"><td className="px-6 py-4"><button onClick={() => openProduct(product.id)} className="flex items-center gap-3 text-left"><ProductTile product={product} small /><span><b className="block text-[#4A4640]">{product.name}</b><small className="block pt-1 text-xs text-[#938D84]">{product.specification}</small></span></button></td><td className="px-3 py-4 font-mono text-xs text-[#6E695F]">{product.sku}</td><td className="px-3 py-4">{available + product.reserved}</td><td className="px-3 py-4">{product.reserved}</td><td className={`px-3 py-4 font-bold ${available <= product.safety ? "text-[#A66932]" : "text-[#45634C]"}`}>{available}</td><td className="px-3 py-4">{product.incoming || "—"}</td><td className="px-3 py-4">{product.safety}</td><td className="px-6 py-4 text-right"><button onClick={() => openProduct(product.id)} className="text-sm font-semibold text-[#5E7665]">查看商品 →</button></td></tr>; }) : <tr><td colSpan={8} className="px-6 py-10 text-center text-[#8D877E]">找不到符合條件的商品。</td></tr>}</tbody></table></div>
    </Card>
    {adjusting && <div className="fixed inset-0 z-50 flex items-end bg-[#292824]/35 sm:items-center sm:justify-center sm:p-6"><div role="dialog" aria-modal="true" aria-labelledby="adjust-stock-title" className="w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"><div className="flex items-start justify-between gap-4"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">STOCK ADJUSTMENT</p><h2 id="adjust-stock-title" className="mt-2 text-xl font-semibold">調整庫存</h2><p className="mt-2 text-sm leading-6 text-[#7D776E]">請填寫本次異動的商品、數量與原因。</p></div><button aria-label="關閉調整庫存" onClick={() => setAdjusting(false)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7E2DB] text-lg text-[#777168]">×</button></div><div className="mt-6 grid gap-4"><label className="text-sm font-semibold text-[#575149]">商品<select value={adjustmentProductId} onChange={(event) => setAdjustmentProductId(Number(event.target.value))} className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none">{products.map((product) => <option key={product.id} value={product.id}>{product.country} · {product.category}｜{product.name}</option>)}</select></label><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold text-[#575149]">異動數量<input type="number" inputMode="numeric" value={adjustment} onChange={(event) => setAdjustment(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold text-[#575149]">異動原因<select value={adjustmentReason} onChange={(event) => setAdjustmentReason(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none"><option>盤點差異</option><option>採購入庫</option><option>損壞報廢</option><option>樣品領用</option><option>其他調整</option></select></label></div><div className="rounded-xl bg-[#F8F6F2] p-4 text-sm"><div className="flex justify-between"><span className="text-[#787168]">目前可售庫存</span><b>{selectedAvailable} 件</b></div><div className="mt-2 flex justify-between"><span className="text-[#787168]">調整後可售庫存</span><b className={canApplyAdjustment ? "text-[#45634C]" : "text-[#A66932]"}>{selectedAvailable + adjustmentQuantity} 件</b></div>{adjustmentQuantity < 0 && !canApplyAdjustment && <p className="mt-3 text-xs text-[#A66932]">扣除數量不可超過目前可售庫存。</p>}<p className="mt-3 text-xs text-[#938D84]">異動原因：{adjustmentReason}</p></div></div><div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Secondary onClick={() => setAdjusting(false)}>取消</Secondary><Primary onClick={saveAdjustment} disabled={!canApplyAdjustment}>儲存調整</Primary></div></div></div>}
  </>;
}

type ReportSummary = { revenue: number; netProfit: number; orderCount: number };
type ReportRow = ReportSummary & { date: string };
type ReportOrder = {
  id: string;
  order_number: string;
  order_date: string;
  status: string;
  order_method: string;
  payment_method: string;
  reconciliation_status: string;
  delivery_method: string;
  delivery_fee: number;
  subtotal: number;
  total: number;
  net_profit: number;
  note: string | null;
  customers: { name: string; line_name: string | null } | null;
  order_items: { product_name: string; category: string | null; quantity: number; unit_price: number }[];
};

function ReportCenter() {
  const today = taipeiToday();
  const monthStart = `${today.slice(0, 7)}-01`;
  const [startDate, setStartDate] = useState(monthStart);
  const [endDate, setEndDate] = useState(today);
  const [appliedRange, setAppliedRange] = useState({ startDate: monthStart, endDate: today });
  const [summary, setSummary] = useState<ReportSummary>({ revenue: 0, netProfit: 0, orderCount: 0 });
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [orders, setOrders] = useState<ReportOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const loadReport = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(`/api/reports?${new URLSearchParams(appliedRange).toString()}`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.message ?? "無法讀取營運報表。");
        if (!active) return;
        setSummary(result.summary ?? { revenue: 0, netProfit: 0, orderCount: 0 });
        setRows(result.rows ?? []);
        setOrders(result.orders ?? []);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "無法讀取營運報表。");
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadReport();
    return () => { active = false; };
  }, [appliedRange]);

  const applyRange = () => {
    if (!startDate || !endDate) return setError("請選擇完整的查詢日期區間。");
    if (startDate > endDate) return setError("結束日期不可早於開始日期。");
    setAppliedRange({ startDate, endDate });
  };
  const rangeLabel = `${appliedRange.startDate.replaceAll("-", ".")} — ${appliedRange.endDate.replaceAll("-", ".")}`;
  const exportOrderOverview = () => {
    const header = ["訂單日期", "訂單編號", "訂單狀態", "下單方式", "客戶姓名", "LINE@名稱", "商品明細", "商品小計", "運費", "訂單總額", "淨利", "付款方式", "付款狀態", "配送方式", "訂單備註"];
    const exportRows = orders.map((order) => [
      order.order_date,
      order.order_number,
      order.status,
      order.order_method,
      order.customers?.name ?? "",
      order.customers?.line_name ?? "",
      (order.order_items ?? []).map((item) => `${item.category ? `${item.category}｜` : ""}${item.product_name} × ${item.quantity}`).join("；"),
      order.subtotal,
      order.delivery_fee,
      order.total,
      order.net_profit,
      order.payment_method,
      order.reconciliation_status,
      order.delivery_method,
      order.note ?? "",
    ]);
    const csv = `\uFEFF${[header, ...exportRows].map((row) => row.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `wobuy174_訂單總覽_${appliedRange.startDate}_至_${appliedRange.endDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return <>
    <Header eyebrow="ANALYTICS" title="報表中心" description="依日期區間檢視營收、淨利與訂單筆數；已取消訂單不會計入報表。"><Secondary onClick={exportOrderOverview} disabled={loading}>匯出訂單總覽</Secondary></Header>
    <Card className="mb-5 p-5 sm:p-6"><div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between"><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold text-[#58534C]">開始日期<input aria-label="報表開始日期" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold text-[#58534C]">結束日期<input aria-label="報表結束日期" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label></div><div className="flex flex-col gap-2 sm:flex-row"><Primary onClick={applyRange} disabled={loading} className="w-full lg:w-auto">{loading ? "查詢中…" : "查詢報表"}</Primary><p className="self-center text-xs leading-5 text-[#8B847A]">匯出會使用目前已查詢的日期區間，並包含已取消訂單。</p></div></div></Card>
    {error && <Card className="mb-5 border-[#F1D4C4] bg-[#FFF7F0] p-4 text-sm font-semibold text-[#9B562A]">{error}</Card>}
    <div className="grid gap-5 md:grid-cols-3"><Metric label="區間總營收" value={loading ? "載入中…" : currency(summary.revenue)} note={`${rangeLabel} · 不含已取消`} accent /><Metric label="區間淨利" value={loading ? "載入中…" : currency(summary.netProfit)} note="訂單總額減商品成本" /><Metric label="訂單筆數" value={loading ? "載入中…" : `${summary.orderCount} 筆`} note="區間內已建立訂單" /></div>
    <Card className="mt-5 overflow-hidden"><div className="border-b border-[#F0EDE8] p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">DAILY PERFORMANCE</p><h2 className="mt-1 text-lg font-semibold">每日營運明細</h2></div><div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">日期</th><th className="px-3 py-3 text-right">總營收</th><th className="px-3 py-3 text-right">淨利</th><th className="px-6 py-3 text-right">訂單筆數</th></tr></thead><tbody className="divide-y divide-[#F0EDE8]">{loading ? <tr><td colSpan={4} className="px-6 py-10 text-center text-[#8D877E]">載入報表資料中…</td></tr> : rows.length ? rows.map((row) => <tr key={row.date} className="hover:bg-[#FCFBF9]"><td className="px-6 py-4 font-semibold text-[#4A4640]">{row.date.replaceAll("-", ".")}</td><td className="px-3 py-4 text-right font-medium">{currency(row.revenue)}</td><td className={`px-3 py-4 text-right font-semibold ${row.netProfit < 0 ? "text-[#A66932]" : "text-[#45634C]"}`}>{currency(row.netProfit)}</td><td className="px-6 py-4 text-right">{row.orderCount} 筆</td></tr>) : <tr><td colSpan={4} className="px-6 py-10 text-center text-[#8D877E]">此區間尚無訂單資料。</td></tr>}</tbody></table></div></Card>
  </>;
}

function GenericPage({ view, go }: { view: "purchases" | "reports" | "settings"; go: (view: View) => void }) {
  if ((view as string) === "reports") return <ReportCenter />;
  const info = { purchases: ["PURCHASING", "採購與供應商", "管理供應商資料、採購單與進貨作業。", "＋ 建立採購單"], reports: ["ANALYTICS", "報表中心", "從銷售與庫存資料中掌握補貨、商品與營運表現。", "匯出報表"], settings: ["SETTINGS", "系統設定", "管理倉庫、訂單編號、權限與通知規則。", "儲存設定"] }[view];
  return <><Header eyebrow={info[0]} title={info[1]} description={info[2]}><Primary onClick={view === "purchases" ? () => go("newPurchase") : undefined}>{info[3]}</Primary></Header><div className="grid gap-5 md:grid-cols-2">{view === "purchases" ? <><Card className="p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PURCHASE ORDERS</p><h2 className="mt-2 text-xl font-semibold">進行中的採購單</h2><div className="mt-5 space-y-4">{[["#PO-260721-04", "Seoul Daily", "今天", "待收貨"], ["#PO-260718-03", "Mori Select", "7/22", "部分收貨"], ["#PO-260716-02", "Atelier Home", "7/25", "已發送"]].map(([id, vendor, date, state]) => <div key={id} className="flex items-center justify-between border-b border-[#F0EDE8] pb-4"><span><b className="block text-sm">{id}</b><small className="mt-1 block text-xs text-[#938D84]">{vendor} · 預計 {date} 到貨</small></span><Pill tone="blue">{state}</Pill></div>)}</div></Card><Card className="p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">SUPPLIERS</p><h2 className="mt-2 text-xl font-semibold">常用供應商</h2><p className="mt-2 text-sm text-[#898379]">集中管理供應商資料、交易條件與最低訂購量。</p><Secondary onClick={() => go("suppliers")} className="mt-6">管理供應商</Secondary></Card></> : view === "reports" ? <><Metric label="銷售總額" value="NT$ 284,600" note="本月累計 · +16.8%" accent/><Metric label="商品售罄率" value="72.4%" note="售出／可售庫存"/><Card className="p-6"><h2 className="font-semibold">銷售概況</h2><div className="mt-8 flex h-40 items-end gap-2">{[35,58,48,72,52,88,65,92,74,83,68,95].map((h,i) => <span key={i} className={`flex-1 rounded-t-md ${i===11?"bg-[#738C7A]":"bg-[#DFE8E1]"}`} style={{height:`${h}%`}} />)}</div></Card><Card className="p-6"><h2 className="font-semibold">本月熱銷商品</h2><div className="mt-5 space-y-4">{products.slice(0,3).map((product,i)=><div key={product.id}><div className="flex justify-between text-sm"><b>{product.name}</b><span className="text-[#5E7665]">{86-i*12} 件</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-[#F0EDE8]"><span className="block h-full rounded-full bg-[#86A28E]" style={{width:`${94-i*13}%`}}/></div></div>)}</div></Card></> : <><Card className="p-6"><h2 className="font-semibold">基本設定</h2><div className="mt-5 grid gap-4 sm:grid-cols-2">{[["品牌名稱","MUSE STOCK"],["預設幣別","TWD · 新台幣"],["時區","Asia/Taipei"],["訂單編號前綴","WB"]].map(([label,value])=><label key={label} className="text-sm font-semibold text-[#58534C]">{label}<input defaultValue={value} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none"/></label>)}</div></Card><Card className="p-6"><h2 className="font-semibold">通知設定</h2><div className="mt-4 divide-y divide-[#F0EDE8]">{["低庫存提醒","待確認訂單提醒","取消訂單自動回補庫存"].map(title=><div key={title} className="flex items-center justify-between py-4"><span><b className="block text-sm">{title}</b><small className="mt-1 block text-xs text-[#938D84]">系統將在需要處理時通知管理人員。</small></span><span className="relative h-6 w-11 rounded-full bg-[#78957E]"><i className="absolute right-1 top-1 h-4 w-4 rounded-full bg-white"/></span></div>)}</div></Card></>}</div></>;
}

function SystemSettings({ currentUser, mobileToolbar, onSaveMobileToolbar, onCategoriesRenamed }: {
  currentUser: CurrentUser;
  mobileToolbar: MobileToolbarConfig;
  onSaveMobileToolbar: (value: MobileToolbarConfig) => void;
  onCategoriesRenamed: () => void;
}) {
  const isAdmin = currentUser.role === "admin";
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(isAdmin);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ displayName: "", email: "", password: "", role: "staff" as "admin" | "staff" });
  const [toolbarDraft, setToolbarDraft] = useState<MobileToolbarConfig>(mobileToolbar);
  const [toolbarNotice, setToolbarNotice] = useState("");

  useEffect(() => { setToolbarDraft(mobileToolbar); }, [mobileToolbar]);

  const loadUsers = async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const response = await fetch("/api/admin/users");
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法讀取帳號清單。");
      setUsers(result.users ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法讀取帳號清單。");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadUsers(); }, [isAdmin]);

  const addUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreating(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法建立帳號。");
      setUsers((previous) => [...previous, result.user]);
      setForm({ displayName: "", email: "", password: "", role: "staff" });
      setShowForm(false);
      setNotice("帳號已建立，可使用設定的 Email 與密碼登入。");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法建立帳號。");
    } finally {
      setCreating(false);
    }
  };

  const updateRole = async (user: ManagedUser, role: "admin" | "staff") => {
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/admin/users", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: user.id, role }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法更新權限。");
      setUsers((previous) => previous.map((item) => item.id === user.id ? result.user : item));
      setNotice("帳號權限已更新。");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法更新權限。");
    }
  };

  const removeUser = async (user: ManagedUser) => {
    if (!window.confirm(`確定要刪除 ${user.display_name || user.email} 的帳號嗎？`)) return;
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/users?id=${encodeURIComponent(user.id)}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法刪除帳號。");
      setUsers((previous) => previous.filter((item) => item.id !== user.id));
      setNotice("帳號已刪除。");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法刪除帳號。");
    }
  };

  return <>
    <Header eyebrow="SETTINGS" title="系統設定" description="管理後台帳號、角色權限與系統偏好。" />
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="min-w-0 space-y-5">
        <ProductCategorySettings canEdit={isAdmin} onRenamed={onCategoriesRenamed} />
        <Card className="p-5 sm:p-6">
          <p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">MOBILE TOOLBAR</p>
          <h2 className="mt-2 text-xl font-semibold">手機下方工具欄</h2>
          <p className="mt-2 text-sm leading-6 text-[#807A72]">可調整總覽右側、建立按鈕右側與最右側的功能。總覽與中央建立按鈕會固定保留。</p>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {toolbarDraft.map((target, index) => (
              <label key={index} className="text-sm font-semibold text-[#58534C]">
                {index === 0 ? "第 2 個按鈕" : index === 1 ? "第 4 個按鈕" : "第 5 個按鈕"}
                <select
                  aria-label={`手機工具欄第 ${index === 0 ? 2 : index === 1 ? 4 : 5} 個按鈕`}
                  value={target}
                  onChange={(event) => setToolbarDraft((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value as MobileToolbarTarget : item) as MobileToolbarConfig)}
                  className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none"
                >
                  {(Object.keys(mobileToolbarTargets) as MobileToolbarTarget[]).map((option) => <option key={option} value={option}>{mobileToolbarTargets[option].label}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="mt-5 flex justify-end"><Primary onClick={() => { onSaveMobileToolbar(toolbarDraft); setToolbarNotice("手機工具欄已儲存於這台裝置。"); }}>儲存工具欄</Primary></div>
          {toolbarNotice && <p role="status" className="mt-4 rounded-xl border border-[#D7E7D9] bg-[#EEF5EF] px-4 py-3 text-sm font-semibold text-[#45634C]">{toolbarNotice}</p>}
        </Card>
        <Card className="p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">ACCOUNT MANAGEMENT</p><h2 className="mt-2 text-xl font-semibold">系統帳號管理</h2><p className="mt-2 text-sm leading-6 text-[#807A72]">管理員可建立帳號、指定管理員或員工角色，以及移除離職帳號。</p></div>
            {isAdmin && <Primary onClick={() => { setShowForm((value) => !value); setError(""); }}>＋ 建立帳號</Primary>}
          </div>

          {notice && <p role="status" className="mt-5 rounded-xl border border-[#D7E7D9] bg-[#EEF5EF] px-4 py-3 text-sm font-semibold text-[#45634C]">{notice}</p>}
          {error && <p role="alert" className="mt-5 rounded-xl border border-[#F1D4C4] bg-[#FFF7F0] px-4 py-3 text-sm font-semibold text-[#9B562A]">{error}</p>}

          {showForm && <form onSubmit={addUser} className="mt-5 rounded-2xl border border-[#E9E5DF] bg-[#FCFBF9] p-4 sm:p-5"><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold text-[#58534C]">顯示名稱<input required value={form.displayName} onChange={(event) => setForm((previous) => ({ ...previous, displayName: event.target.value }))} placeholder="例如：小芸" className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-white px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold text-[#58534C]">帳號角色<select value={form.role} onChange={(event) => setForm((previous) => ({ ...previous, role: event.target.value as "admin" | "staff" }))} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-white px-3 text-sm font-normal outline-none"><option value="staff">員工</option><option value="admin">系統管理員</option></select></label><label className="text-sm font-semibold text-[#58534C]">Email<input required type="email" value={form.email} onChange={(event) => setForm((previous) => ({ ...previous, email: event.target.value }))} placeholder="name@example.com" className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-white px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold text-[#58534C]">初始密碼<input required minLength={8} type="password" value={form.password} onChange={(event) => setForm((previous) => ({ ...previous, password: event.target.value }))} placeholder="至少 8 碼" className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-white px-3 text-sm font-normal outline-none" /></label></div><div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Secondary onClick={() => setShowForm(false)}>取消</Secondary><Primary type="submit" disabled={creating}>{creating ? "建立中…" : "建立帳號"}</Primary></div></form>}

          {!isAdmin ? <div className="mt-5 rounded-xl bg-[#F8F6F2] p-4 text-sm leading-6 text-[#766F66]">你目前是員工帳號，無法建立或變更其他帳號的權限。請聯繫系統管理員協助處理。</div> : <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[620px] text-left"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-4 py-3">帳號</th><th className="px-3 py-3">Email</th><th className="px-3 py-3">角色</th><th className="px-4 py-3 text-right">操作</th></tr></thead><tbody className="divide-y divide-[#F0EDE8] text-sm">{loading ? <tr><td colSpan={4} className="px-4 py-7 text-center text-[#8F887F]">載入帳號中…</td></tr> : users.map((user) => <tr key={user.id}><td className="px-4 py-4"><b className="block text-[#4A4640]">{user.display_name || "未命名帳號"}{user.id === currentUser.id && <small className="ml-2 text-xs font-normal text-[#8F887F]">目前登入</small>}</b></td><td className="px-3 py-4 text-[#706A61]">{user.email}</td><td className="px-3 py-4"><select aria-label={`${user.display_name || user.email} 的角色`} value={user.role} onChange={(event) => updateRole(user, event.target.value as "admin" | "staff")} className="h-9 rounded-lg border border-[#E5E1DB] bg-white px-2 text-xs font-semibold text-[#58544D] outline-none"><option value="admin">系統管理員</option><option value="staff">員工</option></select></td><td className="px-4 py-4 text-right"><button disabled={user.id === currentUser.id} onClick={() => removeUser(user)} className="text-sm font-semibold text-[#A35F37] disabled:cursor-not-allowed disabled:opacity-35">刪除</button></td></tr>)}</tbody></table></div>}
        </Card>
      </div>
      <aside className="h-fit space-y-5 xl:sticky xl:top-6">
        <Card className="p-5"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">CURRENT ACCOUNT</p><h2 className="mt-2 text-lg font-semibold">目前登入帳號</h2><div className="mt-5 rounded-xl bg-[#F8F6F2] p-4"><p className="text-xs font-semibold text-[#8A8379]">顯示名稱</p><p className="mt-1 text-sm font-semibold">{currentUser.displayName}</p><p className="mt-4 text-xs font-semibold text-[#8A8379]">Email</p><p className="mt-1 break-all text-sm font-semibold">{currentUser.email}</p><p className="mt-4 text-xs font-semibold text-[#8A8379]">角色</p><Pill tone={isAdmin ? "green" : "stone"}>{isAdmin ? "系統管理員" : "員工"}</Pill></div></Card>
        <Card className="p-5"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PERMISSIONS</p><h2 className="mt-2 text-lg font-semibold">權限說明</h2><ul className="mt-4 space-y-3 text-sm leading-6 text-[#756F66]"><li>系統管理員：管理帳號與角色。</li><li>員工：可登入與使用日常後台功能。</li><li>帳號異動會立即套用至下一次操作。</li></ul></Card>
      </aside>
    </div>
  </>;
}

function LegacyNewPurchase({ back }: { back: () => void }) {
  const [supplier, setSupplier] = useState("Seoul Daily");
  const [quantities, setQuantities] = useState<Record<number, number>>({ 1: 12, 3: 20 });
  const [submitted, setSubmitted] = useState(false);
  const selected = products.filter((product) => quantities[product.id] > 0);
  const total = selected.reduce((sum, product) => sum + product.cost * quantities[product.id], 0);
  const updateQuantity = (id: number, value: string) => setQuantities((previous) => ({ ...previous, [id]: Math.max(0, Number(value) || 0) }));

  return <><Header eyebrow="NEW PURCHASE ORDER" title="建立採購單" description="建立供應商、商品與預計收貨資料。"><Secondary onClick={back}>← 返回採購與供應商</Secondary></Header>{submitted && <Card className="mb-5 border-[#D9E5DB] bg-[#EEF5EF] p-5"><b className="block text-[#34563D]">採購單已建立</b><small className="mt-1 block text-sm text-[#57735D]">採購單 #PO-260721-05 已儲存，等待供應商確認。</small></Card>}<div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]"><div className="space-y-5"><Card className="p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PURCHASE INFORMATION</p><h2 className="mt-2 text-xl font-semibold">採購資訊</h2><div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold text-[#575149]">採購單編號<input defaultValue="#PO-260721-05" className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold text-[#575149]">預計到貨日期<input type="date" defaultValue="2026-07-28" className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold text-[#575149]">供應商<select value={supplier} onChange={(event) => setSupplier(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none"><option>Seoul Daily</option><option>Mori Select</option><option>Atelier Home</option></select></label><label className="text-sm font-semibold text-[#575149]">付款條件<select className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none"><option>貨到付款</option><option>預付訂金</option><option>月結 30 天</option></select></label></div></Card><Card className="overflow-hidden"><div className="border-b border-[#F0EDE8] p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">ITEMS</p><h2 className="mt-2 text-xl font-semibold">採購商品</h2></div><div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">商品</th><th className="px-3 py-3">商品種類</th><th className="px-3 py-3">採購成本</th><th className="px-3 py-3">數量</th><th className="px-6 py-3 text-right">小計</th></tr></thead><tbody className="divide-y divide-[#F0EDE8] text-sm">{products.slice(0, 3).map((product) => <tr key={product.id}><td className="px-6 py-4"><b className="block text-[#4A4640]">{product.name}</b><small className="mt-1 block text-xs text-[#938D84]">{product.specification}</small></td><td className="px-3 py-4 text-[#726C63]">{product.country} · {product.category}</td><td className="px-3 py-4">{currency(product.cost)}</td><td className="px-3 py-4"><input type="number" min="0" value={quantities[product.id] ?? 0} onChange={(event) => updateQuantity(product.id, event.target.value)} className="h-9 w-20 rounded-lg border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm outline-none" /></td><td className="px-6 py-4 text-right font-semibold">{currency(product.cost * (quantities[product.id] ?? 0))}</td></tr>)}</tbody></table></div></Card></div><aside className="h-fit rounded-2xl border border-[#E9E5DF] bg-white p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PURCHASE SUMMARY</p><h2 className="mt-2 text-xl font-semibold">採購摘要</h2><p className="mt-2 text-sm text-[#807A72]">供應商：{supplier}</p><div className="mt-5 space-y-3 border-y border-[#F0EDE8] py-5">{selected.map((product) => <div key={product.id} className="flex justify-between gap-3 text-sm"><span className="min-w-0"><b className="block truncate">{product.name}</b><small className="mt-1 block text-xs text-[#938D84]">× {quantities[product.id]}</small></span><b className="shrink-0">{currency(product.cost * quantities[product.id])}</b></div>)}</div><div className="mt-5 flex justify-between text-base font-semibold"><span>預計採購總額</span><b>{currency(total)}</b></div><Primary onClick={() => setSubmitted(true)} className="mt-6 w-full">建立採購單</Primary></aside></div></>;
}

function InventoryManagement({ go }: { go: (view: View) => void }) {
  const [adjustments, setAdjustments] = useState<InventoryAdjustment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const loadAdjustments = async () => {
      try {
        const response = await fetch("/api/inventory/adjustments");
        const result = await response.json();
        if (response.ok && active) setAdjustments(result.adjustments ?? []);
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadAdjustments();
    return () => { active = false; };
  }, []);

  return <><Header eyebrow="INVENTORY OPERATIONS" title="庫存管理" description="所有手動調整、訂單扣庫存與採購收貨都會寫入資料庫並保留紀錄。"><Secondary onClick={() => go("stock")}>查看庫存總覽</Secondary><Primary onClick={() => go("stock")}>＋ 調整庫存</Primary></Header><div className="grid gap-4 md:grid-cols-3">{[["庫存調整", "新增或扣除可售庫存，必須填寫異動原因。", "＋ 新增調整"], ["採購收貨", "從採購單逐筆收貨，系統會自動增加可售庫存。", "處理收貨"], ["完整紀錄", "每一次異動都保留數量、原因與操作人員。", "查看紀錄"]].map(([title, description, action], index) => <Card key={title} className="p-5"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F0F4EF] text-[11px] font-bold text-[#58715E]">0{index + 1}</span><h2 className="mt-5 text-lg font-semibold">{title}</h2><p className="mt-2 text-sm leading-6 text-[#817B72]">{description}</p><button onClick={() => go(index === 1 ? "purchases" : "stock")} className="mt-6 text-sm font-semibold text-[#5E7665]">{action} →</button></Card>)}</div><Card className="mt-5 overflow-hidden"><div className="flex items-center justify-between p-5 sm:p-6"><div><h2 className="font-semibold">近期庫存異動</h2><p className="mt-1 text-sm text-[#898379]">最近 50 筆已完成的資料庫紀錄。</p></div><button onClick={() => go("stock")} className="text-sm font-semibold text-[#5E7665]">調整庫存 →</button></div><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">時間</th><th className="px-3 py-3">商品</th><th className="px-3 py-3">異動原因</th><th className="px-3 py-3">數量</th><th className="px-3 py-3">備註</th><th className="px-6 py-3">操作人員</th></tr></thead><tbody className="divide-y divide-[#F0EDE8] text-sm">{loading ? <tr><td colSpan={6} className="px-6 py-10 text-center text-[#8D877E]">載入庫存異動中…</td></tr> : adjustments.length ? adjustments.map((adjustment) => <tr key={adjustment.id}><td className="px-6 py-4 text-xs text-[#8D877E]">{new Date(adjustment.created_at).toLocaleString("zh-TW", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</td><td className="px-3 py-4"><b className="block text-[#4F4A43]">{adjustment.products?.name ?? "已刪除商品"}</b><small className="block pt-1 font-mono text-[10px] text-[#938D84]">{adjustment.products?.sku ?? "—"}</small></td><td className="px-3 py-4"><Pill tone={adjustment.reason === "損壞報廢" ? "orange" : adjustment.reason === "採購收貨" ? "green" : "stone"}>{adjustment.reason}</Pill></td><td className={`px-3 py-4 font-semibold ${adjustment.quantity_change > 0 ? "text-[#45634C]" : "text-[#A35F37]"}`}>{adjustment.quantity_change > 0 ? "+" : ""}{adjustment.quantity_change}</td><td className="px-3 py-4 text-[#706A61]">{adjustment.note || "—"}</td><td className="px-6 py-4 text-[#8D877E]">{adjustment.performed_by || "—"}</td></tr>) : <tr><td colSpan={6} className="px-6 py-10 text-center text-[#8D877E]">尚無庫存異動紀錄。</td></tr>}</tbody></table></div></Card></>;
}

function LegacyStockOverviewRuntime({ catalog, stock, openProduct, saveAdjustment }: { catalog: Product[]; stock: Record<string, number>; openProduct: (product: Product) => void; saveAdjustment: (productId: string, quantity: number, reason: string, note: string) => Promise<void> }) {
  const [countryFilter, setCountryFilter] = useState("全部國家");
  const [categoryFilter, setCategoryFilter] = useState("全部商品種類");
  const [statusFilter, setStatusFilter] = useState("全部狀態");
  const [query, setQuery] = useState("");
  const [adjusting, setAdjusting] = useState(false);
  const [adjustmentProductId, setAdjustmentProductId] = useState("");
  const [adjustment, setAdjustment] = useState("0");
  const [adjustmentReason, setAdjustmentReason] = useState("盤點差異");
  const [adjustmentNote, setAdjustmentNote] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const countries = Object.keys(productCategoriesByCountry);
  const categoryOptions = countryFilter === "全部國家" ? Array.from(new Set(catalog.map((product) => product.category))) : productCategoriesByCountry[countryFilter] ?? [];
  const stockValue = (product: Product) => stock[String(product.id)] ?? product.available;
  const visibleProducts = catalog.filter((product) => {
    const lowStock = stockValue(product) <= product.safety;
    const matchesQuery = !query.trim() || [product.name, product.sku, product.country, product.category].join(" ").toLowerCase().includes(query.trim().toLowerCase());
    return (countryFilter === "全部國家" || product.country === countryFilter) && (categoryFilter === "全部商品種類" || product.category === categoryFilter) && (statusFilter === "全部狀態" || (statusFilter === "低庫存" ? lowStock : !lowStock)) && matchesQuery;
  });
  const selectedProduct = catalog.find((product) => String(product.id) === adjustmentProductId) ?? catalog[0];
  const adjustmentQuantity = Number(adjustment) || 0;
  const selectedAvailable = selectedProduct ? stockValue(selectedProduct) : 0;
  const canApplyAdjustment = Boolean(selectedProduct) && adjustmentQuantity !== 0 && selectedAvailable + adjustmentQuantity >= 0;
  const actualTotal = catalog.reduce((total, product) => total + stockValue(product) + product.reserved, 0);
  const availableTotal = catalog.reduce((total, product) => total + stockValue(product), 0);
  const reservedTotal = catalog.reduce((total, product) => total + product.reserved, 0);
  const lowStockCount = catalog.filter((product) => stockValue(product) <= product.safety).length;
  const selectClass = "h-9 w-full rounded-xl border border-[#E5E1DB] bg-white px-3 text-xs font-semibold text-[#58544D] outline-none";
  const openAdjustment = () => {
    if (!catalog.length) { setNotice("請先在商品資料庫建立商品，才能調整庫存。"); return; }
    setAdjustmentProductId(String(visibleProducts[0]?.id ?? catalog[0].id));
    setAdjustment("0");
    setAdjustmentNote("");
    setError("");
    setAdjusting(true);
  };
  const submitAdjustment = async () => {
    if (!selectedProduct || !canApplyAdjustment) return;
    setSaving(true);
    setError("");
    try {
      await saveAdjustment(String(selectedProduct.id), adjustmentQuantity, adjustmentReason, adjustmentNote);
      setNotice(`${selectedProduct.name} 已${adjustmentQuantity > 0 ? "增加" : "扣除"} ${Math.abs(adjustmentQuantity)} 件，並已寫入資料庫。`);
      setAdjusting(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法儲存庫存調整。");
    } finally {
      setSaving(false);
    }
  };
  const exportStock = () => {
    const header = ["商品編號", "商品名稱", "國家", "商品種類", "實際在庫", "已保留", "可售庫存", "到貨中", "安全庫存"];
    const rows = catalog.map((product) => [product.sku, product.name, product.country, product.category, stockValue(product) + product.reserved, product.reserved, stockValue(product), product.incoming, product.safety]);
    const csv = `\uFEFF${[header, ...rows].map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "wobuy174_庫存總覽.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return <><Header eyebrow="STOCK OVERVIEW" title="庫存總覽" description="以單一商品為單位，查看可售、保留與到貨中的即時資料庫庫存。"><Secondary onClick={exportStock}>匯出庫存</Secondary><Primary onClick={openAdjustment}>＋ 調整庫存</Primary></Header><section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric label="實際在庫總量" value={`${actualTotal.toLocaleString("zh-TW")} 件`} note="可售與已保留庫存合計" /><Metric label="可售庫存總量" value={`${availableTotal.toLocaleString("zh-TW")} 件`} note="可立即建立新訂單" accent /><Metric label="已保留庫存" value={`${reservedTotal.toLocaleString("zh-TW")} 件`} note="已確認訂單所占用" /><Metric label="低庫存品項" value={`${String(lowStockCount).padStart(2, "0")} 項`} note="低於設定的安全庫存" /></section>{notice && <div role="status" className="mt-4 flex items-center justify-between rounded-xl border border-[#D9E5DB] bg-[#EEF5EF] px-4 py-3 text-sm font-semibold text-[#4D7054]"><span>{notice}</span><button aria-label="關閉提示" onClick={() => setNotice("")} className="text-[#5D7B63]">×</button></div>}<Card className="mt-5 overflow-hidden"><div className="flex flex-col gap-3 border-b border-[#F0EDE8] p-5 sm:p-6"><div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><Search value={query} onChange={setQuery} placeholder="搜尋商品名稱、商品編號或庫位" /><span className="text-xs text-[#807A71]">顯示 {visibleProducts.length} 項商品</span></div><div className="grid w-full gap-2 sm:max-w-[497px] sm:grid-cols-3"><select aria-label="國家篩選" value={countryFilter} onChange={(event) => { setCountryFilter(event.target.value); setCategoryFilter("全部商品種類"); }} className={selectClass}><option>全部國家</option>{countries.map((country) => <option key={country}>{country}</option>)}</select><select aria-label="商品種類篩選" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className={selectClass}><option>全部商品種類</option>{categoryOptions.map((category) => <option key={category}>{category}</option>)}</select><select aria-label="庫存狀態篩選" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={selectClass}><option>全部狀態</option><option>正常庫存</option><option>低庫存</option></select></div></div><div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">商品</th><th className="px-3 py-3">商品編號</th><th className="px-3 py-3">實際在庫</th><th className="px-3 py-3">已保留</th><th className="px-3 py-3">可售庫存</th><th className="px-3 py-3">到貨中</th><th className="px-3 py-3">安全庫存</th><th className="px-6 py-3 text-right">商品頁面</th></tr></thead><tbody className="divide-y divide-[#F0EDE8] text-sm">{visibleProducts.length ? visibleProducts.map((product) => { const available = stockValue(product); return <tr key={product.id} className="hover:bg-[#FCFBF9]"><td className="px-6 py-4"><button onClick={() => openProduct(product)} className="flex items-center gap-3 text-left"><ProductTile product={product} small /><span><b className="block text-[#4A4640]">{product.name}</b><small className="block pt-1 text-xs text-[#938D84]">{product.specification}</small></span></button></td><td className="px-3 py-4 font-mono text-xs text-[#6E695F]">{product.sku}</td><td className="px-3 py-4">{available + product.reserved}</td><td className="px-3 py-4">{product.reserved}</td><td className={`px-3 py-4 font-bold ${available <= product.safety ? "text-[#A66932]" : "text-[#45634C]"}`}>{available}</td><td className="px-3 py-4">{product.incoming || "—"}</td><td className="px-3 py-4">{product.safety}</td><td className="px-6 py-4 text-right"><button onClick={() => openProduct(product)} className="text-sm font-semibold text-[#5E7665]">查看商品 →</button></td></tr>; }) : <tr><td colSpan={8} className="px-6 py-10 text-center text-[#8D877E]">尚無資料庫商品。請先於商品資料庫新增或匯入商品。</td></tr>}</tbody></table></div></Card>{adjusting && <div className="fixed inset-0 z-50 flex items-end bg-[#292824]/35 sm:items-center sm:justify-center sm:p-6"><div role="dialog" aria-modal="true" aria-labelledby="adjust-stock-title" className="w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"><div className="flex items-start justify-between gap-4"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">STOCK ADJUSTMENT</p><h2 id="adjust-stock-title" className="mt-2 text-xl font-semibold">調整庫存</h2><p className="mt-2 text-sm leading-6 text-[#7D776E]">儲存後會立即更新可售庫存並保留異動紀錄。</p></div><button aria-label="關閉調整庫存" onClick={() => setAdjusting(false)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7E2DB] text-lg text-[#777168]">×</button></div><div className="mt-6 grid gap-4"><label className="text-sm font-semibold text-[#575149]">商品<select value={adjustmentProductId} onChange={(event) => setAdjustmentProductId(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none">{catalog.map((product) => <option key={product.id} value={String(product.id)}>{product.country} · {product.category}｜{product.name}</option>)}</select></label><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold text-[#575149]">異動數量<input type="number" inputMode="numeric" value={adjustment} onChange={(event) => setAdjustment(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold text-[#575149]">異動原因<select value={adjustmentReason} onChange={(event) => setAdjustmentReason(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none"><option>盤點差異</option><option>採購入庫</option><option>損壞報廢</option><option>樣品領用</option><option>其他調整</option></select></label></div><label className="text-sm font-semibold text-[#575149]">備註<input value={adjustmentNote} onChange={(event) => setAdjustmentNote(event.target.value)} placeholder="例如：7 月庫存盤點差異" className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label><div className="rounded-xl bg-[#F8F6F2] p-4 text-sm"><div className="flex justify-between"><span className="text-[#787168]">目前可售庫存</span><b>{selectedAvailable} 件</b></div><div className="mt-2 flex justify-between"><span className="text-[#787168]">調整後可售庫存</span><b className={canApplyAdjustment ? "text-[#45634C]" : "text-[#A66932]"}>{selectedAvailable + adjustmentQuantity} 件</b></div>{adjustmentQuantity < 0 && !canApplyAdjustment && <p className="mt-3 text-xs text-[#A66932]">扣除數量不可超過目前可售庫存。</p>}</div>{error && <p className="text-sm font-semibold text-[#A35F37]">{error}</p>}</div><div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Secondary onClick={() => setAdjusting(false)} disabled={saving}>取消</Secondary><Primary onClick={() => { void submitAdjustment(); }} disabled={!canApplyAdjustment || saving}>{saving ? "儲存中…" : "儲存調整"}</Primary></div></div></div>}</>;
}

function StockOverview({ catalog, stock, openProduct, saveAdjustment }: { catalog: Product[]; stock: Record<string, number>; openProduct: (product: Product) => void; saveAdjustment: (productId: string, quantity: number, reason: string, note: string) => Promise<void> }) {
  const [query, setQuery] = useState(""); const [adjusting, setAdjusting] = useState(false); const [productId, setProductId] = useState(""); const [quantity, setQuantity] = useState("0"); const [reason, setReason] = useState("盤點差異"); const [note, setNote] = useState(""); const [saving, setSaving] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState("");
  const stockOf = (product: Product) => stock[String(product.id)] ?? product.available;
  const visible = catalog.filter((product) => !query.trim() || [product.sku, product.name, product.country, product.category].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const selected = catalog.find((product) => String(product.id) === productId) ?? catalog[0]; const delta = Number(quantity) || 0; const available = selected ? stockOf(selected) : 0; const valid = Boolean(selected) && delta !== 0 && available + delta >= 0;
  const openAdjustment = (id?: string) => { if (!catalog.length) { setNotice("請先新增商品，才能調整庫存。"); return; } setProductId(id ?? String(visible[0]?.id ?? catalog[0].id)); setQuantity("0"); setNote(""); setError(""); setAdjusting(true); };
  const submit = async () => { if (!selected || !valid) return; setSaving(true); setError(""); try { await saveAdjustment(String(selected.id), delta, reason, note); setNotice(`${selected.name} 已${delta > 0 ? "增加" : "扣除"} ${Math.abs(delta)} 件。`); setAdjusting(false); } catch (cause) { setError(cause instanceof Error ? cause.message : "無法調整庫存。"); } finally { setSaving(false); } };
  const exportStock = () => { const rows = [["商品編號", "商品名稱", "分類", "實際在庫", "已保留", "可售庫存", "到貨中", "安全庫存"], ...catalog.map((product) => [product.sku, product.name, `${product.country} · ${product.category}`, stockOf(product) + product.reserved, product.reserved, stockOf(product), product.incoming, product.safety])]; const csv = `\uFEFF${rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n")}`; const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = "wobuy174_庫存總覽.csv"; link.click(); URL.revokeObjectURL(url); };
  return <><Header eyebrow="STOCK OVERVIEW" title="庫存總覽" description="以商品為單位檢視庫存；可從每一列直接調整庫存或查看商品資料。"><Secondary onClick={exportStock}>匯出庫存</Secondary><Primary onClick={() => openAdjustment()}>＋ 調整庫存</Primary></Header>{notice && <p className="mb-4 rounded-xl border border-[#D9E5DB] bg-[#EEF5EF] px-4 py-3 text-sm font-semibold text-[#45634C]">{notice}</p>}<Card className="overflow-hidden"><div className="flex flex-col gap-3 border-b border-[#F0EDE8] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"><Search value={query} onChange={setQuery} placeholder="搜尋商品編號、商品名稱或分類" /><span className="text-xs text-[#807A71]">顯示 {visible.length} 項商品</span></div><div className="overflow-x-auto"><table className="w-full min-w-[1040px] text-left text-sm"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">商品編號</th><th className="px-3 py-3">商品名稱</th><th className="px-3 py-3">分類</th><th className="px-3 py-3">實際在庫</th><th className="px-3 py-3">已保留</th><th className="px-3 py-3">可售庫存</th><th className="px-3 py-3">到貨中</th><th className="px-3 py-3">安全庫存</th><th className="px-6 py-3 text-right">修改</th></tr></thead><tbody className="divide-y divide-[#F0EDE8]">{visible.length ? visible.map((product) => { const current = stockOf(product); return <tr key={product.id} className="hover:bg-[#FCFBF9]"><td className="px-6 py-4 font-mono text-xs text-[#6E695F]">{product.sku}</td><td className="px-3 py-4"><b className="block text-[#4A4640]">{product.name}</b><small className="mt-1 block text-xs text-[#938D84]">{product.specification}</small></td><td className="px-3 py-4 text-[#625D55]">{product.country} · {product.category}</td><td className="px-3 py-4">{current + product.reserved}</td><td className="px-3 py-4">{product.reserved}</td><td className={`px-3 py-4 font-bold ${current <= product.safety ? "text-[#A66932]" : "text-[#45634C]"}`}>{current}</td><td className="px-3 py-4">{product.incoming || "—"}</td><td className="px-3 py-4">{product.safety}</td><td className="px-6 py-4 text-right"><button onClick={() => openProduct(product)} className="mr-4 text-sm font-semibold text-[#5E7665]">修改商品</button><button onClick={() => openAdjustment(String(product.id))} className="text-sm font-semibold text-[#5E7665]">調整庫存</button></td></tr>; }) : <tr><td colSpan={9} className="px-6 py-10 text-center text-[#8D877E]">找不到符合條件的商品。</td></tr>}</tbody></table></div></Card>{adjusting && <div className="fixed inset-0 z-50 flex items-end bg-[#292824]/35 sm:items-center sm:justify-center sm:p-6"><div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"><div className="flex items-start justify-between gap-4"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">STOCK ADJUSTMENT</p><h2 className="mt-2 text-xl font-semibold">調整庫存</h2><p className="mt-2 text-sm text-[#7D776E]">調整後會立即更新可售庫存並留下異動紀錄。</p></div><button onClick={() => setAdjusting(false)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7E2DB] text-lg">×</button></div><div className="mt-6 grid gap-4"><label className="text-sm font-semibold">商品<select value={productId} onChange={(event) => setProductId(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none">{catalog.map((product) => <option key={product.id} value={String(product.id)}>{product.sku}｜{product.name}</option>)}</select></label><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">異動數量<input type="number" value={quantity} onChange={(event) => setQuantity(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold">異動原因<select value={reason} onChange={(event) => setReason(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none"><option>盤點差異</option><option>採購入庫</option><option>損壞報廢</option><option>樣品領用</option><option>其他調整</option></select></label></div><label className="text-sm font-semibold">備註<input value={note} onChange={(event) => setNote(event.target.value)} placeholder="例如：實際盤點數量" className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label><div className="rounded-xl bg-[#F8F6F2] p-4 text-sm"><div className="flex justify-between"><span>目前可售庫存</span><b>{available} 件</b></div><div className="mt-2 flex justify-between"><span>調整後可售庫存</span><b className={valid ? "text-[#45634C]" : "text-[#A66932]"}>{available + delta} 件</b></div>{delta < 0 && !valid && <p className="mt-3 text-xs text-[#A66932]">扣除數量不可超過目前可售庫存。</p>}</div>{error && <p className="text-sm font-semibold text-[#A35F37]">{error}</p>}</div><div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Secondary onClick={() => setAdjusting(false)} disabled={saving}>取消</Secondary><Primary onClick={() => { void submit(); }} disabled={!valid || saving}>{saving ? "儲存中…" : "儲存調整"}</Primary></div></div></div>}</>;
}

function StockOverviewV2({ catalog, stock, openProduct, saveAdjustment, saveStockAdjustment }: { catalog: Product[]; stock: Record<string, number>; openProduct: (product: Product) => void; saveAdjustment?: (productId: string, quantity: number, reason: string, note: string) => Promise<void>; saveStockAdjustment?: (productId: string, quantity: number, reason: string, note: string) => Promise<void> }) {
  const applyAdjustment = saveAdjustment ?? saveStockAdjustment;
  const [query, setQuery] = useState("");
  const [adjusting, setAdjusting] = useState(false);
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("0");
  const [reason, setReason] = useState("盤點差異");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const stockOf = (product: Product) => stock[String(product.id)] ?? product.available;
  const visible = catalog.filter((product) => !query.trim() || [product.sku, product.name, product.country, product.category].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const selected = catalog.find((product) => String(product.id) === productId) ?? catalog[0];
  const delta = Number(quantity) || 0;
  const available = selected ? stockOf(selected) : 0;
  const valid = Boolean(selected) && delta !== 0 && available + delta >= 0;
  const openAdjustment = (id?: string) => {
    if (!catalog.length) { setNotice("請先新增商品，才能調整庫存。"); return; }
    setProductId(id ?? String(visible[0]?.id ?? catalog[0].id));
    setQuantity("0"); setNote(""); setError(""); setAdjusting(true);
  };
  const submit = async () => {
    if (!selected || !valid || !applyAdjustment) return;
    setSaving(true); setError("");
    try {
      await applyAdjustment(String(selected.id), delta, reason, note);
      setNotice(`${selected.name} 已${delta > 0 ? "增加" : "扣除"} ${Math.abs(delta)} 件。`);
      setAdjusting(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "無法調整庫存。");
    } finally { setSaving(false); }
  };
  const exportStock = () => {
    const rows = [["商品編號", "商品名稱", "分類", "實際在庫", "已保留", "預購中", "到貨中", "已售出", "可售庫存"], ...catalog.map((product) => [product.sku, product.name, `${product.country} · ${product.category}`, stockOf(product) + product.reserved, product.reserved, product.preorder, product.incoming, product.sold, stockOf(product)])];
    const csv = `\uFEFF${rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = "wobuy174_庫存總覽.csv"; link.click(); URL.revokeObjectURL(url);
  };

  return <>
    <Header eyebrow="STOCK OVERVIEW" title="庫存總覽" description="依商品顯示實際在庫、預購、保留、到貨、已售出與可售庫存；預購中不會扣除庫存。"><Secondary onClick={exportStock}>匯出庫存</Secondary><Primary onClick={() => openAdjustment()}>＋ 調整庫存</Primary></Header>
    {notice && <p className="mb-4 rounded-xl border border-[#D9E5DB] bg-[#EEF5EF] px-4 py-3 text-sm font-semibold text-[#45634C]">{notice}</p>}
    <Card className="overflow-hidden"><div className="flex flex-col gap-3 border-b border-[#F0EDE8] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"><Search value={query} onChange={setQuery} placeholder="搜尋商品編號、商品名稱或分類" /><span className="text-xs text-[#807A71]">顯示 {visible.length} 項商品</span></div><div className="divide-y divide-[#F0EDE8] md:hidden">{visible.length ? visible.map((product) => { const current = stockOf(product); return <article key={product.id} className="p-4"><div className="flex items-start justify-between gap-3"><button onClick={() => openProduct(product)} className="min-w-0 text-left"><b className="block truncate text-sm text-[#4A4640]">{product.name}</b><small className="mt-1 block truncate font-mono text-xs text-[#938D84]">{product.sku} · {product.specification || "未填規格"}</small></button><b className={`shrink-0 text-lg ${current <= product.safety ? "text-[#A66932]" : "text-[#45634C]"}`}>{current}</b></div><p className="mt-2 truncate text-xs text-[#746E65]">{product.country} · {product.category}{product.subcategory ? ` · ${product.subcategory}` : ""}</p><div className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-[#EAE6E0] text-center text-xs"><span className="bg-[#F8F6F2] px-2 py-3 text-[#817B72]">實際在庫<b className="mt-1 block text-sm text-[#403C36]">{current + product.reserved}</b></span><span className="bg-[#F8F6F2] px-2 py-3 text-[#817B72]">已保留<b className="mt-1 block text-sm text-[#403C36]">{product.reserved}</b></span><span className="bg-[#F8F6F2] px-2 py-3 text-[#817B72]">預購中<b className="mt-1 block text-sm text-[#A66932]">{product.preorder}</b></span><span className="bg-[#F8F6F2] px-2 py-3 text-[#817B72]">到貨中<b className="mt-1 block text-sm text-[#403C36]">{product.incoming || "—"}</b></span><span className="bg-[#F8F6F2] px-2 py-3 text-[#817B72]">已售出<b className="mt-1 block text-sm text-[#403C36]">{product.sold}</b></span><span className="bg-[#F8F6F2] px-2 py-3 text-[#817B72]">可售庫存<b className={`mt-1 block text-sm ${current <= product.safety ? "text-[#A66932]" : "text-[#45634C]"}`}>{current}</b></span></div><div className="mt-3 flex items-center justify-between"><button onClick={() => openProduct(product)} className="text-sm font-semibold text-[#5E7665]">修改商品</button><button onClick={() => openAdjustment(String(product.id))} className="text-sm font-semibold text-[#5E7665]">調整庫存</button></div></article>; }) : <p className="px-5 py-10 text-center text-sm text-[#8D877E]">找不到符合條件的商品。</p>}</div><div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[1210px] text-left text-sm"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">商品編號</th><th className="px-3 py-3">商品名稱</th><th className="px-3 py-3">分類</th><th className="px-3 py-3">實際在庫</th><th className="px-3 py-3">已保留</th><th className="px-3 py-3">預購中</th><th className="px-3 py-3">到貨中</th><th className="px-3 py-3">已售出</th><th className="px-3 py-3">可售庫存</th><th className="px-6 py-3 text-right">修改</th></tr></thead><tbody className="divide-y divide-[#F0EDE8]">{visible.length ? visible.map((product) => { const current = stockOf(product); return <tr key={product.id} className="hover:bg-[#FCFBF9]"><td className="px-6 py-4 font-mono text-xs text-[#6E695F]">{product.sku}</td><td className="px-3 py-4"><b className="block text-[#4A4640]">{product.name}</b><small className="mt-1 block text-xs text-[#938D84]">{product.specification}</small></td><td className="px-3 py-4 text-[#625D55]">{product.country} · {product.category}</td><td className="px-3 py-4">{current + product.reserved}</td><td className="px-3 py-4">{product.reserved}</td><td className="px-3 py-4 font-semibold text-[#A66932]">{product.preorder}</td><td className="px-3 py-4">{product.incoming || "—"}</td><td className="px-3 py-4">{product.sold}</td><td className={`px-3 py-4 font-bold ${current <= product.safety ? "text-[#A66932]" : "text-[#45634C]"}`}>{current}</td><td className="px-6 py-4 text-right"><button onClick={() => openProduct(product)} className="mr-4 text-sm font-semibold text-[#5E7665]">修改商品</button><button onClick={() => openAdjustment(String(product.id))} className="text-sm font-semibold text-[#5E7665]">調整庫存</button></td></tr>; }) : <tr><td colSpan={10} className="px-6 py-10 text-center text-[#8D877E]">找不到符合條件的商品。</td></tr>}</tbody></table></div></Card>
    {adjusting && <div className="fixed inset-0 z-50 flex items-end bg-[#292824]/35 sm:items-center sm:justify-center sm:p-6"><div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"><div className="flex items-start justify-between gap-4"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">STOCK ADJUSTMENT</p><h2 className="mt-2 text-xl font-semibold">調整庫存</h2><p className="mt-2 text-sm text-[#7D776E]">調整後會立即更新可售庫存並留下異動紀錄。</p></div><button onClick={() => setAdjusting(false)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7E2DB] text-lg">×</button></div><div className="mt-6 grid gap-4"><label className="text-sm font-semibold">商品<select value={productId} onChange={(event) => setProductId(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none">{catalog.map((product) => <option key={product.id} value={String(product.id)}>{product.sku}｜{product.name}</option>)}</select></label><div className="grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold">異動數量<input type="number" value={quantity} onChange={(event) => setQuantity(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold">異動原因<select value={reason} onChange={(event) => setReason(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none"><option>盤點差異</option><option>採購入庫</option><option>損壞報廢</option><option>樣品領用</option><option>其他調整</option></select></label></div><label className="text-sm font-semibold">備註<input value={note} onChange={(event) => setNote(event.target.value)} placeholder="例如：實際盤點數量" className="mt-2 h-11 w-full rounded-xl border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label><div className="rounded-xl bg-[#F8F6F2] p-4 text-sm"><div className="flex justify-between"><span>目前可售庫存</span><b>{available} 件</b></div><div className="mt-2 flex justify-between"><span>調整後可售庫存</span><b className={valid ? "text-[#45634C]" : "text-[#A66932]"}>{available + delta} 件</b></div>{delta < 0 && !valid && <p className="mt-3 text-xs text-[#A66932]">扣除數量不可超過目前可售庫存。</p>}</div>{error && <p className="text-sm font-semibold text-[#A35F37]">{error}</p>}</div><div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Secondary onClick={() => setAdjusting(false)} disabled={saving}>取消</Secondary><Primary onClick={() => { void submit(); }} disabled={!valid || saving}>{saving ? "儲存中…" : "儲存調整"}</Primary></div></div></div>}
  </>;
}

function PurchasesPage({ go, onInventoryChanged }: { go: (view: View) => void; onInventoryChanged: () => Promise<void> }) {
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<PurchaseOrder | null>(null);
  const [receiptQuantities, setReceiptQuantities] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const loadPurchaseOrders = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/purchase-orders");
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法讀取採購單。");
      setPurchaseOrders(result.purchaseOrders ?? []);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法讀取採購單。");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void loadPurchaseOrders(); }, []);
  const openReceipt = (purchaseOrder: PurchaseOrder) => {
    setReceipt(purchaseOrder);
    setReceiptQuantities(Object.fromEntries(purchaseOrder.purchase_order_items.map((item) => [item.id, "0"])));
    setError("");
  };
  const saveReceipt = async () => {
    if (!receipt) return;
    const items = receipt.purchase_order_items.map((item) => ({ itemId: item.id, quantity: Number(receiptQuantities[item.id]) || 0 })).filter((item) => item.quantity > 0);
    if (!items.length) { setError("請至少填寫一項收貨數量。"); return; }
    setSaving(true);
    setError("");
    try {
      const response = await fetch(`/api/purchase-orders/${receipt.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "receive", items }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法完成收貨。");
      setPurchaseOrders((previous) => previous.map((item) => item.id === receipt.id ? result.purchaseOrder : item));
      setReceipt(null);
      await onInventoryChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法完成收貨。");
    } finally {
      setSaving(false);
    }
  };
  const toneFor = (status: PurchaseOrder["status"]): Tone => status === "已完成" ? "green" : status === "部分收貨" ? "orange" : status === "已取消" ? "stone" : "blue";
  const formatDate = (value: string | null | undefined) => value ? value.replaceAll("-", "/") : "未設定";
  return <><Header eyebrow="PURCHASING" title="採購與供應商" description="建立採購單後列入到貨中；收貨入庫會同步增加商品可售庫存。"><Primary onClick={() => go("newPurchase")}>＋ 建立採購單</Primary></Header>{error && !receipt && <Card className="mb-5 border-[#F0D6C2] bg-[#FFF7F0] p-4 text-sm font-semibold text-[#9B562A]">{error}</Card>}<div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]"><Card className="overflow-hidden"><div className="flex items-center justify-between border-b border-[#F0EDE8] p-5 sm:p-6"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PURCHASE ORDERS</p><h2 className="mt-2 text-xl font-semibold">採購單與收貨作業</h2></div><button onClick={() => { void loadPurchaseOrders(); }} className="text-sm font-semibold text-[#5E7665]">重新整理</button></div><div className="divide-y divide-[#F0EDE8]">{loading ? <p className="p-6 text-sm text-[#8D877E]">載入採購單中…</p> : purchaseOrders.length ? purchaseOrders.map((purchaseOrder) => <article key={purchaseOrder.id} className="p-5 sm:p-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex items-center gap-2"><b className="text-base text-[#403C36]">{purchaseOrder.purchase_number}</b><Pill tone={toneFor(purchaseOrder.status)}>{purchaseOrder.status}</Pill></div><p className="mt-2 text-sm font-semibold text-[#5A554D]">{purchaseOrder.supplier_name}</p><p className="mt-1 text-xs text-[#938D84]">預計到貨 {formatDate(purchaseOrder.expected_arrival_date)} · {purchaseOrder.payment_terms || "未設定付款條件"}</p></div><div className="flex items-center gap-3 sm:text-right"><span className="text-sm font-semibold">{currency(purchaseOrder.total)}</span>{purchaseOrder.status !== "已完成" && purchaseOrder.status !== "已取消" && <Secondary onClick={() => openReceipt(purchaseOrder)}>收貨入庫</Secondary>}</div></div><div className="mt-4 rounded-xl bg-[#F8F6F2] px-4 py-3 text-xs text-[#706A61]">{purchaseOrder.purchase_order_items.map((item) => `${item.product_name} 已收 ${item.received_quantity}/${item.quantity}`).join("　")}</div></article>) : <p className="p-8 text-center text-sm text-[#8D877E]">尚無採購單。請先建立第一張採購單。</p>}</div></Card><Card className="h-fit p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">SUPPLIERS</p><h2 className="mt-2 text-xl font-semibold">供應商管理</h2><p className="mt-2 text-sm leading-6 text-[#898379]">先建立供應商，再建立對應的採購單；供應商與採購資料會保留在資料庫。</p><Secondary onClick={() => go("suppliers")} className="mt-6 w-full">管理供應商</Secondary></Card></div>{receipt && <div className="fixed inset-0 z-50 flex items-end bg-[#292824]/35 sm:items-center sm:justify-center sm:p-6"><div role="dialog" aria-modal="true" aria-labelledby="receipt-title" className="w-full max-w-2xl rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"><div className="flex items-start justify-between gap-4"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">RECEIVE PURCHASE ORDER</p><h2 id="receipt-title" className="mt-2 text-xl font-semibold">收貨入庫</h2><p className="mt-2 text-sm leading-6 text-[#7D776E]">{receipt.purchase_number} · 請填寫本次實際收貨數量。儲存後可售庫存會立即增加。</p></div><button aria-label="關閉收貨視窗" onClick={() => setReceipt(null)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7E2DB] text-lg text-[#777168]">×</button></div><div className="mt-6 divide-y divide-[#F0EDE8] rounded-xl border border-[#ECE8E2]">{receipt.purchase_order_items.map((item) => { const remaining = item.quantity - item.received_quantity; return <div key={item.id} className="grid gap-3 p-4 sm:grid-cols-[1fr_120px]"><div><b className="block text-sm">{item.product_name}</b><p className="mt-1 text-xs text-[#8D877E]">訂購 {item.quantity} · 已收 {item.received_quantity} · 尚可收 {remaining}</p></div><label className="text-xs font-semibold text-[#7C766D]">本次收貨<input type="number" min="0" max={remaining} value={receiptQuantities[item.id] ?? "0"} onChange={(event) => setReceiptQuantities((previous) => ({ ...previous, [item.id]: event.target.value }))} disabled={remaining === 0} className="mt-1 h-10 w-full rounded-lg border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none disabled:opacity-40" /></label></div>; })}</div>{error && <p className="mt-4 text-sm font-semibold text-[#A35F37]">{error}</p>}<div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Secondary onClick={() => setReceipt(null)} disabled={saving}>取消</Secondary><Primary onClick={() => { void saveReceipt(); }} disabled={saving}>{saving ? "收貨中…" : "確認收貨並入庫"}</Primary></div></div></div>}</>;
}

function NewPurchase({ catalog, back, openSuppliers, onCreated }: { catalog: Product[]; back: () => void; openSuppliers: () => void; onCreated: () => Promise<void> }) {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [unitCosts, setUnitCosts] = useState<Record<string, number>>({});
  const [purchaseNumber, setPurchaseNumber] = useState("產生中…");
  const [expectedArrivalDate, setExpectedArrivalDate] = useState(taipeiToday);
  const [paymentTerms, setPaymentTerms] = useState("貨到付款");
  const [submitted, setSubmitted] = useState<PurchaseOrder | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { setUnitCosts((previous) => ({ ...Object.fromEntries(catalog.map((product) => [String(product.id), product.cost])), ...previous })); }, [catalog]);
  useEffect(() => {
    let active = true;
    const loadFormData = async () => {
      try {
        const [supplierResponse, numberResponse] = await Promise.all([fetch("/api/suppliers"), fetch(`/api/purchase-orders?nextFor=${taipeiToday()}`)]);
        const supplierResult = await supplierResponse.json();
        const numberResult = await numberResponse.json();
        if (active && supplierResponse.ok) { setSuppliers(supplierResult.suppliers ?? []); setSupplierId(supplierResult.suppliers?.[0]?.id ?? ""); }
        if (active && numberResponse.ok) setPurchaseNumber(numberResult.purchaseNumber ?? "自動產生");
      } catch {
        if (active) setError("無法載入供應商或採購單編號。請稍後再試。");
      }
    };
    void loadFormData();
    return () => { active = false; };
  }, []);
  const selected = catalog.filter((product) => (quantities[String(product.id)] ?? 0) > 0);
  const total = selected.reduce((sum, product) => sum + (unitCosts[String(product.id)] ?? product.cost) * (quantities[String(product.id)] ?? 0), 0);
  const updateQuantity = (id: string, value: string) => setQuantities((previous) => ({ ...previous, [id]: Math.max(0, Number(value) || 0) }));
  const createPurchaseOrder = async () => {
    if (!selected.length) { setError("請至少填寫一項商品的採購數量。"); return; }
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/purchase-orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ purchaseNumber: purchaseNumber.startsWith("PO-") ? purchaseNumber : "", supplierId, expectedArrivalDate, paymentTerms, items: selected.map((product) => ({ productId: String(product.id), unitCost: unitCosts[String(product.id)] ?? product.cost, quantity: quantities[String(product.id)] })) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法建立採購單。");
      setSubmitted(result.purchaseOrder);
      await onCreated();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法建立採購單。");
    } finally {
      setSaving(false);
    }
  };
  return <><Header eyebrow="NEW PURCHASE ORDER" title="建立採購單" description="建立後會列入到貨中；完成收貨時才會增加可售庫存。"><Secondary onClick={back}>← 返回採購與供應商</Secondary></Header>{submitted && <Card className="mb-5 border-[#D9E5DB] bg-[#EEF5EF] p-5"><b className="block text-[#34563D]">採購單已建立</b><small className="mt-1 block text-sm text-[#57735D]">採購單 {submitted.purchase_number} 已寫入資料庫，商品數量已列入到貨中。</small></Card>}{error && <Card className="mb-5 border-[#F0D6C2] bg-[#FFF7F0] p-5 text-sm font-semibold text-[#9B562A]">{error}</Card>}<div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]"><div className="space-y-5"><Card className="p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PURCHASE INFORMATION</p><h2 className="mt-2 text-xl font-semibold">採購資訊</h2><div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold text-[#575149]">採購單編號<input value={purchaseNumber} readOnly className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#F4F1EC] px-3 text-sm font-normal text-[#756F66] outline-none" /></label><label className="text-sm font-semibold text-[#575149]">預計到貨日期<input type="date" value={expectedArrivalDate} onChange={(event) => setExpectedArrivalDate(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold text-[#575149]">供應商<select value={supplierId} onChange={(event) => setSupplierId(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none"><option value="">請選擇供應商</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name} · {supplier.country}</option>)}</select>{!suppliers.length && <button onClick={openSuppliers} className="mt-2 text-xs font-semibold text-[#5E7665]">＋ 先建立供應商</button>}</label><label className="text-sm font-semibold text-[#575149]">付款條件<input value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)} placeholder="例如：貨到付款、月結 30 天" className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label></div></Card><Card className="overflow-hidden"><div className="border-b border-[#F0EDE8] p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">ITEMS</p><h2 className="mt-2 text-xl font-semibold">採購商品</h2></div><div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">商品</th><th className="px-3 py-3">商品種類</th><th className="px-3 py-3">採購成本</th><th className="px-3 py-3">數量</th><th className="px-6 py-3 text-right">小計</th></tr></thead><tbody className="divide-y divide-[#F0EDE8] text-sm">{catalog.length ? catalog.map((product) => { const id = String(product.id); const unitCost = unitCosts[id] ?? product.cost; const quantity = quantities[id] ?? 0; return <tr key={id}><td className="px-6 py-4"><b className="block text-[#4A4640]">{product.name}</b><small className="mt-1 block text-xs text-[#938D84]">{product.specification}</small></td><td className="px-3 py-4 text-[#726C63]">{product.country} · {product.category}</td><td className="px-3 py-4"><input type="number" min="0" value={unitCost} onChange={(event) => setUnitCosts((previous) => ({ ...previous, [id]: Math.max(0, Number(event.target.value) || 0) }))} className="h-9 w-24 rounded-lg border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm outline-none" /></td><td className="px-3 py-4"><input type="number" min="0" value={quantity} onChange={(event) => updateQuantity(id, event.target.value)} className="h-9 w-20 rounded-lg border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm outline-none" /></td><td className="px-6 py-4 text-right font-semibold">{currency(unitCost * quantity)}</td></tr>; }) : <tr><td colSpan={5} className="px-6 py-10 text-center text-[#8D877E]">尚無資料庫商品，請先建立或匯入商品。</td></tr>}</tbody></table></div></Card></div><aside className="h-fit rounded-2xl border border-[#E9E5DF] bg-white p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PURCHASE SUMMARY</p><h2 className="mt-2 text-xl font-semibold">採購摘要</h2><p className="mt-2 text-sm text-[#807A72]">供應商：{suppliers.find((supplier) => supplier.id === supplierId)?.name ?? "尚未選擇"}</p><div className="mt-5 space-y-3 border-y border-[#F0EDE8] py-5">{selected.length ? selected.map((product) => <div key={product.id} className="flex justify-between gap-3 text-sm"><span className="min-w-0"><b className="block truncate">{product.name}</b><small className="mt-1 block text-xs text-[#938D84]">× {quantities[String(product.id)]}</small></span><b className="shrink-0">{currency((unitCosts[String(product.id)] ?? product.cost) * (quantities[String(product.id)] ?? 0))}</b></div>) : <p className="text-sm text-[#938D84]">尚未選擇採購商品。</p>}</div><div className="mt-5 flex justify-between text-base font-semibold"><span>預計採購總額</span><b>{currency(total)}</b></div><Primary onClick={() => { void createPurchaseOrder(); }} disabled={saving || !supplierId || !selected.length} className="mt-6 w-full">{saving ? "建立中…" : "建立採購單"}</Primary></aside></div></>;
}

function LegacyPurchasesPageV2({ go, onInventoryChanged, onEdit }: { go: (view: View) => void; onInventoryChanged: () => Promise<void>; onEdit: (purchase: PurchaseOrder) => void }) {
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<PurchaseOrder | null>(null);
  const [receiptQuantities, setReceiptQuantities] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const load = async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/purchase-orders");
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法讀取採購單。");
      setPurchaseOrders(result.purchaseOrders ?? []);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "無法讀取採購單。"); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  const formatDate = (value: string | null | undefined) => value ? value.replaceAll("-", "/") : "未設定";
  const openReceipt = (purchase: PurchaseOrder) => {
    setReceipt(purchase);
    setReceiptQuantities(Object.fromEntries(purchase.purchase_order_items.map((item) => [item.id, String(Math.max(0, item.quantity - item.received_quantity))])));
    setError("");
  };
  const receive = async () => {
    if (!receipt) return;
    const items = receipt.purchase_order_items.map((item) => ({ itemId: item.id, quantity: Number(receiptQuantities[item.id]) || 0 })).filter((item) => item.quantity > 0);
    if (!items.length) { setError("請至少填寫一項本次到貨數量。"); return; }
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/purchase-orders/${receipt.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "receive", items }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法確認到貨。");
      setPurchaseOrders((previous) => previous.map((item) => item.id === receipt.id ? result.purchaseOrder : item));
      setReceipt(null);
      await onInventoryChanged();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "無法確認到貨。"); }
    finally { setSaving(false); }
  };
  const toneFor = (status: PurchaseOrder["status"]): Tone => status === "已完成" ? "green" : status === "部分收貨" ? "orange" : status === "已取消" ? "stone" : "blue";
  return <><Header eyebrow="PURCHASING" title="採購與供應商" description="採購單建立後僅列為到貨中；確認實際到貨並入庫後，才會增加可售庫存。"><Primary onClick={() => go("newPurchase")}>＋ 建立採購單</Primary></Header>{error && !receipt && <Card className="mb-5 border-[#F0D6C2] bg-[#FFF7F0] p-4 text-sm font-semibold text-[#9B562A]">{error}</Card>}<div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]"><Card className="overflow-hidden"><div className="flex items-center justify-between border-b border-[#F0EDE8] p-5 sm:p-6"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PURCHASE ORDERS</p><h2 className="mt-2 text-xl font-semibold">採購單與到貨入庫</h2></div><button onClick={() => { void load(); }} className="text-sm font-semibold text-[#5E7665]">重新整理</button></div><div className="divide-y divide-[#F0EDE8]">{loading ? <p className="p-6 text-sm text-[#8D877E]">載入採購單中…</p> : purchaseOrders.length ? purchaseOrders.map((purchase) => { const canEdit = !["已完成", "已取消"].includes(purchase.status) && !purchase.purchase_order_items.some((item) => item.received_quantity > 0); return <article key={purchase.id} className="p-5 sm:p-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><div className="flex flex-wrap items-center gap-2"><b className="text-base text-[#403C36]">{purchase.purchase_number}</b><Pill tone={toneFor(purchase.status)}>{purchase.status}</Pill></div><p className="mt-2 text-sm font-semibold text-[#5A554D]">{purchase.supplier_name}</p><p className="mt-1 text-xs text-[#938D84]">下單時間 {formatDate(purchase.order_date)}　·　到貨時間 {formatDate(purchase.arrival_date ?? purchase.expected_arrival_date)}　·　{purchase.payment_terms || "未設定交易方式"}</p></div><div className="flex flex-wrap items-center gap-2 sm:justify-end"><span className="mr-1 text-sm font-semibold">{currency(purchase.total)}</span>{canEdit && <Secondary onClick={() => onEdit(purchase)}>修改採購單</Secondary>}{purchase.status !== "已完成" && purchase.status !== "已取消" && <Primary onClick={() => openReceipt(purchase)}>確認到貨並入庫</Primary>}</div></div><div className="mt-4 rounded-xl bg-[#F8F6F2] px-4 py-3 text-xs text-[#706A61]">{purchase.purchase_order_items.map((item) => `${item.product_name}｜已到貨 ${item.received_quantity}/${item.quantity}`).join("　")}</div>{!canEdit && purchase.status !== "已完成" && purchase.status !== "已取消" && <p className="mt-3 text-xs text-[#938D84]">已有到貨紀錄，為避免庫存異動不一致，商品明細不可再修改。</p>}</article>; }) : <p className="p-8 text-center text-sm text-[#8D877E]">尚無採購單。請先建立第一張採購單。</p>}</div></Card><Card className="h-fit p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">SUPPLIERS</p><h2 className="mt-2 text-xl font-semibold">供應商管理</h2><p className="mt-2 text-sm leading-6 text-[#898379]">先建立供應商，再選擇商品貨號建立採購單。</p><Secondary onClick={() => go("suppliers")} className="mt-6 w-full">管理供應商</Secondary></Card></div>{receipt && <div className="fixed inset-0 z-50 flex items-end bg-[#292824]/35 sm:items-center sm:justify-center sm:p-6"><div role="dialog" aria-modal="true" className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6"><div className="flex items-start justify-between gap-4"><div><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">RECEIVE PURCHASE ORDER</p><h2 className="mt-2 text-xl font-semibold">確認到貨並入庫</h2><p className="mt-2 text-sm leading-6 text-[#7D776E]">請輸入本次實際到貨數量。儲存後才會增加商品可售庫存。</p></div><button onClick={() => setReceipt(null)} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7E2DB] text-lg">×</button></div><div className="mt-6 divide-y divide-[#F0EDE8] rounded-xl border border-[#ECE8E2]">{receipt.purchase_order_items.map((item) => { const remaining = item.quantity - item.received_quantity; return <div key={item.id} className="grid gap-3 p-4 sm:grid-cols-[1fr_120px]"><div><b className="block text-sm">{item.product_name}</b><p className="mt-1 text-xs text-[#8D877E]">訂購 {item.quantity} · 已到貨 {item.received_quantity} · 尚待到貨 {remaining}</p></div><label className="text-xs font-semibold text-[#7C766D]">本次到貨<input type="number" min="0" max={remaining} value={receiptQuantities[item.id] ?? "0"} onChange={(event) => setReceiptQuantities((previous) => ({ ...previous, [item.id]: event.target.value }))} disabled={remaining === 0} className="mt-1 h-10 w-full rounded-lg border border-[#E5E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label></div>; })}</div>{error && <p className="mt-4 text-sm font-semibold text-[#A35F37]">{error}</p>}<div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Secondary onClick={() => setReceipt(null)} disabled={saving}>取消</Secondary><Primary onClick={() => { void receive(); }} disabled={saving}>{saving ? "入庫中…" : "確認到貨並入庫"}</Primary></div></div></div>}</>;
}

function NewPurchaseV2({ catalog, initialPurchase, back, openSuppliers, onSaved }: { catalog: Product[]; initialPurchase: PurchaseOrder | null; back: () => void; openSuppliers: () => void; onSaved: () => Promise<void> }) {
  const editing = Boolean(initialPurchase);
  const initialLines = Object.fromEntries((initialPurchase?.purchase_order_items ?? []).filter((item) => item.product_id).map((item) => [String(item.product_id), item.quantity]));
  const initialCosts = Object.fromEntries((initialPurchase?.purchase_order_items ?? []).filter((item) => item.product_id).map((item) => [String(item.product_id), item.unit_cost]));
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState(initialPurchase?.supplier_id ?? "");
  const [purchaseNumber, setPurchaseNumber] = useState(initialPurchase?.purchase_number ?? "產生中…");
  const [orderDate, setOrderDate] = useState(initialPurchase?.order_date ?? taipeiToday());
  const [arrivalDate, setArrivalDate] = useState(initialPurchase?.arrival_date ?? initialPurchase?.expected_arrival_date ?? "");
  const [paymentTerms, setPaymentTerms] = useState(initialPurchase?.payment_terms ?? "貨到付款");
  const [lines, setLines] = useState<Record<string, number>>(initialLines);
  const [unitCosts, setUnitCosts] = useState<Record<string, number>>(initialCosts);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setUnitCosts((previous) => ({ ...Object.fromEntries(catalog.map((product) => [String(product.id), product.cost])), ...previous })); }, [catalog]);
  useEffect(() => { let active = true; void (async () => { try { const supplierResponse = await fetch("/api/suppliers"); const supplierResult = await supplierResponse.json(); if (active && supplierResponse.ok) { setSuppliers(supplierResult.suppliers ?? []); setSupplierId((current) => current || supplierResult.suppliers?.[0]?.id || ""); } } catch { if (active) setError("無法載入供應商資料。請稍後再試。"); } })(); return () => { active = false; }; }, []);
  useEffect(() => { if (editing) return; let active = true; void (async () => { try { const response = await fetch(`/api/purchase-orders?nextFor=${orderDate}`); const result = await response.json(); if (active && response.ok) setPurchaseNumber(result.purchaseNumber ?? "自動產生"); else if (active) setError(result.message ?? "無法產生採購單編號。"); } catch { if (active) setError("無法產生採購單編號。請稍後再試。"); } })(); return () => { active = false; }; }, [editing, orderDate]);
  const selected = catalog.filter((product) => (lines[String(product.id)] ?? 0) > 0);
  const addProduct = (productId: string) => { if (!productId || lines[productId]) return; setLines((previous) => ({ ...previous, [productId]: 1 })); };
  const removeProduct = (id: string) => setLines((previous) => { const next = { ...previous }; delete next[id]; return next; });
  const total = selected.reduce((sum, product) => sum + (unitCosts[String(product.id)] ?? product.cost) * (lines[String(product.id)] ?? 0), 0);
  const save = async () => { if (!supplierId || !selected.length) { setError(!supplierId ? "請選擇供應商。" : "請至少選擇一項採購商品。"); return; } setSaving(true); setError(""); try { const body = { purchaseNumber: purchaseNumber.startsWith("PO-") ? purchaseNumber : "", supplierId, orderDate, arrivalDate, paymentTerms, items: selected.map((product) => ({ productId: String(product.id), unitCost: unitCosts[String(product.id)] ?? product.cost, quantity: lines[String(product.id)] })) }; const response = await fetch(editing ? `/api/purchase-orders/${initialPurchase!.id}` : "/api/purchase-orders", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(editing ? { action: "update", ...body } : body) }); const result = await response.json(); if (!response.ok) throw new Error(result.message ?? "無法儲存採購單。"); await onSaved(); back(); } catch (reason) { setError(reason instanceof Error ? reason.message : "無法儲存採購單。"); } finally { setSaving(false); } };
  const unselected = catalog.filter((product) => !lines[String(product.id)]);
  return <><Header eyebrow={editing ? "EDIT PURCHASE ORDER" : "NEW PURCHASE ORDER"} title={editing ? "修改採購單" : "建立採購單"} description="建立或修改採購單只會列為到貨中；確認實際到貨並入庫後，才會增加可售庫存。"><Secondary onClick={back}>← 返回採購與供應商</Secondary></Header>{error && <Card className="mb-5 border-[#F0D6C2] bg-[#FFF7F0] p-4 text-sm font-semibold text-[#9B562A]">{error}</Card>}<div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_330px]"><div className="space-y-5"><Card className="p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PURCHASE INFORMATION</p><h2 className="mt-2 text-xl font-semibold">採購資訊</h2><div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="text-sm font-semibold text-[#575149]">採購單編號<input value={purchaseNumber} readOnly={!editing} onChange={(event) => setPurchaseNumber(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none read-only:bg-[#F4F1EC]" /></label><label className="text-sm font-semibold text-[#575149]">下單時間<input type="date" value={orderDate} onChange={(event) => setOrderDate(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold text-[#575149]">到貨時間<input type="date" value={arrivalDate} onChange={(event) => setArrivalDate(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold text-[#575149]">供應商<select value={supplierId} onChange={(event) => setSupplierId(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none"><option value="">請選擇供應商</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name} · {supplier.country}</option>)}</select>{!suppliers.length && <button onClick={openSuppliers} className="mt-2 text-xs font-semibold text-[#5E7665]">＋ 先建立供應商</button>}</label><label className="text-sm font-semibold text-[#575149] sm:col-span-2">交易方式／付款條件<input value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)} placeholder="例如：轉帳全額付款、貨到付款" className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label></div></Card><Card className="overflow-hidden"><div className="border-b border-[#F0EDE8] p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">ITEMS</p><h2 className="mt-2 text-xl font-semibold">採購商品</h2><div className="mt-4"><ProductSearchAdd products={unselected} onAdd={(product) => addProduct(String(product.id))} placeholder="搜尋貨號、商品名稱或分類後加入採購單" /></div></div><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">貨號</th><th className="px-3 py-3">商品名稱</th><th className="px-3 py-3">分類</th><th className="px-3 py-3">採購成本</th><th className="px-3 py-3">數量</th><th className="px-6 py-3 text-right">操作</th></tr></thead><tbody className="divide-y divide-[#F0EDE8] text-sm">{selected.length ? selected.map((product) => { const id = String(product.id); return <tr key={id}><td className="px-6 py-4 font-mono text-xs text-[#6E695F]">{product.sku}</td><td className="px-3 py-4"><b>{product.name}</b><small className="mt-1 block text-xs text-[#938D84]">{product.specification}</small></td><td className="px-3 py-4 text-[#726C63]">{product.country} · {product.category}</td><td className="px-3 py-4"><input type="number" min="0" value={unitCosts[id] ?? product.cost} onChange={(event) => setUnitCosts((previous) => ({ ...previous, [id]: Math.max(0, Number(event.target.value) || 0) }))} className="h-9 w-24 rounded-lg border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm outline-none" /></td><td className="px-3 py-4"><input type="number" min="1" value={lines[id]} onChange={(event) => { const quantity = Math.max(0, Number(event.target.value) || 0); if (!quantity) removeProduct(id); else setLines((previous) => ({ ...previous, [id]: quantity })); }} className="h-9 w-20 rounded-lg border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm outline-none" /></td><td className="px-6 py-4 text-right"><button onClick={() => removeProduct(id)} className="text-sm font-semibold text-[#A35F37]">移除</button></td></tr>; }) : <tr><td colSpan={6} className="px-6 py-10 text-center text-[#8D877E]">請用貨號選擇要採購的商品。</td></tr>}</tbody></table></div></Card></div><aside className="h-fit rounded-2xl border border-[#E9E5DF] bg-white p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PURCHASE SUMMARY</p><h2 className="mt-2 text-xl font-semibold">採購摘要</h2><p className="mt-2 text-sm text-[#807A72]">供應商：{suppliers.find((supplier) => supplier.id === supplierId)?.name ?? "尚未選擇"}</p><div className="mt-5 space-y-3 border-y border-[#F0EDE8] py-5">{selected.length ? selected.map((product) => <div key={product.id} className="flex justify-between gap-3 text-sm"><span><b className="block">{product.name}</b><small className="mt-1 block text-xs text-[#938D84]">{product.sku} · × {lines[String(product.id)]}</small></span><b>{currency((unitCosts[String(product.id)] ?? product.cost) * lines[String(product.id)])}</b></div>) : <p className="text-sm text-[#938D84]">尚未選擇採購商品。</p>}</div><div className="mt-5 flex justify-between text-base font-semibold"><span>採購總額</span><b>{currency(total)}</b></div><Primary onClick={() => { void save(); }} disabled={saving || !supplierId || !selected.length} className="mt-6 w-full">{saving ? "儲存中…" : editing ? "儲存採購單修改" : "建立採購單"}</Primary></aside></div></>;
}

function NewPurchaseForeignCosts({ catalog, initialPurchase, back, openSuppliers, onSaved }: { catalog: Product[]; initialPurchase: PurchaseOrder | null; back: () => void; openSuppliers: () => void; onSaved: () => Promise<void> }) {
  const editing = Boolean(initialPurchase);
  const initialLines = Object.fromEntries((initialPurchase?.purchase_order_items ?? []).filter((item) => item.product_id).map((item) => [String(item.product_id), item.quantity]));
  const initialCosts = Object.fromEntries((initialPurchase?.purchase_order_items ?? []).filter((item) => item.product_id).map((item) => [String(item.product_id), item.unit_cost]));
  const initialLocalCosts = Object.fromEntries((initialPurchase?.purchase_order_items ?? []).filter((item) => item.product_id).map((item) => [String(item.product_id), item.local_unit_cost ?? 0]));
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierId, setSupplierId] = useState(initialPurchase?.supplier_id ?? "");
  const [purchaseNumber, setPurchaseNumber] = useState(initialPurchase?.purchase_number ?? "產生中…");
  const [orderDate, setOrderDate] = useState(initialPurchase?.order_date ?? taipeiToday());
  const [arrivalDate, setArrivalDate] = useState(initialPurchase?.arrival_date ?? initialPurchase?.expected_arrival_date ?? "");
  const [paymentTerms, setPaymentTerms] = useState(initialPurchase?.payment_terms ?? "貨到付款");
  const [currencyCode, setCurrencyCode] = useState(initialPurchase?.currency_code || "KRW");
  const [shippingFee, setShippingFee] = useState(String(initialPurchase?.shipping_fee ?? 0));
  const [lines, setLines] = useState<Record<string, number>>(initialLines);
  const [unitCosts, setUnitCosts] = useState<Record<string, number>>(initialCosts);
  const [localUnitCosts, setLocalUnitCosts] = useState<Record<string, number>>(initialLocalCosts);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inputClass = "mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none";
  const currencyLabel = localCurrencyOptions.find((currencyOption) => currencyOption.code === currencyCode)?.label ?? currencyCode;

  useEffect(() => {
    setUnitCosts((previous) => ({ ...Object.fromEntries(catalog.map((product) => [String(product.id), product.cost])), ...previous }));
  }, [catalog]);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const supplierResponse = await fetch("/api/suppliers");
        const supplierResult = await supplierResponse.json();
        if (active && supplierResponse.ok) {
          setSuppliers(supplierResult.suppliers ?? []);
          setSupplierId((current) => current || supplierResult.suppliers?.[0]?.id || "");
        }
      } catch {
        if (active) setError("無法載入供應商資料。請稍後再試。");
      }
    })();
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (editing) return;
    let active = true;
    void (async () => {
      try {
        const response = await fetch(`/api/purchase-orders?nextFor=${orderDate}`);
        const result = await response.json();
        if (active && response.ok) setPurchaseNumber(result.purchaseNumber ?? "自動產生");
        else if (active) setError(result.message ?? "無法產生採購單編號。");
      } catch {
        if (active) setError("無法產生採購單編號。請稍後再試。");
      }
    })();
    return () => { active = false; };
  }, [editing, orderDate]);

  const selected = catalog.filter((product) => (lines[String(product.id)] ?? 0) > 0);
  const localProductTotal = selected.reduce((sum, product) => sum + (localUnitCosts[String(product.id)] ?? 0) * (lines[String(product.id)] ?? 0), 0);
  const taiwanCostTotal = selected.reduce((sum, product) => sum + (unitCosts[String(product.id)] ?? product.cost) * (lines[String(product.id)] ?? 0), 0);
  const shippingAmount = Math.max(0, Number(shippingFee) || 0);
  const localTotal = localProductTotal + shippingAmount;
  const addProduct = (productId: string) => {
    if (!productId || lines[productId]) return;
    setLines((previous) => ({ ...previous, [productId]: 1 }));
    setLocalUnitCosts((previous) => ({ ...previous, [productId]: previous[productId] ?? 0 }));
  };
  const removeProduct = (id: string) => setLines((previous) => {
    const next = { ...previous };
    delete next[id];
    return next;
  });
  const save = async () => {
    if (!supplierId || !selected.length) {
      setError(!supplierId ? "請選擇供應商。" : "請至少選擇一項採購商品。");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const body = {
        purchaseNumber: purchaseNumber.startsWith("PO-") ? purchaseNumber : "",
        supplierId,
        orderDate,
        arrivalDate,
        paymentTerms,
        currencyCode,
        shippingFee: shippingAmount,
        items: selected.map((product) => ({
          productId: String(product.id),
          unitCost: unitCosts[String(product.id)] ?? product.cost,
          localUnitCost: Math.max(0, localUnitCosts[String(product.id)] ?? 0),
          quantity: lines[String(product.id)],
        })),
      };
      const response = await fetch(editing ? `/api/purchase-orders/${initialPurchase!.id}` : "/api/purchase-orders", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { action: "update", ...body } : body),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法儲存採購單。");
      await onSaved();
      back();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法儲存採購單。");
    } finally {
      setSaving(false);
    }
  };
  const unselected = catalog.filter((product) => !lines[String(product.id)]);

  return <>
    <Header eyebrow={editing ? "EDIT PURCHASE ORDER" : "NEW PURCHASE ORDER"} title={editing ? "修改採購單" : "建立採購單"} description="採購單可同時記錄台幣成本、當地貨幣成本與運費；確認實際到貨並入庫後，才會增加可售庫存。"><Secondary onClick={back}>← 返回採購與供應商</Secondary></Header>
    {error && <Card className="mb-5 border-[#F0D6C2] bg-[#FFF7F0] p-4 text-sm font-semibold text-[#9B562A]">{error}</Card>}
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_350px]">
      <div className="space-y-5">
        <Card className="p-5 sm:p-6">
          <p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PURCHASE INFORMATION</p>
          <h2 className="mt-2 text-xl font-semibold">採購資訊</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold text-[#575149]">採購單編號<input value={purchaseNumber} readOnly={!editing} onChange={(event) => setPurchaseNumber(event.target.value)} className={`${inputClass} read-only:bg-[#F4F1EC]`} /></label>
            <label className="text-sm font-semibold text-[#575149]">下單時間<input type="date" value={orderDate} onChange={(event) => setOrderDate(event.target.value)} className={inputClass} /></label>
            <label className="text-sm font-semibold text-[#575149]">到貨時間<input type="date" value={arrivalDate} onChange={(event) => setArrivalDate(event.target.value)} className={inputClass} /></label>
            <label className="text-sm font-semibold text-[#575149]">供應商<select value={supplierId} onChange={(event) => setSupplierId(event.target.value)} className={inputClass}><option value="">請選擇供應商</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name} · {supplier.country}</option>)}</select>{!suppliers.length && <button onClick={openSuppliers} className="mt-2 text-xs font-semibold text-[#5E7665]">＋ 先建立供應商</button>}</label>
            <label className="text-sm font-semibold text-[#575149]">當地幣別<select value={currencyCode} onChange={(event) => setCurrencyCode(event.target.value)} className={inputClass}>{localCurrencyOptions.map((currencyOption) => <option key={currencyOption.code} value={currencyOption.code}>{currencyOption.label}</option>)}</select></label>
            <label className="text-sm font-semibold text-[#575149]">運費（{currencyCode}）<input type="number" min="0" step="0.01" value={shippingFee} onChange={(event) => setShippingFee(event.target.value)} className={inputClass} /></label>
            <label className="text-sm font-semibold text-[#575149] sm:col-span-2">交易方式／付款條件<input value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)} placeholder="例如：轉帳全額付款、貨到付款" className={inputClass} /></label>
          </div>
        </Card>
        <Card className="overflow-hidden">
          <div className="border-b border-[#F0EDE8] p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">ITEMS</p><h2 className="mt-2 text-xl font-semibold">採購商品</h2><div className="mt-4"><ProductSearchAdd products={unselected} onAdd={(product) => addProduct(String(product.id))} placeholder="搜尋貨號、商品名稱或分類後加入採購單" /></div></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-left"><thead className="bg-[#FBFAF8] text-[11px] font-semibold tracking-wide text-[#928C83]"><tr><th className="px-6 py-3">貨號</th><th className="px-3 py-3">商品名稱</th><th className="px-3 py-3">分類</th><th className="px-3 py-3">台幣成本</th><th className="px-3 py-3">當地貨幣成本（{currencyCode}）</th><th className="px-3 py-3">數量</th><th className="px-6 py-3 text-right">操作</th></tr></thead><tbody className="divide-y divide-[#F0EDE8] text-sm">{selected.length ? selected.map((product) => { const id = String(product.id); return <tr key={id}><td className="px-6 py-4 font-mono text-xs text-[#6E695F]">{product.sku}</td><td className="px-3 py-4"><b>{product.name}</b><small className="mt-1 block text-xs text-[#938D84]">{product.specification}</small></td><td className="px-3 py-4 text-[#726C63]">{product.country} · {product.category}</td><td className="px-3 py-4"><input aria-label={`${product.name} 台幣成本`} type="number" min="0" value={unitCosts[id] ?? product.cost} onChange={(event) => setUnitCosts((previous) => ({ ...previous, [id]: Math.max(0, Number(event.target.value) || 0) }))} className="h-9 w-24 rounded-lg border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm outline-none" /></td><td className="px-3 py-4"><input aria-label={`${product.name} 當地貨幣成本`} type="number" min="0" step="0.01" value={localUnitCosts[id] ?? 0} onChange={(event) => setLocalUnitCosts((previous) => ({ ...previous, [id]: Math.max(0, Number(event.target.value) || 0) }))} className="h-9 w-32 rounded-lg border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm outline-none" /></td><td className="px-3 py-4"><input aria-label={`${product.name} 數量`} type="number" min="1" value={lines[id]} onChange={(event) => { const quantity = Math.max(0, Number(event.target.value) || 0); if (!quantity) removeProduct(id); else setLines((previous) => ({ ...previous, [id]: quantity })); }} className="h-9 w-20 rounded-lg border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm outline-none" /></td><td className="px-6 py-4 text-right"><button onClick={() => removeProduct(id)} className="text-sm font-semibold text-[#A35F37]">移除</button></td></tr>; }) : <tr><td colSpan={7} className="px-6 py-10 text-center text-[#8D877E]">請用貨號選擇要採購的商品。</td></tr>}</tbody></table></div>
        </Card>
      </div>
      <aside className="h-fit rounded-2xl border border-[#E9E5DF] bg-white p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PURCHASE SUMMARY</p><h2 className="mt-2 text-xl font-semibold">採購摘要</h2><p className="mt-2 text-sm text-[#807A72]">供應商：{suppliers.find((supplier) => supplier.id === supplierId)?.name ?? "尚未選擇"}</p><p className="mt-1 text-sm text-[#807A72]">當地幣別：{currencyLabel}</p><div className="mt-5 space-y-3 border-y border-[#F0EDE8] py-5">{selected.length ? selected.map((product) => <div key={product.id} className="flex justify-between gap-3 text-sm"><span><b className="block">{product.name}</b><small className="mt-1 block text-xs text-[#938D84]">{product.sku} · × {lines[String(product.id)]}</small></span><b>{localCurrency((localUnitCosts[String(product.id)] ?? 0) * lines[String(product.id)], currencyCode)}</b></div>) : <p className="text-sm text-[#938D84]">尚未選擇採購商品。</p>}</div><div className="space-y-3 py-5 text-sm"><div className="flex justify-between"><span>當地商品成本</span><b>{localCurrency(localProductTotal, currencyCode)}</b></div><div className="flex justify-between"><span>運費</span><b>{localCurrency(shippingAmount, currencyCode)}</b></div><div className="flex justify-between border-t border-[#F0EDE8] pt-4 text-base font-semibold"><span>當地採購總額</span><b>{localCurrency(localTotal, currencyCode)}</b></div><div className="flex justify-between text-xs text-[#807A72]"><span>台幣商品成本</span><b>{currency(taiwanCostTotal)}</b></div></div><Primary onClick={() => { void save(); }} disabled={saving || !supplierId || !selected.length} className="mt-2 w-full">{saving ? "儲存中…" : editing ? "儲存採購單修改" : "建立採購單"}</Primary></aside>
    </div>
  </>;
}

function CreateOrder({ catalog, stock, confirmOrder, back, openCustomers }: { catalog: Product[]; stock: Record<string, number>; confirmOrder: (lines: Record<string, number>) => void; back: () => void; openCustomers: () => void }) {
  const storedProducts = catalog.filter((product) => typeof product.id === "string");
  const [lines, setLines] = useState<Record<string, number>>(() => Object.fromEntries(storedProducts.slice(0, 2).map((product) => [String(product.id), 1])));
  const [orderMethod, setOrderMethod] = useState<"social" | "staff">("social");
  const [linePrices, setLinePrices] = useState<Record<string, number>>(() => Object.fromEntries(storedProducts.map((product) => [String(product.id), product.retailPrice])));
  const [orderDate, setOrderDate] = useState(taipeiToday);
  const [orderNumber, setOrderNumber] = useState(() => firstOrderNumberForDate(taipeiToday()));
  const [status, setStatus] = useState("預購中");
  const [note, setNote] = useState("");
  const [payment, setPayment] = useState("銀行轉帳");
  const [reconciliation, setReconciliation] = useState("未付款");
  const [delivery, setDelivery] = useState<"pickup" | "myship">("myship");
  const [shippingFee, setShippingFee] = useState("38");
  const [modal, setModal] = useState<"confirm" | "deduct" | null>(null);
  const [orderConfirmed, setOrderConfirmed] = useState(false);
  const [stockDeducted, setStockDeducted] = useState(false);
  const [savedOrderId, setSavedOrderId] = useState("");
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [customerError, setCustomerError] = useState("");
  const [customerFields, setCustomerFields] = useState<Array<[string, string]>>([[
    "客戶姓名", "尚未選擇"], ["LINE@名稱", "—"], ["類別", "—"], ["常用交易方式", "—"], ["電話", "—"], ["地址／取貨門市", "—"],
  ]);
  const [newCustomer, setNewCustomer] = useState({ name: "", lineName: "", phone: "", address: "" });
  const stockFor = (product: Product) => stock[String(product.id)] ?? product.available;
  const selected = storedProducts.filter((product) => lines[String(product.id)]);
  const subtotal = useMemo(() => selected.reduce((sum, product) => sum + (linePrices[String(product.id)] ?? product.retailPrice) * lines[String(product.id)], 0), [selected, linePrices, lines]);
  const costTotal = useMemo(() => selected.reduce((sum, product) => sum + product.cost * lines[String(product.id)], 0), [selected, lines]);
  const shipping = delivery === "pickup" || subtotal >= 2500 ? 0 : Math.max(0, Number(shippingFee) || 0);
  const total = subtotal + shipping;
  const netProfit = total - costTotal;
  // 預購訂單允許先選擇 0 庫存商品；實際扣庫存改由訂單管理頁的按鈕執行。
  const availableProducts = storedProducts.filter((product) => !lines[String(product.id)]);
  const customerLabel = (customer: Customer) => [customer.name, customer.line_name, customer.phone].filter(Boolean).join(" · ");
  const customerCategory = orderMethod === "staff" ? "員工" : "社群";
  const matchingCustomers = customers.filter((customer) => (customer.customer_category || "社群") === customerCategory && [customer.name, customer.line_name, customer.phone, customer.address].join(" ").toLowerCase().includes(customerSearch.trim().toLowerCase())).slice(0, 8);

  useEffect(() => {
    let active = true;
    const loadCustomers = async () => {
      try {
        const response = await fetch("/api/customers");
        const result = await response.json();
        if (response.ok && active) setCustomers(result.customers ?? []);
      } catch {
        if (active) setCustomerError("無法讀取客戶資料。請重新整理後再試。");
      }
    };
    void loadCustomers();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!storedProducts.length) return;
    setLines((previous) => Object.keys(previous).length ? previous : Object.fromEntries(storedProducts.slice(0, 2).map((product) => [String(product.id), 1])));
    setLinePrices((previous) => Object.keys(previous).length ? previous : Object.fromEntries(storedProducts.map((product) => [String(product.id), product.retailPrice])));
  }, [storedProducts]);

  useEffect(() => {
    let active = true;
    const loadOrderNumber = async () => {
      try {
        const response = await fetch(`/api/orders?nextFor=${orderDate}`);
        const result = await response.json();
        if (response.ok && active && result.orderNumber) setOrderNumber(result.orderNumber);
      } catch {
        // 資料庫暫時無法連線時，保留日期加 001 的預設編號。
      }
    };
    void loadOrderNumber();
    return () => { active = false; };
  }, [orderDate]);

  const updateQuantity = (id: string, change: number) => setLines((previous) => {
    const nextQuantity = (previous[id] ?? 0) + change;
    const next = { ...previous };
    if (nextQuantity <= 0) delete next[id];
    else next[id] = nextQuantity;
    return next;
  });
  const changeOrderMethod = (nextMethod: "social" | "staff") => {
    setOrderMethod(nextMethod);
    setLinePrices(Object.fromEntries(storedProducts.map((product) => [String(product.id), nextMethod === "social" ? product.retailPrice : product.staffPrice])));
    const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId);
    const nextCategory = nextMethod === "staff" ? "員工" : "社群";
    if (selectedCustomer && (selectedCustomer.customer_category || "社群") !== nextCategory) clearCustomerSelection("");
  };
  const addProduct = (id: string) => {
    const product = storedProducts.find((item) => String(item.id) === id);
    if (!product || lines[id]) return;
    setLines((previous) => ({ ...previous, [id]: 1 }));
  };
  const changeOrderDate = (nextDate: string) => {
    setOrderDate(nextDate);
    setOrderNumber(firstOrderNumberForDate(nextDate));
  };
  const chooseCustomer = (id: string) => {
    setSelectedCustomerId(id);
    const customer = customers.find((item) => item.id === id);
    if (!customer) return;
    setCustomerSearch(customerLabel(customer));
    setCustomerPickerOpen(false);
    const nextDelivery = customer.preferred_delivery_method === "賣貨便" ? "myship" : "pickup";
    setDelivery(nextDelivery);
    if (nextDelivery === "myship" && Number(shippingFee) <= 0) setShippingFee("38");
    setCustomerFields([
      ["客戶姓名", customer.name],
      ["LINE@名稱", customer.line_name || "—"],
      ["類別", customer.customer_category || "社群"],
      ["常用交易方式", customer.preferred_delivery_method || "自取"],
      ["電話", customer.phone || "—"],
      ["地址／取貨門市", customer.address || "—"],
    ]);
  };
  const clearCustomerSelection = (value: string) => {
    setCustomerSearch(value);
    setSelectedCustomerId("");
    setCustomerFields([["客戶姓名", "尚未選擇"], ["LINE@名稱", "—"], ["類別", "—"], ["常用交易方式", "—"], ["電話", "—"], ["地址／取貨門市", "—"]]);
  };
  const saveNewCustomer = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingCustomer(true);
    setCustomerError("");
    try {
      const response = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...newCustomer, customerCategory }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法新增客戶。請稍後再試。");
      const customer = result.customer as Customer;
      setCustomers((previous) => [customer, ...previous]);
      setSelectedCustomerId(customer.id);
      setCustomerSearch(customerLabel(customer));
      setCustomerFields([
        ["客戶姓名", customer.name],
        ["LINE@名稱", customer.line_name || "—"],
        ["類別", customer.customer_category || "社群"],
        ["常用交易方式", customer.preferred_delivery_method || "自取"],
        ["電話", customer.phone || "—"],
        ["地址／取貨門市", customer.address || "—"],
      ]);
      setNewCustomer({ name: "", lineName: "", phone: "", address: "" });
      setShowNewCustomer(false);
    } catch (reason) {
      setCustomerError(reason instanceof Error ? reason.message : "無法新增客戶。請稍後再試。");
    } finally {
      setSavingCustomer(false);
    }
  };
  const confirmOrderAction = async () => {
    if (!selectedCustomerId) {
      setOrderError("請先選擇或新增客戶，再確認訂單。");
      setModal(null);
      return;
    }
    setSavingOrder(true);
    setOrderError("");
    try {
      const statusForCreation = status;
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderNumber,
          customerId: selectedCustomerId,
          orderDate,
          status: statusForCreation,
          orderMethod: orderMethod === "social" ? "社群下單" : "員工下單",
          paymentMethod: payment,
          reconciliationStatus: reconciliation,
          deliveryMethod: delivery === "pickup" ? "門市自取" : "賣貨便",
          deliveryFee: shipping,
          note,
          items: selected.map((product) => ({
            productId: typeof product.id === "string" ? product.id : "",
            productName: product.name,
            category: product.category,
            unitPrice: linePrices[String(product.id)] ?? product.retailPrice,
            unitCost: product.cost,
            quantity: lines[String(product.id)],
          })),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法建立訂單。請稍後再試。");
      setOrderNumber(result.order.order_number);
      setSavedOrderId(result.order.id);
      setStatus(result.order.status);
      setOrderConfirmed(true);
      // 新訂單不會立刻扣庫存；請在訂單管理頁確認出貨後按「扣除庫存」。
      setModal(null);
      back();
    } catch (reason) {
      setOrderError(reason instanceof Error ? reason.message : "無法建立訂單。請稍後再試。");
      setModal(null);
    } finally {
      setSavingOrder(false);
    }
  };
  const deductInventory = async () => {
    if (!savedOrderId) return;
    setSavingOrder(true);
    setOrderError("");
    try {
      const response = await fetch(`/api/orders/${savedOrderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "complete" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法完成訂單並扣除庫存。請稍後再試。");
      confirmOrder(lines);
      setStatus(result.order.status);
      setStockDeducted(true);
      setModal(null);
    } catch (reason) {
      setOrderError(reason instanceof Error ? reason.message : "無法完成訂單並扣除庫存。請稍後再試。");
      setModal(null);
    } finally {
      setSavingOrder(false);
    }
  };

  return <>
    <Header eyebrow="NEW ORDER" title="建立訂單" description="預購中訂單會立即計入商品預購數量；實際庫存將在出貨時另行扣除。" />
    {orderError && <Card className="mb-5 border-[#F1D4C4] bg-[#FFF7F0] p-4 text-sm font-semibold text-[#9B562A]">{orderError}</Card>}
    {stockDeducted && <Card className="mb-5 flex flex-col gap-3 border-[#D9E5DB] bg-[#EEF5EF] p-5 sm:flex-row sm:items-center sm:justify-between"><span><b className="block text-[#34563D]">訂單已確認並扣除庫存</b><small className="mt-1 block text-sm text-[#57735D]">訂單 {orderNumber} 已建立完成，可售庫存已同步更新。</small></span><Primary onClick={back}>查看訂單</Primary></Card>}

    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-5">
        <Card className="p-5 sm:p-6">
          <p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">ORDER INFORMATION</p>
          <h2 className="mt-1 text-lg font-semibold">訂單資訊</h2>
          <div className="mt-5 grid grid-cols-2 gap-4">
            <label className="text-sm font-semibold text-[#58534C]">訂單編號<input value={orderNumber} onChange={(event) => setOrderNumber(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label>
            <label className="text-sm font-semibold text-[#58534C]">訂單日期<input type="date" value={orderDate} onChange={(event) => changeOrderDate(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none" /></label>
            <label className="text-sm font-semibold text-[#58534C]">訂單狀態<select value={status} onChange={(event) => setStatus(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none">{editableOrderStatuses.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label className="text-sm font-semibold text-[#58534C]">備註<input value={note} onChange={(event) => setNote(event.target.value)} placeholder="輸入訂單備註" className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none placeholder:text-[#AAA39A]" /></label>
          </div>
          <div className="mt-5 border-t border-[#F0EDE8] pt-5"><p className="text-sm font-semibold text-[#58534C]">下單方式</p><p className="mt-1 text-xs text-[#938D84]">下單方式會套用商品預設價格，仍可逐筆調整單價。</p><div className="mt-3 grid grid-cols-2 gap-3"><button onClick={() => changeOrderMethod("social")} className={`rounded-xl border p-4 text-left ${orderMethod === "social" ? "border-[#86A28E] bg-[#EEF5EF]" : "border-[#E6E1DB] bg-[#FCFBF9]"}`}><b className="block text-sm">社群下單</b><small className="mt-1 block text-xs text-[#6F806F]">套用一般售價</small></button><button onClick={() => changeOrderMethod("staff")} className={`rounded-xl border p-4 text-left ${orderMethod === "staff" ? "border-[#86A28E] bg-[#EEF5EF]" : "border-[#E6E1DB] bg-[#FCFBF9]"}`}><b className="block text-sm">員工下單</b><small className="mt-1 block text-xs text-[#6F806F]">套用員工價</small></button></div></div>
        </Card>

        <Card className="p-5 sm:p-6">
          <div className="flex justify-between"><span><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">CUSTOMER</p><h2 className="mt-1 text-lg font-semibold">選擇客戶</h2></span><button onClick={() => { setCustomerError(""); setShowNewCustomer((value) => !value); }} className="text-sm font-semibold text-[#5E7665]">＋ 新增客戶</button></div>
          {showNewCustomer && <form onSubmit={saveNewCustomer} className="mt-5 rounded-xl border border-[#E9E5DF] bg-[#FCFBF9] p-4"><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold text-[#58534C]">客戶姓名<input required value={newCustomer.name} onChange={(event) => setNewCustomer((previous) => ({ ...previous, name: event.target.value }))} placeholder="例如：王思妤" className="mt-2 h-10 w-full rounded-lg border border-[#E6E1DB] bg-white px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold text-[#58534C]">LINE@名稱<input value={newCustomer.lineName} onChange={(event) => setNewCustomer((previous) => ({ ...previous, lineName: event.target.value }))} placeholder="例如：@szu.yi" className="mt-2 h-10 w-full rounded-lg border border-[#E6E1DB] bg-white px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold text-[#58534C]">電話<input value={newCustomer.phone} onChange={(event) => setNewCustomer((previous) => ({ ...previous, phone: event.target.value }))} placeholder="例如：0912-456-789" className="mt-2 h-10 w-full rounded-lg border border-[#E6E1DB] bg-white px-3 text-sm font-normal outline-none" /></label><label className="text-sm font-semibold text-[#58534C]">地址<input value={newCustomer.address} onChange={(event) => setNewCustomer((previous) => ({ ...previous, address: event.target.value }))} placeholder="配送地址" className="mt-2 h-10 w-full rounded-lg border border-[#E6E1DB] bg-white px-3 text-sm font-normal outline-none" /></label></div>{customerError && <p role="alert" className="mt-3 text-sm font-semibold text-[#A35F37]">{customerError}</p>}<div className="mt-4 flex justify-end gap-2"><Secondary onClick={() => setShowNewCustomer(false)}>取消</Secondary><Primary type="submit" disabled={savingCustomer}>{savingCustomer ? "新增中…" : "儲存客戶"}</Primary></div></form>}
          <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto] gap-3"><div className="relative"><input value={customerSearch} onFocus={() => setCustomerPickerOpen(true)} onChange={(event) => { clearCustomerSelection(event.target.value); setCustomerPickerOpen(true); }} placeholder={`搜尋${customerCategory}客戶姓名、LINE@、電話或地址`} className="h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm text-[#58534C] outline-none" />{customerPickerOpen && <div className="absolute z-20 mt-2 max-h-64 w-full overflow-y-auto rounded-xl border border-[#E7E2DB] bg-white p-1.5 shadow-lg">{matchingCustomers.length ? matchingCustomers.map((customer) => <button type="button" key={customer.id} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseCustomer(customer.id)} className="w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-[#F5F3EF]"><b className="block text-[#48433C]">{customer.name}{customer.line_name ? ` · ${customer.line_name}` : ""}</b><span className="mt-1 block text-xs text-[#8D877E]">{[customer.customer_category, customer.preferred_delivery_method, customer.phone, customer.address].filter(Boolean).join(" · ")}</span></button>) : <p className="px-3 py-3 text-sm text-[#8D877E]">找不到符合的{customerCategory}客戶。</p>}</div>}</div><Secondary onClick={openCustomers} className="px-3">管理客戶</Secondary></div>
          <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#ECE8E2] bg-[#ECE8E2]">{customerFields.map(([label, value]) => <div key={label} className="bg-[#F8F6F2] p-4"><p className="text-xs font-semibold text-[#938D84]">{label}</p><p className="mt-1 break-words text-sm font-semibold leading-6 text-[#48433C]">{value}</p></div>)}</div>
        </Card>

        <Card className="p-5 sm:p-6">
          <p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PRODUCTS</p><h2 className="mt-1 text-lg font-semibold">加入商品</h2>
          {!storedProducts.length && <p className="mt-4 rounded-xl bg-[#F8F6F2] p-4 text-sm leading-6 text-[#766F66]">請先到商品資料庫新增或匯入商品；訂單只會使用已儲存於資料庫的商品，才能正確扣除庫存。</p>}
          <div className="mt-5 divide-y divide-[#F0EDE8] rounded-xl border border-[#E8E4DD] md:hidden">{selected.map((product) => { const id = String(product.id); const price = linePrices[id] ?? product.retailPrice; return <div key={product.id} className="flex min-w-0 items-center gap-1.5 px-3 py-3"><span className="w-16 shrink-0 truncate font-mono text-[10px] text-[#615C54]">{product.sku}</span><span className="min-w-0 flex-1 truncate text-sm font-semibold text-[#403C36]">{product.name}{product.specification ? ` · ${product.specification}` : ""}</span><label className="w-[58px] shrink-0"><span className="sr-only">{product.name} 單價</span><input aria-label={`${product.name} 單價`} type="number" min="0" value={price} onChange={(event) => setLinePrices((previous) => ({ ...previous, [id]: Math.max(0, Number(event.target.value) || 0) }))} className="h-9 w-full rounded-lg border border-[#E6E1DB] bg-[#FCFBF9] px-1.5 text-center text-sm font-semibold text-[#48433C] outline-none" /></label><span className="flex h-9 shrink-0 items-center rounded-lg border border-[#E6E1DB]"><button aria-label={`減少 ${product.name} 數量`} onClick={() => updateQuantity(id, -1)} className="h-full w-6 text-base">−</button><b className="w-6 text-center text-xs">{lines[id]}</b><button aria-label={`增加 ${product.name} 數量`} onClick={() => updateQuantity(id, 1)} className="h-full w-6 text-base">＋</button></span></div>; })}</div>
          <div className="mt-5 hidden overflow-x-auto md:block"><div className="min-w-[590px]"><div className="grid grid-cols-[76px_70px_minmax(120px,1fr)_82px_94px_64px] gap-2 border-b border-[#E8E4DD] bg-[#FBFAF8] px-2 py-3 text-[10px] font-semibold tracking-wide text-[#928C83]"><span>貨號</span><span>分類</span><span>商品名稱</span><span>單價</span><span>數量</span><span>淨利</span></div><div className="divide-y divide-[#F0EDE8]">{selected.map((product) => { const id = String(product.id); const price = linePrices[id] ?? product.retailPrice; return <div key={product.id} className="grid grid-cols-[76px_70px_minmax(120px,1fr)_82px_94px_64px] items-center gap-2 px-2 py-4"><span className="font-mono text-[10px] text-[#615C54] sm:text-xs">{product.sku}</span><span className="text-xs font-medium leading-5 text-[#615C54] sm:text-sm">{product.category}</span><span className="min-w-0"><b className="block truncate text-xs sm:text-sm">{product.name}</b><small className="mt-1 block truncate text-[10px] text-[#918B81] sm:text-xs">{product.specification} · 可售 {stockFor(product)}</small></span><label><span className="sr-only">{product.name} 單價</span><input aria-label={`${product.name} 單價`} type="number" min="0" value={price} onChange={(event) => setLinePrices((previous) => ({ ...previous, [id]: Math.max(0, Number(event.target.value) || 0) }))} className="h-9 w-full rounded-lg border border-[#E6E1DB] bg-[#FCFBF9] px-2 text-xs font-semibold text-[#48433C] outline-none" /></label><span className="flex h-9 items-center rounded-lg border border-[#E6E1DB]"><button aria-label={`減少 ${product.name} 數量`} onClick={() => updateQuantity(id, -1)} className="h-full w-7 text-base">−</button><b className="w-7 text-center text-xs">{lines[id]}</b><button aria-label={`增加 ${product.name} 數量`} onClick={() => updateQuantity(id, 1)} className="h-full w-7 text-base">＋</button></span><b className={`text-xs ${price >= product.cost ? "text-[#45634C]" : "text-[#A66932]"}`}>{currency((price - product.cost) * lines[id])}</b></div>; })}</div></div></div>
          <div className="mt-5 border-t border-[#F0EDE8] pt-5"><ProductSearchAdd products={availableProducts} onAdd={(product) => addProduct(String(product.id))} placeholder="搜尋貨號、商品名稱或分類後加入訂單" /></div>
          <p className="mt-3 text-xs text-[#938D84]">將數量減少至 0 時，該商品會自動從訂單中移除。</p>
        </Card>

        <Card className="p-5 sm:p-6"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">PAYMENT & DELIVERY</p><h2 className="mt-1 text-lg font-semibold">付款與配送</h2><div className="mt-5 grid grid-cols-2 gap-4"><label className="text-sm font-semibold text-[#58534C]">付款方式<select value={payment} onChange={(event) => setPayment(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal"><option>銀行轉帳</option><option>信用卡</option><option>現金</option><option>貨到付款</option></select></label><label className="text-sm font-semibold text-[#58534C]">付款狀態<select value={reconciliation} onChange={(event) => setReconciliation(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal"><option>未付款</option><option>已付款</option></select></label><label className="col-span-2 text-sm font-semibold text-[#58534C]">配送方式<select value={delivery} onChange={(event) => { const next = event.target.value as "pickup" | "myship"; setDelivery(next); if (next === "myship" && Number(shippingFee) <= 0) setShippingFee("38"); }} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal"><option value="pickup">門市自取</option><option value="myship">賣貨便</option></select></label>{delivery === "myship" && <label className="col-span-2 text-sm font-semibold text-[#58534C]">賣貨便運費<input type="number" min="0" value={subtotal >= 2500 ? 0 : shippingFee} disabled={subtotal >= 2500} onChange={(event) => setShippingFee(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal disabled:bg-[#F4F1EC]" /> <small className="mt-1 block font-normal text-[#8D877E]">{subtotal >= 2500 ? "商品小計滿 NT$ 2,500，運費已自動設為 0。" : "預設 NT$ 38，可依實際費用調整。"}</small></label>}</div></Card>
      </div>

      <aside className="h-fit rounded-2xl border border-[#E9E5DF] bg-white p-5 sm:p-6 xl:sticky xl:top-6">
        <p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">ORDER SUMMARY</p>
        <h2 className="mt-1 text-lg font-semibold">訂單摘要</h2>
        <p className="mt-2 text-xs text-[#938D84]">{orderMethod === "social" ? "社群下單 · 一般售價" : "員工下單 · 員工價"}</p>
        <div className="mt-5 space-y-3 border-b border-[#F0EDE8] pb-5">{selected.map((product) => { const id = String(product.id); const price = linePrices[id] ?? product.retailPrice; return <div key={product.id} className="flex justify-between gap-3 text-sm"><span className="text-[#676158]">{product.name}<small className="ml-2 text-[#99938A]">× {lines[id]}</small></span><b>{currency(price * lines[id])}</b></div>; })}</div>
        <div className="space-y-3 py-5 text-sm text-[#777168]">
          <div className="flex justify-between"><span>商品小計</span><span>{currency(subtotal)}</span></div>
          <div className="flex justify-between"><span>商品成本</span><span>{currency(costTotal)}</span></div>
          {delivery === "myship" && <div className="flex justify-between"><span>賣貨便運費</span><span>{shipping === 0 ? "免運" : currency(shipping)}</span></div>}
          <div className="flex justify-between border-t border-[#F0EDE8] pt-4 text-base font-semibold text-[#292824]"><span>訂單總額</span><span>{currency(total)}</span></div>
          <div className="flex justify-between text-sm font-semibold text-[#45634C]"><span>淨利</span><span>{currency(netProfit)}</span></div>
        </div>
        <Primary onClick={() => setModal("confirm")} className="mt-5 w-full" disabled={!selected.length || !selectedCustomerId || orderConfirmed || savingOrder}>確認並儲存訂單</Primary><p className="mt-3 text-center text-xs leading-5 text-[#938D84]">訂單儲存後會前往訂單管理；請在訂單內按「扣除庫存」完成出貨。</p>
      </aside>
    </div>

    <div className="mt-6 flex justify-center"><Secondary onClick={back} className="w-full sm:w-auto">取消建立</Secondary></div>

    {modal && <div className="fixed inset-0 z-50 flex items-end bg-[#292824]/30 sm:items-center sm:justify-center sm:p-6"><div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-t-3xl bg-white p-6 shadow-2xl sm:rounded-3xl"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">FINAL CHECK</p><h2 className="mt-2 text-xl font-semibold">{modal === "confirm" ? "確認訂單？" : "完成訂單並扣除庫存？"}</h2><p className="mt-3 text-sm leading-6 text-[#766F66]">{modal === "confirm" ? "確認後，訂單資料會立即寫入資料庫；庫存可於下一步另外扣除。" : "完成訂單後，可售庫存會立即更新並保留完整的庫存異動紀錄。"}</p>{modal === "deduct" && <div className="mt-5 overflow-hidden rounded-xl border border-[#ECE8E2]"><div className="grid grid-cols-[1fr_45px_45px_60px] gap-2 bg-[#FBFAF8] px-4 py-3 text-[10px] font-bold text-[#938D84]"><span>商品</span><span>可售</span><span>本次</span><span>扣除後</span></div>{selected.map((product) => { const id = String(product.id); const available = stockFor(product); return <div key={product.id} className="grid grid-cols-[1fr_45px_45px_60px] gap-2 border-t border-[#F0EDE8] px-4 py-3 text-xs"><b className="truncate">{product.name}</b><span>{available}</span><span>{lines[id]}</span><b className="text-[#45634C]">{available - lines[id]}</b></div>; })}</div>}<div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Secondary onClick={() => setModal(null)} disabled={savingOrder}>返回修改</Secondary><Primary onClick={modal === "confirm" ? () => { void confirmOrderAction(); } : () => { void deductInventory(); }} disabled={savingOrder}>{savingOrder ? "處理中…" : modal === "confirm" ? "確認訂單" : "訂單完成"}</Primary></div></div></div>}
  </>;
}

export default function Home() {
  const [view, setView] = useState<View>("dashboard");
  const [liveSaleCampaignId, setLiveSaleCampaignId] = useState("");
  const [productReturnCampaignId, setProductReturnCampaignId] = useState("");
  const [mobileToolbar, setMobileToolbar] = useState<MobileToolbarConfig>(defaultMobileToolbar);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [createdOrder, setCreatedOrder] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product>(blankProduct);
  const [productDraft, setProductDraft] = useState<Product | null>(null);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [purchaseDraft, setPurchaseDraft] = useState<PurchaseOrder | null>(null);
  const [databaseProducts, setDatabaseProducts] = useState<Product[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [productsLoading, setProductsLoading] = useState(false);
  const [stock, setStock] = useState<Record<string, number>>(() => Object.fromEntries(products.map(product => [String(product.id), product.available])));
  const [globalSearchQuery, setGlobalSearchQuery] = useState("");
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [globalOrders, setGlobalOrders] = useState<GlobalSearchOrder[]>([]);
  const [globalOrdersLoading, setGlobalOrdersLoading] = useState(false);
  const [globalOrdersError, setGlobalOrdersError] = useState("");
  const [orderSearchQuery, setOrderSearchQuery] = useState("");
  const [orderSearchTargetId, setOrderSearchTargetId] = useState("");
  const globalKeyword = globalSearchQuery.trim().toLowerCase();
  const globalProductMatches = useMemo(() => !globalKeyword ? [] : databaseProducts.filter((product) => [product.sku, product.name, product.country, product.category, product.subcategory, product.specification].join(" ").toLowerCase().includes(globalKeyword)).slice(0, 5), [databaseProducts, globalKeyword]);
  const globalOrderMatches = useMemo(() => !globalKeyword ? [] : globalOrders.filter((order) => [order.order_number, order.customers?.name, order.customers?.line_name, ...order.order_items.map((item) => item.product_name)].join(" ").toLowerCase().includes(globalKeyword)).slice(0, 5), [globalOrders, globalKeyword]);
  const refreshProducts = useCallback(async () => {
    setProductsLoading(true);
    try {
      const response = await fetch("/api/products");
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法更新商品庫存。");
      const loaded: Product[] = (result.products ?? []).map((product: StoredProduct) => toProduct(product));
      setDatabaseProducts(loaded);
      setStock((previous) => ({ ...previous, ...Object.fromEntries(loaded.map((product) => [String(product.id), product.available])) }));
      setProductsLoaded(true);
    } finally {
      setProductsLoading(false);
    }
  }, []);
  useEffect(() => {
    let active = true;
    const loadSession = async () => {
      try {
        const response = await fetch("/api/auth/session");
        const result = await response.json();
        if (!response.ok || !result.user) {
          window.location.replace("/login");
          return;
        }
        if (active) setCurrentUser(result.user);
      } catch {
        window.location.replace("/login");
      } finally {
        if (active) setAuthReady(true);
      }
    };
    void loadSession();
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get("orderId")?.trim();
    if (!orderId) return;
    setOrderSearchQuery("");
    setOrderSearchTargetId(orderId);
    setView("orders");
  }, []);
  useEffect(() => {
    if (!currentUser) return;
    try {
      const stored = window.localStorage.getItem(`wobuy174.mobile-toolbar.${currentUser.id}`);
      const parsed = stored ? JSON.parse(stored) : null;
      setMobileToolbar(isMobileToolbarConfig(parsed) ? parsed : defaultMobileToolbar);
    } catch {
      setMobileToolbar(defaultMobileToolbar);
    }
  }, [currentUser]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedView = params.get("view");
    if (requestedView === "orders" || requestedView === "liveSale") {
      setView(requestedView);
      setLiveSaleCampaignId(requestedView === "liveSale" ? params.get("campaignId")?.trim() ?? "" : "");
    }
  }, []);
  useEffect(() => {
    if (!currentUser || !catalogViews.has(view) || productsLoaded || productsLoading) return;
    void refreshProducts().catch(() => {
      // 商品資料庫連線失敗時，仍保留既有示範資料供介面操作。
    });
  }, [currentUser, productsLoaded, productsLoading, refreshProducts, view]);
  const go = (next: View, options?: { campaignId?: string }) => {
    if (next === "orders") { setOrderSearchQuery(""); setOrderSearchTargetId(""); }
    if (next === "liveSale") setLiveSaleCampaignId(options?.campaignId ?? "");
    setView(next);
    setMenuOpen(false);
    setMobileSearchOpen(false);
    setGlobalSearchOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (catalogViews.has(next) && !productsLoaded && !productsLoading) void refreshProducts().catch(() => undefined);
    if (next === "stock" && productsLoaded) void refreshProducts().catch(() => undefined);
  };
  const saveMobileToolbar = (next: MobileToolbarConfig) => {
    setMobileToolbar(next);
    try {
      window.localStorage.setItem(`wobuy174.mobile-toolbar.${currentUser?.id ?? "default"}`, JSON.stringify(next));
    } catch {
      // 瀏覽器禁止本機儲存時，仍保留本次操作期間的設定。
    }
  };
  const openActiveLiveSale = async () => {
    try {
      const response = await fetch("/api/live-sale/campaigns");
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法讀取連線檔期。");
      const campaign = (result.campaigns ?? []).find((item: { status?: string }) => item.status === "進行中");
      go("liveSale", campaign?.id ? { campaignId: campaign.id } : undefined);
    } catch {
      go("liveSale");
    }
  };
  const openLiveSaleOrder = (orderId: string) => {
    window.open(`/orders/${encodeURIComponent(orderId)}`, "_blank", "noopener,noreferrer");
  };
  const openProduct = (productOrId: Product | number | string) => {
    setProductReturnCampaignId("");
    setSelectedProduct(typeof productOrId === "object" ? productOrId : databaseProducts.find((product) => String(product.id) === String(productOrId)) ?? blankProduct);
    go("product");
  };
  const openProductFromLiveSale = (productId: string, campaignId: string) => {
    const product = databaseProducts.find((item) => String(item.id) === String(productId));
    if (!product) return;
    setProductReturnCampaignId(campaignId);
    setSelectedProduct(product);
    go("product");
  };
  const returnFromProduct = () => {
    const campaignId = productReturnCampaignId;
    setProductReturnCampaignId("");
    if (campaignId) {
      go("liveSale", { campaignId });
      return;
    }
    go("products");
  };
  const loadGlobalOrders = async () => {
    if (globalOrdersLoading || globalOrders.length) return;
    setGlobalOrdersLoading(true);
    setGlobalOrdersError("");
    try {
      const response = await fetch("/api/orders");
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "無法讀取訂單資料。");
      setGlobalOrders(result.orders ?? []);
    } catch (reason) {
      setGlobalOrdersError(reason instanceof Error ? reason.message : "無法讀取訂單資料。");
    } finally {
      setGlobalOrdersLoading(false);
    }
  };
  const openGlobalSearch = () => {
    setGlobalSearchOpen(true);
    if (!productsLoaded && !productsLoading) void refreshProducts().catch(() => undefined);
    void loadGlobalOrders();
  };
  const closeGlobalSearch = () => { setGlobalSearchOpen(false); setGlobalSearchQuery(""); };
  const openMobileSearch = () => { setMobileSearchOpen(true); openGlobalSearch(); };
  const closeMobileSearch = () => { setMobileSearchOpen(false); closeGlobalSearch(); };
  const openGlobalOrder = (order: GlobalSearchOrder) => {
    setOrderSearchQuery(globalSearchQuery);
    setOrderSearchTargetId(order.id);
    closeGlobalSearch();
    setMobileSearchOpen(false);
    setView("orders");
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const addDatabaseProducts = (incoming: Product[]) => setDatabaseProducts((previous) => [...incoming, ...previous.filter((product) => !incoming.some((item) => item.id === product.id))]);
  const updateDatabaseProduct = (updated: Product) => {
    setDatabaseProducts((previous) => previous.map((product) => String(product.id) === String(updated.id) ? updated : product));
    setSelectedProduct((previous) => String(previous.id) === String(updated.id) ? updated : previous);
  };
  const deleteDatabaseProduct = async (product: Product) => {
    if (typeof product.id !== "string") throw new Error("只有已儲存到資料庫的商品可以刪除。");
    const response = await fetch(`/api/products?id=${encodeURIComponent(product.id)}`, { method: "DELETE" });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message ?? "無法刪除商品。");
    setDatabaseProducts((previous) => previous.filter((item) => item.id !== product.id));
    setStock((previous) => {
      const next = { ...previous };
      delete next[product.id];
      return next;
    });
  };
  const confirmOrder = (lines: Record<string, number>) => { setStock(previous => Object.fromEntries(Object.entries(previous).map(([id, amount]) => [id, amount - (lines[id] ?? 0)]))); setCreatedOrder(true); };
  const saveStockAdjustment = async (productId: string, quantity: number, reason: string, note: string) => {
    const response = await fetch("/api/inventory/adjustments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId, quantityChange: quantity, reason, note }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message ?? "無法儲存庫存調整。");
    await refreshProducts();
  };
  const signOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.assign("/login");
  };
  if (!authReady || !currentUser) return <main className="flex min-h-screen items-center justify-center bg-[#F8F7F4] px-5 text-[#6F6960]"><p className="rounded-xl border border-[#E9E5DF] bg-white px-5 py-4 text-sm font-semibold">正在確認登入狀態…</p></main>;
  const catalog = databaseProducts;
  const openNewProduct = () => { setProductDraft(null); go("newProduct"); };
  const copyProduct = (product: Product) => { setProductDraft(product); go("newProduct"); };
  const openEditProduct = (product: Product) => { setEditingProduct(product); go("editProduct"); };
  const openProductOrder = (id: string) => {
    setOrderSearchQuery("");
    setOrderSearchTargetId(id);
    setView("orders");
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const content = view === "dashboard" ? <Dashboard go={go}/> : view === "orders" ? <OrdersV2 created={createdOrder} go={go} goLiveSale={() => go("liveSale")} onInventoryChanged={refreshProducts} initialQuery={orderSearchQuery} initialOrderId={orderSearchTargetId}/> : view === "liveSale" ? <LiveSalePage catalog={databaseProducts} openOrder={openLiveSaleOrder} openProduct={openProductFromLiveSale} onInventoryChanged={refreshProducts} back={() => go("orders")} initialCampaignId={liveSaleCampaignId} /> : view === "products" ? <Products catalog={catalog} openProduct={openProduct} openNewProduct={openNewProduct} openImportProducts={() => go("importProducts")} deleteProduct={deleteDatabaseProduct}/> : view === "product" ? <ProductPageCostV3 product={selectedProduct} stock={stock[String(selectedProduct.id)] ?? selectedProduct.available} back={returnFromProduct} backLabel={productReturnCampaignId ? "← 返回採購統整" : "商品資料庫"} openStock={() => go("stock")} copyProduct={() => copyProduct(selectedProduct)} editProduct={() => openEditProduct(selectedProduct)} openOrder={openProductOrder}/> : view === "editProduct" ? <EditProductCostV3 product={editingProduct ?? selectedProduct} back={() => go("product")} onUpdated={(product) => { updateDatabaseProduct(product); setEditingProduct(product); go("product"); }} /> : view === "newProduct" ? <NewProduct back={() => go("products")} onCreated={(product) => addDatabaseProducts([product])} initialProduct={productDraft}/> : view === "importProducts" ? <ImportProducts back={() => go("products")} onImported={addDatabaseProducts}/> : view === "newPurchase" ? <NewPurchaseForeignCosts key={purchaseDraft?.id ?? "new"} catalog={databaseProducts} initialPurchase={purchaseDraft} back={() => { setPurchaseDraft(null); go("purchases"); }} openSuppliers={() => go("suppliers")} onSaved={refreshProducts}/> : view === "purchases" ? <PurchasesPageV2 go={go} onInventoryChanged={refreshProducts} onEdit={(purchase) => { setPurchaseDraft(purchase); go("newPurchase"); }} /> : view === "finance" ? <FinancePage /> : view === "inventory" ? <InventoryManagement go={go}/> : view === "stock" ? <StockOverviewV2 catalog={databaseProducts} stock={stock} openProduct={openProduct} saveStockAdjustment={saveStockAdjustment}/> : view === "create" ? <CreateOrder catalog={catalog} stock={stock} confirmOrder={confirmOrder} back={() => go("orders")} openCustomers={() => go("customers")}/> : view === "settings" ? <SystemSettings currentUser={currentUser} mobileToolbar={mobileToolbar} onSaveMobileToolbar={saveMobileToolbar} onCategoriesRenamed={() => { void refreshProducts().catch(() => setProductsLoaded(false)); }} /> : view === "customers" ? <CustomerManagement /> : view === "suppliers" ? <SupplierManagement /> : <GenericPage view={view} go={go}/>;
  const isProductsView = view === "products" || view === "product" || view === "editProduct" || view === "newProduct" || view === "importProducts";
  const isMobileActive = (id: View) => view === id || (id === "products" && isProductsView);
  const isMobileToolbarActive = (target: MobileToolbarTarget) => target === "liveSale"
    ? view === "liveSale"
    : target === "products"
      ? isProductsView
      : target === "more"
        ? !["dashboard", "orders", "liveSale", "products", "product", "editProduct", "newProduct", "importProducts", "create"].includes(view)
        : view === target;
  const openMobileToolbar = (target: MobileToolbarTarget) => {
    if (target === "liveSale") { void openActiveLiveSale(); return; }
    if (target === "more") { setMenuOpen(true); return; }
    go(target);
  };
  const mobileToolbarButton = (target: MobileToolbarTarget, position: number) => {
    const item = mobileToolbarTargets[target];
    return <button key={`${target}-${position}`} data-mobile-tool={target} onClick={() => openMobileToolbar(target)} className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${isMobileToolbarActive(target) ? "text-[#45634C]" : "text-[#807A72]"}`}><span className="text-base leading-none">{item.icon}</span>{item.label}</button>;
  };
  const links = <nav className="space-y-1">{nav.map(item => <button key={item.id} onClick={() => go(item.id)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold ${view === item.id || (view === "liveSale" && item.id === "orders") || (isProductsView && item.id === "products") || (view === "newPurchase" && item.id === "purchases") ? "bg-[#EAF1EB] text-[#45634C]" : "text-[#6B665E] hover:bg-[#F2F0EC]"}`}><span className={`flex h-7 w-7 items-center justify-center rounded-lg text-[9px] ${view === item.id || (view === "liveSale" && item.id === "orders") || (isProductsView && item.id === "products") || (view === "newPurchase" && item.id === "purchases") ? "bg-[#D8E6DA]" : "bg-[#F0EDE8] text-[#888178]"}`}>{item.no}</span>{item.label}</button>)}</nav>;
  const displayRole = currentUser.role === "admin" ? "系統管理員" : "員工";
  const initial = currentUser.displayName.trim().slice(0, 1) || "U";
  const globalSearch = (
    <div className="relative hidden min-w-[270px] md:block">
      <label className="flex h-10 items-center gap-2 rounded-xl border border-[#E7E2DB] bg-white px-3 text-sm text-[#928C84]">
        <span>⌕</span>
        <input
          aria-label="搜尋商品、SKU、條碼或訂單"
          value={globalSearchQuery}
          onFocus={openGlobalSearch}
          onChange={(event) => { setGlobalSearchQuery(event.target.value); setGlobalSearchOpen(true); }}
          onKeyDown={(event) => { if (event.key === "Escape") closeGlobalSearch(); }}
          className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-[#AAA39A]"
          placeholder="搜尋商品、SKU、條碼或訂單"
        />
      </label>
      {globalSearchOpen && (
        <div className="absolute left-0 top-12 z-50 w-[420px] overflow-hidden rounded-2xl border border-[#E9E5DF] bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-[#F0EDE8] px-4 py-3">
            <b className="text-sm">全站搜尋</b>
            <button onClick={closeGlobalSearch} className="text-xs font-semibold text-[#5E7665]">關閉</button>
          </div>
          {!globalKeyword ? (
            <p className="px-4 py-5 text-sm text-[#8D877E]">輸入商品名稱、貨號、分類、訂單編號或客戶名稱。</p>
          ) : (
            <div className="max-h-[420px] overflow-y-auto">
              {globalProductMatches.length > 0 && (
                <section className="border-b border-[#F0EDE8] py-2">
                  <p className="px-4 pb-1 pt-2 text-[10px] font-bold tracking-[.14em] text-[#9A948B]">商品</p>
                  {globalProductMatches.map((product) => (
                    <button key={product.id} onClick={() => { closeGlobalSearch(); openProduct(product); }} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[#F8F6F2]">
                      <ProductTile product={product} small />
                      <span className="min-w-0"><b className="block truncate text-sm">{product.name}</b><small className="mt-1 block truncate text-xs text-[#938D84]">{product.sku} · {taxonomyLabel(product)}</small></span>
                    </button>
                  ))}
                </section>
              )}
              {globalOrdersLoading ? (
                <p className="px-4 py-4 text-sm text-[#8D877E]">正在搜尋訂單…</p>
              ) : globalOrderMatches.length > 0 ? (
                <section className="py-2">
                  <p className="px-4 pb-1 pt-2 text-[10px] font-bold tracking-[.14em] text-[#9A948B]">訂單</p>
                  {globalOrderMatches.map((order) => (
                    <button key={order.id} onClick={() => openGlobalOrder(order)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#F8F6F2]">
                      <span className="min-w-0"><b className="block truncate text-sm">{order.order_number}</b><small className="mt-1 block truncate text-xs text-[#938D84]">{order.customers?.name || "未指定客戶"} · {order.order_items.map((item) => item.product_name).join("、") || "無商品"}</small></span>
                      <span className="shrink-0 text-xs font-semibold text-[#5E7665]">{order.status}</span>
                    </button>
                  ))}
                </section>
              ) : null}
              {globalOrdersError && <p className="px-4 py-4 text-sm font-semibold text-[#A35F37]">{globalOrdersError}</p>}
              {!globalOrdersLoading && !globalOrdersError && !globalProductMatches.length && !globalOrderMatches.length && <p className="px-4 py-5 text-sm text-[#8D877E]">找不到符合的商品或訂單。</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
  const mobileSearch = mobileSearchOpen && <div className="fixed inset-0 z-[70] bg-[#F8F7F4] md:hidden"><div className="flex h-full flex-col"><div className="flex items-center gap-3 border-b border-[#E9E5DF] bg-white px-4 py-3"><button aria-label="關閉全站搜尋" onClick={closeMobileSearch} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E4E0D9] text-lg text-[#625D55]">←</button><label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[#D7E4D9] bg-[#F7FAF7] px-3 text-sm text-[#738078]"><span>⌕</span><input autoFocus aria-label="全站搜尋" value={globalSearchQuery} onChange={(event) => setGlobalSearchQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") closeMobileSearch(); }} className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-[#99A09A]" placeholder="搜尋商品、訂單或客戶" /></label></div><div className="min-h-0 flex-1 overflow-y-auto pb-[calc(5rem+env(safe-area-inset-bottom))]">{!globalKeyword ? <div className="px-5 py-7"><p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">QUICK SEARCH</p><h2 className="mt-2 text-xl font-semibold">搜尋整個系統</h2><p className="mt-2 text-sm leading-6 text-[#7B766E]">可輸入商品名稱、貨號、分類、訂單編號或客戶名稱。</p></div> : <div>{globalProductMatches.length > 0 && <section className="border-b border-[#E9E5DF] py-2"><p className="px-5 pb-2 pt-3 text-[10px] font-bold tracking-[.14em] text-[#9A948B]">商品</p>{globalProductMatches.map((product) => <button key={product.id} onClick={() => { closeMobileSearch(); openProduct(product); }} className="flex w-full items-center gap-3 px-5 py-3.5 text-left active:bg-[#F0F4EF]"><ProductTile product={product} small /><span className="min-w-0"><b className="block truncate text-sm">{product.name}</b><small className="mt-1 block truncate text-xs text-[#938D84]">{product.sku} · {taxonomyLabel(product)}</small></span></button>)}</section>}{globalOrdersLoading ? <p className="px-5 py-5 text-sm text-[#8D877E]">正在載入訂單資料…</p> : globalOrderMatches.length > 0 ? <section className="py-2"><p className="px-5 pb-2 pt-3 text-[10px] font-bold tracking-[.14em] text-[#9A948B]">訂單</p>{globalOrderMatches.map((order) => <button key={order.id} onClick={() => openGlobalOrder(order)} className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left active:bg-[#F8F6F2]"><span className="min-w-0"><b className="block truncate text-sm">{order.order_number}</b><small className="mt-1 block truncate text-xs text-[#938D84]">{order.customers?.name || "未指定客戶"} · {order.order_items.map((item) => item.product_name).join("、") || "無商品"}</small></span><span className="shrink-0 text-xs font-semibold text-[#5E7665]">{order.status}</span></button>)}</section> : null}{globalOrdersError && <p className="px-5 py-5 text-sm font-semibold text-[#A35F37]">{globalOrdersError}</p>}{!globalOrdersLoading && !globalOrdersError && !globalProductMatches.length && !globalOrderMatches.length && <p className="px-5 py-7 text-center text-sm text-[#8D877E]">找不到符合的商品或訂單。</p>}</div>}</div></div></div>;
  return <div className="min-h-screen bg-[#F8F7F4] text-[#292824]"><aside className="fixed inset-y-0 left-0 z-40 hidden w-[244px] flex-col border-r border-[#E9E5DF] bg-[#FCFBF9] px-4 py-5 lg:flex"><div className="px-2"><p className="text-[11px] font-bold tracking-[.2em] text-[#8E887F]">MUSE STOCK</p><p className="mt-1 text-sm font-semibold text-[#45413B]">商品與庫存管理</p></div><div className="mt-10">{links}</div><div className="mt-auto"><Primary onClick={() => go("create")} className="w-full">＋ 建立訂單</Primary><button onClick={() => go("settings")} className="mt-6 flex w-full items-center gap-3 border-t border-[#E9E5DF] px-2 pt-5 text-left"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E5DDD2] text-xs font-bold text-[#766859]">{initial}</span><span className="min-w-0"><b className="block truncate text-sm">{currentUser.displayName}</b><small className="block text-xs text-[#969087]">{displayRole}</small></span></button></div></aside><div className="lg:pl-[244px]"><header className="sticky top-0 z-30 flex h-[60px] items-center justify-between border-b border-[#E9E5DF] bg-[#F8F7F4]/90 px-4 backdrop-blur sm:h-[68px] sm:px-8"><div className="flex min-w-0 items-center gap-2 sm:gap-3"><button aria-label="開啟選單" onClick={() => setMenuOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E4E0D9] bg-white text-lg lg:hidden">≡</button><button aria-label="開啟全站搜尋" onClick={openMobileSearch} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E4E0D9] bg-white text-lg text-[#625D55] md:hidden">⌕</button>{globalSearch}<b className="truncate text-sm md:hidden">wobuy174</b></div><div className="relative flex shrink-0 items-center gap-2"><InstallAppButton className="px-2 text-[11px] sm:px-3 sm:text-xs"/><button aria-label="通知" className="relative hidden h-10 w-10 items-center justify-center rounded-xl border border-[#E4E0D9] bg-white text-[#726C63] sm:flex">◌<span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#C8796D]"/></button><button onClick={() => setAccountOpen((value) => !value)} className="hidden h-10 items-center gap-2 rounded-xl border border-[#E4E0D9] bg-white px-3 text-sm font-semibold sm:flex"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#E5DDD2] text-[10px]">{initial}</span>{currentUser.displayName}</button>{accountOpen && <div className="absolute right-0 top-12 w-52 rounded-2xl border border-[#E9E5DF] bg-white p-2 shadow-xl"><button onClick={() => { go("settings"); setAccountOpen(false); }} className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[#5D7764] hover:bg-[#F3F7F3]">系統設定</button><button onClick={signOut} className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[#9A5B38] hover:bg-[#FFF7F0]">登出</button></div>}</div></header><main className="mobile-safe-bottom mx-auto w-full max-w-[1600px] px-4 py-5 pb-[calc(6.8rem+env(safe-area-inset-bottom))] sm:px-8 sm:py-9 sm:pb-9">{content}</main></div>{menuOpen && <div className="fixed inset-0 z-50 lg:hidden"><button aria-label="關閉選單" onClick={() => setMenuOpen(false)} className="absolute inset-0 bg-[#292824]/30"/><aside className="relative flex h-full w-[min(84vw,320px)] flex-col overflow-y-auto bg-[#FCFBF9] p-5 shadow-2xl"><p className="text-[11px] font-bold tracking-[.2em] text-[#8E887F]">MUSE STOCK</p><p className="mt-1 text-sm font-semibold">商品與庫存管理</p><div className="mt-8">{links}</div><div className="mt-auto border-t border-[#E9E5DF] pt-5"><button onClick={signOut} className="text-sm font-semibold text-[#A35F37]">登出</button><div className="mt-4 grid grid-cols-2 gap-2"><Secondary onClick={() => go("newProduct")}>＋ 商品</Secondary><Primary onClick={() => go("create")}>＋ 訂單</Primary></div></div></aside></div>}{mobileSearch}<nav aria-label="手機主要導覽" className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[#E1DDD6] bg-[#FCFBF9]/95 px-1 pt-1 backdrop-blur lg:hidden"><button onClick={() => go("dashboard")} className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${isMobileActive("dashboard") ? "text-[#45634C]" : "text-[#807A72]"}`}><span className="text-base leading-none">🐱</span>總覽</button>{mobileToolbarButton(mobileToolbar[0], 2)}<button onClick={() => go("create")} aria-label="建立訂單" className="-mt-5 flex h-12 w-12 justify-self-center self-center items-center justify-center rounded-2xl border-3 border-[#F8F7F4] bg-[#292824] text-xl font-light text-white shadow-lg">＋</button>{mobileToolbarButton(mobileToolbar[1], 4)}{mobileToolbarButton(mobileToolbar[2], 5)}</nav></div>;
}
