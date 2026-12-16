import { NextRequest, NextResponse } from "next/server";
import { requireSignedIn, withRefreshedSession } from "@/lib/auth";
import { confirmedOrderAmountLock, orderAmountAdjustment, parseOrderAmount, profitAfterAmountChange, totalWithAdjustment } from "@/lib/order-amount";
import { isOrderPaymentStatus, isOrderStatus } from "@/lib/order-status";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
type OrderItemInput = { productId?: unknown; unitPrice?: unknown; quantity?: unknown };
type UpdateOrderInput = { action?: unknown; orderNumber?: unknown; customerId?: unknown; orderDate?: unknown; status?: unknown; orderMethod?: unknown; paymentMethod?: unknown; paymentStatus?: unknown; deliveryMethod?: unknown; deliveryFee?: unknown; note?: unknown; items?: unknown; amount?: unknown; expectedAmount?: unknown };

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const orderNumberPattern = /^\d{8}\d{3,}$/;
const orderMethods = ["社群下單", "員工下單"];
const paymentMethods = ["銀行轉帳", "信用卡", "現金", "貨到付款"];
const paymentStatuses = ["未付款", "已付款"];
const deliveryMethods = ["門市自取", "賣貨便"];
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const integer = (value: unknown) => { const number = Number(value); return Number.isInteger(number) && number >= 0 ? number : null; };
const amountStateSelect = "status, order_source, reconciliation_status, subtotal, delivery_fee, total, net_profit, updated_at, live_sale_claims(status, live_sale_campaigns(status))";
const orderSelect = `id, order_number, order_date, order_method, payment_method, delivery_method, note, created_at, ${amountStateSelect}, customers(id, name, line_name, phone, address), order_items(id, product_id, product_name, category, unit_price, unit_cost, quantity, products(specification))` as const;

class OrderAmountError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
  }
}

async function requireUnrecordedAmount(supabase: ReturnType<typeof getSupabaseAdmin>, id: string) {
  const { data, error } = await supabase.from("financial_transactions").select("id").eq("order_id", id).limit(1);
  if (error) throw new Error(error.message);
  if (data?.length) throw new OrderAmountError("這筆訂單已有收支紀錄，不能直接修改金額。");
}

function validateUpdate(input: UpdateOrderInput) {
  const orderNumber = text(input.orderNumber); const customerId = text(input.customerId); const orderDate = text(input.orderDate); const status = text(input.status); const orderMethod = text(input.orderMethod); const paymentMethod = text(input.paymentMethod); const paymentStatus = text(input.paymentStatus); const deliveryMethod = text(input.deliveryMethod); const deliveryFee = input.deliveryFee === undefined ? null : integer(input.deliveryFee); const note = text(input.note);
  if (!orderNumberPattern.test(orderNumber)) return { error: "訂單編號須為日期加上至少三位流水號。" };
  if (!uuidPattern.test(customerId)) return { error: "請選擇客戶。" };
  if (!datePattern.test(orderDate)) return { error: "訂單日期格式不正確。" };
  if (!isOrderStatus(status) || status === "已出貨") return { error: "訂單狀態不正確；出貨請使用扣除庫存按鈕。" };
  if (!orderMethods.includes(orderMethod)) return { error: "請選擇下單方式。" };
  if (!paymentMethods.includes(paymentMethod) || !paymentStatuses.includes(paymentStatus) || !deliveryMethods.includes(deliveryMethod)) return { error: "付款或配送資料不正確。" };
  if (input.deliveryFee !== undefined && deliveryFee === null) return { error: "運費必須為零或正整數。" };
  if (!Array.isArray(input.items) || !input.items.length) return { error: "請至少保留一項商品。" };
  const items = (input.items as OrderItemInput[]).map((item) => ({ productId: text(item.productId), unitPrice: integer(item.unitPrice), quantity: integer(item.quantity) }));
  if (items.some((item) => !uuidPattern.test(item.productId) || item.unitPrice === null || item.quantity === null || item.quantity < 1)) return { error: "訂購商品資料不完整。" };
  if (new Set(items.map((item) => item.productId)).size !== items.length) return { error: "同一商品請合併為一筆訂購明細。" };
  return { payload: { orderNumber, customerId, orderDate, status, orderMethod, paymentMethod, paymentStatus, deliveryMethod, deliveryFee, note, items: items as Array<{ productId: string; unitPrice: number; quantity: number }> } };
}

async function applyOrderStatusChange(id: string, field: "shipping" | "payment", target: string, performedBy: string) {
  const supabase = getSupabaseAdmin();
  const { error: changeError } = await supabase.rpc("apply_order_status_change", {
    p_order_id: id, p_field: field, p_target: target, p_performed_by: performedBy,
  });
  if (changeError) throw new Error(changeError.message);
}

async function markOrderArrived(id: string) {
  const supabase = getSupabaseAdmin();
  const { data: current, error: currentError } = await supabase
    .from("orders")
    .select("id, status")
    .eq("id", id)
    .single();
  if (currentError || !current) throw new Error("找不到訂單。");
  if (current.status === "已取消") throw new Error("已取消的訂單無法標記到貨。");
  if (current.status === "已出貨") throw new Error("已出貨的訂單無法標記到貨。");
  if (current.status !== "預購中") throw new Error("只有預購中的訂單可以標記到貨。");

  const { data, error } = await supabase
    .from("orders")
    .update({ status: "未出貨", updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(orderSelect)
    .single();
  if (error) throw error;
  return data;
}

async function updateOrder(id: string, input: UpdateOrderInput) {
  const validation = validateUpdate(input); if ("error" in validation) throw new Error(validation.error);
  const payload = validation.payload; const supabase = getSupabaseAdmin();
  const { data: current, error: currentError } = await supabase.from("orders").select(amountStateSelect).eq("id", id).single();
  if (currentError || !current) throw new Error("找不到訂單。");
  if (current.status === "已出貨") throw new Error("訂單已扣庫存並出貨，不能直接修改；如需修正請先建立新的調整紀錄。 ");
  const { data: customer, error: customerError } = await supabase.from("customers").select("id, customer_category").eq("id", payload.customerId).single();
  if (customerError || !customer) throw new Error("找不到選擇的客戶。");
  const requiredCategory = payload.orderMethod === "員工下單" ? "員工" : "社群";
  if ((customer.customer_category || "社群") !== requiredCategory) throw new Error(`${payload.orderMethod}僅能選擇${requiredCategory}客戶。`);
  const productIds = payload.items.map((item) => item.productId);
  const { data: products, error: productError } = await supabase.from("products").select("id, name, category, cost").in("id", productIds);
  if (productError || (products ?? []).length !== productIds.length) throw new Error("部分商品已不存在，請重新選擇。");
  const productsById = new Map((products ?? []).map((product) => [product.id, product]));
  const subtotal = payload.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const costTotal = payload.items.reduce((sum, item) => sum + (productsById.get(item.productId)?.cost ?? 0) * item.quantity, 0);
  const deliveryFee = payload.deliveryMethod === "賣貨便" && subtotal < 2500 ? payload.deliveryFee ?? 38 : 0;
  const adjustment = current.order_source === "live_sale" ? orderAmountAdjustment(current.total, current.subtotal, current.delivery_fee) : 0;
  const total = totalWithAdjustment(subtotal, deliveryFee, adjustment);
  if (total === null) throw new OrderAmountError("調整後的訂單總額無效，請先修正金額調整。", 400);
  if (current.order_source === "live_sale" && total !== current.total) {
    const locked = confirmedOrderAmountLock(current);
    if (locked) throw new OrderAmountError(locked);
    await requireUnrecordedAmount(supabase, id);
  }
  const { data: updated, error: headerError } = await supabase.from("orders").update({ order_number: payload.orderNumber, customer_id: payload.customerId, order_date: payload.orderDate, status: payload.status, order_method: payload.orderMethod, payment_method: payload.paymentMethod, reconciliation_status: payload.paymentStatus, delivery_method: payload.deliveryMethod, delivery_fee: deliveryFee, note: payload.note, subtotal, total, net_profit: total - costTotal, updated_at: new Date().toISOString() }).eq("id", id).eq("updated_at", current.updated_at).select("id").maybeSingle();
  if (headerError) throw headerError;
  if (!updated) throw new OrderAmountError("訂單已更新，請重新開啟後再修改。");
  const { error: deleteError } = await supabase.from("order_items").delete().eq("order_id", id); if (deleteError) throw deleteError;
  const { error: insertError } = await supabase.from("order_items").insert(payload.items.map((item) => ({ order_id: id, product_id: item.productId, product_name: productsById.get(item.productId)?.name ?? "", category: productsById.get(item.productId)?.category ?? "", unit_price: item.unitPrice, unit_cost: productsById.get(item.productId)?.cost ?? 0, quantity: item.quantity })));
  if (insertError) throw insertError;
  const { data, error } = await supabase.from("orders").select(orderSelect).eq("id", id).single(); if (error) throw error;
  return data;
}

async function updateConfirmedOrderAmount(id: string, input: UpdateOrderInput) {
  const amount = parseOrderAmount(input.amount);
  const expectedAmount = parseOrderAmount(input.expectedAmount);
  if (amount === null || expectedAmount === null) throw new OrderAmountError("請輸入零或正整數的台幣訂單金額。", 400);
  const supabase = getSupabaseAdmin();
  const { data: current, error: currentError } = await supabase.from("orders").select(amountStateSelect).eq("id", id).maybeSingle();
  if (currentError) throw new Error(currentError.message);
  if (!current) throw new OrderAmountError("找不到這張訂單。", 404);
  const lock = confirmedOrderAmountLock(current);
  if (lock) throw new OrderAmountError(lock);
  if (current.total !== expectedAmount) throw new OrderAmountError("訂單總額已變更，請重新開啟訂單再確認。");
  await requireUnrecordedAmount(supabase, id);

  const netProfit = profitAfterAmountChange(current.net_profit, current.total, amount);
  if (netProfit === null) throw new OrderAmountError("目前金額會使淨利超出可儲存範圍。", 400);
  const { data: order, error } = await supabase.from("orders")
    .update({ total: amount, net_profit: netProfit, updated_at: new Date().toISOString() })
    .eq("id", id).eq("order_source", "live_sale").eq("updated_at", current.updated_at)
    .eq("reconciliation_status", "未付款").neq("status", "已取消")
    .select(orderSelect).maybeSingle();
  if (error) throw new Error(error.message);
  if (!order) throw new OrderAmountError("訂單狀態已變更，請重新開啟後再試。");
  return order;
}

async function updateShippedOrderPayment(id: string, input: UpdateOrderInput) {
  const paymentMethod = text(input.paymentMethod);
  const paymentStatus = text(input.paymentStatus);
  const note = text(input.note);
  if (!paymentMethods.includes(paymentMethod) || !paymentStatuses.includes(paymentStatus)) {
    throw new Error("付款資料不正確。");
  }

  const supabase = getSupabaseAdmin();
  const { data: current, error: currentError } = await supabase
    .from("orders")
    .select("id, status")
    .eq("id", id)
    .single();
  if (currentError || !current) throw new Error("找不到訂單。");
  if (current.status !== "已出貨") throw new Error("這張訂單尚未出貨，請使用完整修改功能。");

  const { data, error } = await supabase
    .from("orders")
    .update({
      payment_method: paymentMethod,
      reconciliation_status: paymentStatus,
      note,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select(orderSelect)
    .single();
  if (error) throw error;
  return data;
}

async function restoreCancelledOrder(id: string) {
  const supabase = getSupabaseAdmin();
  const { data: current, error: currentError } = await supabase
    .from("orders")
    .select("id, status")
    .eq("id", id)
    .single();
  if (currentError || !current) throw new Error("找不到訂單。");
  if (current.status !== "已取消") throw new Error("只有已取消的訂單可以復原。");

  const { data, error } = await supabase
    .from("orders")
    .update({ status: "預購中", updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(orderSelect)
    .single();
  if (error) throw error;
  return data;
}

export async function GET(request: NextRequest, { params }: Context) {
  try { const auth = await requireSignedIn(request); if (!auth.context) return auth.response!; const { id } = await params; if (!uuidPattern.test(id)) return NextResponse.json({ message: "訂單資料不正確。" }, { status: 400 }); const { data, error } = await getSupabaseAdmin().from("orders").select(orderSelect).eq("id", id).maybeSingle(); if (error) throw error; if (!data) return NextResponse.json({ message: "找不到這張訂單。" }, { status: 404 }); return withRefreshedSession(NextResponse.json({ order: data }), auth.context); } catch (error) { return NextResponse.json({ message: error instanceof Error ? error.message : "無法讀取訂單資料。" }, { status: 503 }); }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const auth = await requireSignedIn(request);
    if (!auth.context) return auth.response!;
    const { id } = await params;
    if (!uuidPattern.test(id)) return NextResponse.json({ message: "訂單資料不正確。" }, { status: 400 });
    const body = await request.json() as UpdateOrderInput;
    const reply = (order: unknown) => withRefreshedSession(NextResponse.json({ order }), auth.context!);
    const performedBy = auth.context.profile.displayName;
    if (body.action === "complete") {
      await applyOrderStatusChange(id, "shipping", "已出貨", performedBy);
      const { data, error } = await getSupabaseAdmin().from("orders").select(orderSelect).eq("id", id).single();
      if (error) throw new Error(error.message);
      return reply(data);
    }
    if (body.action === "setStatus") {
      const status = text(body.status);
      if (!isOrderStatus(status)) return NextResponse.json({ message: "訂單狀態不正確。" }, { status: 400 });
      await applyOrderStatusChange(id, "shipping", status, performedBy);
      return withRefreshedSession(NextResponse.json({ ok: true }), auth.context);
    }
    if (body.action === "setPaymentStatus") {
      const status = text(body.paymentStatus);
      if (!isOrderPaymentStatus(status)) return NextResponse.json({ message: "付款狀態不正確。" }, { status: 400 });
      await applyOrderStatusChange(id, "payment", status, performedBy);
      return withRefreshedSession(NextResponse.json({ ok: true }), auth.context);
    }
    if (body.action === "arrive") return reply(await markOrderArrived(id));
    if (body.action === "update") return reply(await updateOrder(id, body));
    if (body.action === "updateConfirmedAmount") return reply(await updateConfirmedOrderAmount(id, body));
    if (body.action === "updatePayment") return reply(await updateShippedOrderPayment(id, body));
    if (body.action === "restore") return reply(await restoreCancelledOrder(id));
    return NextResponse.json({ message: "不支援的訂單操作。" }, { status: 400 });
  } catch (error) {
    if (error instanceof OrderAmountError) return NextResponse.json({ message: error.message }, { status: error.status });
    return NextResponse.json({ message: error instanceof Error ? error.message : "無法更新訂單。" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try { const auth = await requireSignedIn(request); if (!auth.context) return auth.response!; const { id } = await params; if (!uuidPattern.test(id)) return NextResponse.json({ message: "訂單資料不正確。" }, { status: 400 }); const { error } = await getSupabaseAdmin().rpc("delete_order_and_restore_stock", { p_order_id: id, p_performed_by: auth.context.profile.displayName }); if (error) throw error; return withRefreshedSession(NextResponse.json({ ok: true, id }), auth.context); } catch (error) { return NextResponse.json({ message: error instanceof Error ? error.message : "無法刪除訂單。" }, { status: 500 }); }
}
