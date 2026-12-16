"use client";

import { useEffect, useMemo, useState } from "react";
import { confirmedOrderAmountLock, formatOrderAmountAdjustment, maxOrderAmount, orderAmountAdjustment, parseOrderAmount, type OrderAmountState } from "@/lib/order-amount";
import { editableOrderStatuses, type OrderStatus } from "@/lib/order-status";

type StoredProduct = {
  id: string;
  sku: string;
  name: string;
  specification: string;
  category: string;
  cost: number;
  staff_price: number;
  retail_price: number;
  available_stock: number;
};

type Customer = { id: string; name: string; line_name: string; customer_category?: string; preferred_delivery_method?: string; phone: string; address: string };
type StoredItem = { id: string; product_id: string; product_name: string; category: string; unit_price: number; unit_cost: number; quantity: number; products?: { specification: string } | null };
export type StoredOrder = OrderAmountState & {
  id: string;
  order_number: string;
  order_date: string;
  status: OrderStatus;
  order_method: string;
  payment_method: string;
  reconciliation_status: string;
  delivery_method: string;
  delivery_fee: number;
  subtotal?: number;
  total?: number;
  note: string;
  customers: Customer | null;
  order_items: StoredItem[];
};

type EditableLine = { productId: string; unitPrice: number; quantity: number };

const button = "inline-flex h-10 items-center justify-center rounded-xl border border-[#DED9D1] bg-white px-3 text-sm font-semibold text-[#5E7665] disabled:cursor-not-allowed disabled:opacity-45";
const money = (amount: number) => `NT$ ${amount.toLocaleString("zh-TW")}`;

export function OrderEditor({ order, onClose, onSaved }: { order: StoredOrder; onClose: () => void; onSaved: (order: StoredOrder) => void }) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<StoredProduct[]>([]);
  const [customerId, setCustomerId] = useState(order.customers?.id ?? "");
  const [customerSearch, setCustomerSearch] = useState(() => order.customers ? [order.customers.name, order.customers.line_name, order.customers.phone].filter(Boolean).join(" · ") : "");
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [orderNumber, setOrderNumber] = useState(order.order_number);
  const [orderDate, setOrderDate] = useState(order.order_date);
  const [status, setStatus] = useState<StoredOrder["status"]>(order.status);
  const [orderMethod, setOrderMethod] = useState(order.order_method);
  const [paymentMethod, setPaymentMethod] = useState(order.payment_method);
  const [paymentStatus, setPaymentStatus] = useState(order.reconciliation_status);
  const [deliveryMethod, setDeliveryMethod] = useState(order.delivery_method);
  const [deliveryFee, setDeliveryFee] = useState(String(order.delivery_fee ?? 0));
  const [note, setNote] = useState(order.note ?? "");
  const [lines, setLines] = useState<EditableLine[]>(order.order_items.map((item) => ({ productId: item.product_id, unitPrice: item.unit_price, quantity: item.quantity })));
  const [addProductId, setAddProductId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const savedSubtotal = order.subtotal ?? order.order_items.reduce((sum, item) => sum + item.unit_price * item.quantity, 0);
  const savedAmount = order.total ?? savedSubtotal + order.delivery_fee;
  const [amount, setAmount] = useState(String(savedAmount));
  const [amountNotice, setAmountNotice] = useState("");
  const [amountError, setAmountError] = useState("");
  const isConfirmedLiveSale = order.order_source === "live_sale";
  const amountLock = confirmedOrderAmountLock(order);
  const parsedAmount = parseOrderAmount(amount);
  const amountDirty = isConfirmedLiveSale && !amountLock && parsedAmount !== savedAmount;
  const adjustment = parsedAmount === null ? null : orderAmountAdjustment(parsedAmount, savedSubtotal, order.delivery_fee);
  const shipped = order.status === "已出貨";
  const cancelled = order.status === "已取消";

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [customersResponse, productsResponse] = await Promise.all([fetch("/api/customers"), fetch("/api/products")]);
        const customerData = await customersResponse.json();
        const productData = await productsResponse.json();
        if (!customersResponse.ok || !productsResponse.ok) throw new Error("無法讀取修改訂單需要的資料。");
        if (!active) return;
        const loadedProducts = productData.products ?? [];
        setCustomers(customerData.customers ?? []);
        setProducts(loadedProducts);
        const first = loadedProducts.find((product: StoredProduct) => !lines.some((line) => line.productId === product.id));
        setAddProductId(first?.id ?? "");
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "無法讀取訂單資料。");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const subtotal = useMemo(() => lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0), [lines]);
  const effectiveDeliveryFee = deliveryMethod === "賣貨便" && subtotal < 2500 ? Math.max(0, Number(deliveryFee) || 0) : 0;
  const unselected = products.filter((product) => !lines.some((line) => line.productId === product.id));
  const customerLabel = (customer: Customer) => [customer.name, customer.line_name, customer.phone].filter(Boolean).join(" · ");
  const customerCategory = orderMethod === "員工下單" ? "員工" : "社群";
  const matchingCustomers = customers.filter((customer) => (customer.customer_category || "社群") === customerCategory && [customer.name, customer.line_name, customer.phone, customer.address].join(" ").toLowerCase().includes(customerSearch.trim().toLowerCase())).slice(0, 8);
  const setLine = (index: number, change: Partial<EditableLine>) => setLines((previous) => previous.map((line, lineIndex) => lineIndex === index ? { ...line, ...change } : line));

  const chooseCustomer = (customer: Customer) => {
    setCustomerId(customer.id);
    setCustomerSearch(customerLabel(customer));
    setCustomerPickerOpen(false);
  };

  const changeOrderMethod = (nextMethod: string) => {
    setOrderMethod(nextMethod);
    const selectedCustomer = customers.find((customer) => customer.id === customerId);
    const nextCategory = nextMethod === "員工下單" ? "員工" : "社群";
    if (selectedCustomer && (selectedCustomer.customer_category || "社群") !== nextCategory) {
      setCustomerId("");
      setCustomerSearch("");
    }
  };

  const addLine = () => {
    const product = productById.get(addProductId);
    if (!product || lines.some((line) => line.productId === product.id)) return;
    setLines((previous) => [...previous, { productId: product.id, unitPrice: orderMethod === "員工下單" ? product.staff_price : product.retail_price, quantity: 1 }]);
    setAddProductId(unselected.find((item) => item.id !== product.id)?.id ?? "");
  };

  const request = async (body: object) => {
    const response = await fetch(`/api/orders/${order.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message ?? "無法儲存訂單修改。");
    return result.order as StoredOrder;
  };

  const saveAmount = async () => {
    if (saving || amountLock || !amountDirty) return;
    if (parsedAmount === null) {
      setAmountError("請輸入零或正整數的台幣金額。");
      return;
    }
    setSaving(true);
    setAmountError("");
    setAmountNotice("");
    try {
      const updated = await request({ action: "updateConfirmedAmount", amount: parsedAmount, expectedAmount: savedAmount });
      onSaved(updated);
      setAmount(String(updated.total ?? parsedAmount));
      setAmountNotice("訂單金額已儲存。");
    } catch (reason) {
      setAmountError(reason instanceof Error ? reason.message : "無法儲存訂單金額。");
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    if (amountDirty) return;
    if (!shipped && (!customerId || !lines.length)) {
      setError(!customerId ? "請選擇客戶。" : "請至少保留一項商品。");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const updated = await request(shipped
        ? { action: "updatePayment", paymentMethod, paymentStatus, note }
        : { action: "update", orderNumber, customerId, orderDate, status, orderMethod, paymentMethod, paymentStatus, deliveryMethod, deliveryFee: effectiveDeliveryFee, note, items: lines });
      onSaved(updated);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法儲存訂單修改。");
    } finally {
      setSaving(false);
    }
  };

  const restore = async () => {
    setSaving(true);
    setError("");
    try {
      const updated = await request({ action: "restore" });
      onSaved(updated);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "無法復原訂單。");
    } finally {
      setSaving(false);
    }
  };

  return <div className="fixed inset-0 z-50 flex items-end bg-[#292824]/35 sm:items-center sm:justify-center sm:p-6">
    <div role="dialog" aria-modal="true" aria-label="修改訂單" className="max-h-[94vh] w-full max-w-5xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold tracking-[.16em] text-[#A09A90]">EDIT ORDER</p>
          <h2 className="mt-2 text-xl font-semibold">修改訂單</h2>
          <p className="mt-2 text-sm text-[#7D776E]">{shipped ? isConfirmedLiveSale ? "已出貨的商品與庫存紀錄維持鎖定。符合條件的訂單可另外調整總額。" : "已出貨訂單僅可修改付款方式、付款狀態與訂單備註；其餘內容已鎖定以維持庫存紀錄正確。" : cancelled ? "此訂單已取消。可按「復原訂單」恢復為預購中，不會扣除庫存。" : "可完整修改客戶、訂單資訊、商品、金額、付款與配送。"}</p>
        </div>
        <button aria-label="關閉修改訂單" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7E2DB] text-lg">×</button>
      </div>

      {loading ? <p className="py-12 text-center text-sm text-[#8D877E]">載入修改資料中…</p> : <>
        {isConfirmedLiveSale && <section aria-label="修改訂單金額" className="mt-5 rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] p-4">
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-sm font-semibold sm:max-w-xs">訂單總額（含運）
              <div className="mt-2 flex h-10 items-center gap-2 rounded-lg border border-[#E6E1DB] bg-white px-3 focus-within:border-[#78947E]">
                <span aria-hidden="true" className="shrink-0 text-xs text-[#746E65]">NT$</span>
                <input type="number" inputMode="numeric" min={0} max={maxOrderAmount} step={1} value={amount} disabled={saving || Boolean(amountLock)}
                  onChange={(event) => { setAmount(event.target.value); setAmountError(""); setAmountNotice(""); }}
                  className="min-w-0 flex-1 font-semibold tabular-nums outline-none disabled:text-[#817B72]" />
              </div>
            </label>
            {!amountLock && <>
              <button type="button" onClick={() => { void saveAmount(); }} disabled={saving || !amountDirty} className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg bg-[#48664F] px-3 text-sm font-semibold text-white disabled:opacity-45">儲存金額</button>
              {amountDirty && <button type="button" disabled={saving} onClick={() => { setAmount(String(savedAmount)); setAmountError(""); }} className={button}>還原金額</button>}
            </>}
          </div>
          <p className="mt-2 text-xs text-[#746E65]">{amountLock ?? "只更新訂單總額與淨利，不變更商品數量、單價、庫存或付款狀態。"}</p>
          {adjustment !== null && adjustment !== 0 && <p className="mt-1 text-xs font-semibold text-[#5E7665]">金額調整：{formatOrderAmountAdjustment(adjustment)}</p>}
          {amountError && <p role="alert" className="mt-2 text-sm text-[#A35F37]">{amountError}</p>}
          {amountNotice && <p role="status" className="mt-2 text-sm font-semibold text-[#477154]">{amountNotice}</p>}
        </section>}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm font-semibold">訂單編號<input value={orderNumber} disabled={shipped} onChange={(event) => setOrderNumber(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none disabled:bg-[#F4F1EC]" /></label>
          <label className="text-sm font-semibold">訂單日期<input type="date" value={orderDate} disabled={shipped} onChange={(event) => setOrderDate(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none disabled:bg-[#F4F1EC]" /></label>
          <label className="text-sm font-semibold">訂單狀態<select value={status} disabled={shipped} onChange={(event) => setStatus(event.target.value as StoredOrder["status"])} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none disabled:bg-[#F4F1EC]">{shipped ? <option>已出貨</option> : editableOrderStatuses.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="relative text-sm font-semibold sm:col-span-2 lg:col-span-3">客戶（{customerCategory}）<input value={customerSearch} disabled={shipped} onFocus={() => setCustomerPickerOpen(true)} onChange={(event) => { setCustomerSearch(event.target.value); setCustomerId(""); setCustomerPickerOpen(true); }} placeholder={`搜尋${customerCategory}客戶姓名、LINE@、電話或地址`} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none disabled:bg-[#F4F1EC]" />{customerPickerOpen && !shipped && <div className="absolute z-20 mt-2 max-h-64 w-full overflow-y-auto rounded-xl border border-[#E7E2DB] bg-white p-1.5 shadow-lg">{matchingCustomers.length ? matchingCustomers.map((customer) => <button type="button" key={customer.id} onMouseDown={(event) => event.preventDefault()} onClick={() => chooseCustomer(customer)} className="w-full rounded-lg px-3 py-2.5 text-left text-sm hover:bg-[#F5F3EF]"><b className="block text-[#48433C]">{customer.name}{customer.line_name ? ` · ${customer.line_name}` : ""}</b><span className="mt-1 block text-xs text-[#8D877E]">{[customer.customer_category, customer.preferred_delivery_method, customer.phone, customer.address].filter(Boolean).join(" · ")}</span></button>) : <p className="px-3 py-3 text-sm font-normal text-[#8D877E]">找不到符合的{customerCategory}客戶。</p>}</div>}</label>
          <label className="text-sm font-semibold">下單方式<select value={orderMethod} disabled={shipped} onChange={(event) => changeOrderMethod(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none disabled:bg-[#F4F1EC]"><option>社群下單</option><option>員工下單</option></select></label>
          <label className="text-sm font-semibold">付款方式<select value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none"><option>銀行轉帳</option><option>信用卡</option><option>現金</option><option>貨到付款</option></select></label>
          <label className="text-sm font-semibold">付款狀態<select value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none"><option>未付款</option><option>已付款</option></select></label>
          <label className="text-sm font-semibold">配送方式<select value={deliveryMethod} disabled={shipped} onChange={(event) => { const next = event.target.value; setDeliveryMethod(next); if (next === "賣貨便" && Number(deliveryFee) <= 0) setDeliveryFee("38"); }} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none disabled:bg-[#F4F1EC]"><option>門市自取</option><option>賣貨便</option></select></label>
          {deliveryMethod === "賣貨便" && <label className="text-sm font-semibold">賣貨便運費<input type="number" min="0" value={subtotal >= 2500 ? 0 : deliveryFee} disabled={shipped || subtotal >= 2500} onChange={(event) => setDeliveryFee(event.target.value)} className="mt-2 h-11 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm font-normal outline-none disabled:bg-[#F4F1EC]" /><small className="mt-1 block font-normal text-xs text-[#8D877E]">{subtotal >= 2500 ? "商品小計滿 NT$ 2,500，運費自動為 0。" : "預設 NT$ 38，可修改。"}</small></label>}
          <label className="text-sm font-semibold sm:col-span-2 lg:col-span-3">訂單備註<textarea value={note} onChange={(event) => setNote(event.target.value)} className="mt-2 min-h-20 w-full rounded-xl border border-[#E6E1DB] bg-[#FCFBF9] p-3 text-sm font-normal outline-none" /></label>
        </div>

        <section className="mt-6 overflow-hidden rounded-2xl border border-[#E9E5DF]">
          <div className="border-b border-[#F0EDE8] p-4"><b>訂購商品</b><div className="mt-3 flex gap-2"><select value={addProductId} disabled={shipped || !unselected.length} onChange={(event) => setAddProductId(event.target.value)} className="h-10 min-w-0 flex-1 rounded-lg border border-[#E6E1DB] bg-[#FCFBF9] px-3 text-sm outline-none">{unselected.map((product) => <option key={product.id} value={product.id}>{product.sku}｜{product.name} · 可售 {product.available_stock}</option>)}</select><button type="button" disabled={shipped || !unselected.length} onClick={addLine} className={button}>加入商品</button></div></div>
          <div className="divide-y divide-[#F0EDE8] md:hidden">{lines.map((line, index) => { const product = productById.get(line.productId); const productName = product?.name ?? "已刪除商品"; return <div key={line.productId} className="flex min-w-0 items-center gap-1.5 px-3 py-3"><span className="w-16 shrink-0 truncate font-mono text-[10px] text-[#6E695F]">{product?.sku ?? "已刪除商品"}</span><span className="min-w-0 flex-1 truncate text-sm font-semibold text-[#403C36]">{productName}{product?.specification ? ` · ${product.specification}` : ""}</span><input aria-label={`${productName} 單價`} disabled={shipped} type="number" min="0" value={line.unitPrice} onChange={(event) => setLine(index, { unitPrice: Math.max(0, Number(event.target.value) || 0) })} className="h-9 w-[58px] shrink-0 rounded-lg border border-[#E6E1DB] px-1.5 text-center text-sm disabled:bg-[#F4F1EC]" /><input aria-label={`${productName} 數量`} disabled={shipped} type="number" min="1" value={line.quantity} onChange={(event) => setLine(index, { quantity: Math.max(1, Number(event.target.value) || 1) })} className="h-9 w-10 shrink-0 rounded-lg border border-[#E6E1DB] px-1 text-center text-sm disabled:bg-[#F4F1EC]" /><button aria-label={`移除 ${productName}`} type="button" disabled={shipped} onClick={() => setLines((previous) => previous.filter((_, lineIndex) => lineIndex !== index))} className="flex h-8 w-8 shrink-0 items-center justify-center text-lg font-semibold text-[#A35F37] disabled:opacity-40">×</button></div>; })}</div>
          <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-[#FBFAF8] text-[11px] text-[#928C83]"><tr><th className="px-4 py-3">貨號</th><th className="px-3 py-3">商品名稱</th><th className="px-3 py-3">單價</th><th className="px-3 py-3">數量</th><th className="px-4 py-3 text-right">操作</th></tr></thead><tbody className="divide-y divide-[#F0EDE8]">{lines.map((line, index) => { const product = productById.get(line.productId); return <tr key={line.productId}><td className="px-4 py-3 font-mono text-xs">{product?.sku ?? "已刪除商品"}</td><td className="px-3 py-3"><b>{product?.name ?? "已刪除商品"}</b><small className="mt-1 block text-xs text-[#938D84]">{product?.specification ?? ""}</small></td><td className="px-3 py-3"><input disabled={shipped} type="number" min="0" value={line.unitPrice} onChange={(event) => setLine(index, { unitPrice: Math.max(0, Number(event.target.value) || 0) })} className="h-9 w-24 rounded-lg border border-[#E6E1DB] px-2 disabled:bg-[#F4F1EC]" /></td><td className="px-3 py-3"><input disabled={shipped} type="number" min="1" value={line.quantity} onChange={(event) => setLine(index, { quantity: Math.max(1, Number(event.target.value) || 1) })} className="h-9 w-20 rounded-lg border border-[#E6E1DB] px-2 disabled:bg-[#F4F1EC]" /></td><td className="px-4 py-3 text-right"><button type="button" disabled={shipped} onClick={() => setLines((previous) => previous.filter((_, lineIndex) => lineIndex !== index))} className="text-sm font-semibold text-[#A35F37] disabled:opacity-40">移除</button></td></tr>; })}</tbody></table></div>
        </section>
        {error && <p role="alert" className="mt-4 text-sm font-semibold text-[#A35F37]">{error}</p>}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={saving} className={button}>取消</button>
          {cancelled && <button type="button" onClick={() => { void restore(); }} disabled={saving} className="inline-flex h-10 items-center justify-center rounded-xl border border-[#D8E5DA] bg-[#EDF5EE] px-4 text-sm font-semibold text-[#45634C] disabled:opacity-45">復原訂單</button>}
          {amountDirty && <p className="self-center text-xs text-[#746E65]">請先在上方儲存或還原訂單金額。</p>}
          <button type="button" onClick={() => { void save(); }} disabled={saving || amountDirty} className="inline-flex h-10 items-center justify-center rounded-xl bg-[#292824] px-4 text-sm font-semibold text-white disabled:opacity-45">{saving ? "儲存中…" : shipped ? "儲存付款與備註" : "儲存訂單修改"}</button>
        </div>
      </>}
    </div>
  </div>;
}
