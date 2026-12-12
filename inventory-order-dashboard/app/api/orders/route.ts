import { NextRequest, NextResponse } from "next/server";
import { requireSignedIn, withRefreshedSession } from "@/lib/auth";
import { isOrderStatus } from "@/lib/order-status";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

type OrderItemInput = {
  productId?: unknown;
  productName?: unknown;
  category?: unknown;
  unitPrice?: unknown;
  unitCost?: unknown;
  quantity?: unknown;
};

type CreateOrderInput = {
  orderNumber?: unknown;
  customerId?: unknown;
  orderDate?: unknown;
  status?: unknown;
  orderMethod?: unknown;
  paymentMethod?: unknown;
  reconciliationStatus?: unknown;
  deliveryMethod?: unknown;
  deliveryFee?: unknown;
  note?: unknown;
  items?: unknown;
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const orderNumberPattern = /^\d{8}\d{3,}$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const orderMethods = ["社群下單", "員工下單"];
const paymentMethods = ["銀行轉帳", "信用卡", "現金", "貨到付款"];
const reconciliationStatuses = ["未付款", "已付款"];
const deliveryMethods = ["門市自取", "賣貨便"];
const orderListSelect = "id, order_number, order_date, status, order_method, payment_method, reconciliation_status, delivery_method, delivery_fee, note, subtotal, total, net_profit, created_at, customers(id, name, line_name, phone, address), order_items(id, product_id, product_name, category, unit_price, unit_cost, quantity, products(specification))";

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error && "message" in error && typeof error.message === "string") return error.message;
  return fallback;
}

const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const nonNegativeInteger = (value: unknown) => {
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 ? number : null;
};

function searchPattern(value: string) {
  // PostgREST 的 or 篩選以逗號與括號作為語法；移除這些保留字元，
  // 避免搜尋內容被當成篩選語法，同時保留中文、英數與一般商品名稱。
  return `%${value.replace(/[%,_()]/g, " ").replace(/\\s+/g, " ").trim()}%`;
}

function datePrefix(orderDate: string) {
  return orderDate.replaceAll("-", "");
}

async function nextOrderNumber(orderDate: string) {
  const prefix = datePrefix(orderDate);
  const { data, error } = await getSupabaseAdmin()
    .from("orders")
    .select("order_number")
    .like("order_number", `${prefix}%`);
  if (error) throw error;
  const lastSequence = (data ?? []).reduce((highest, order) => {
    const number = typeof order.order_number === "string" ? order.order_number : "";
    if (!new RegExp(`^${prefix}\\d{3,}$`).test(number)) return highest;
    return Math.max(highest, Number(number.slice(prefix.length)) || 0);
  }, 0);
  return `${prefix}${String(lastSequence + 1).padStart(3, "0")}`;
}

function validateOrder(input: CreateOrderInput) {
  const orderDate = text(input.orderDate);
  const orderNumber = text(input.orderNumber);
  const customerId = text(input.customerId);
  const status = text(input.status) || "預購中";
  const orderMethod = text(input.orderMethod);
  const paymentMethod = text(input.paymentMethod);
  const reconciliationStatus = text(input.reconciliationStatus) || "未付款";
  const deliveryMethod = text(input.deliveryMethod);
  const requestedDeliveryFee = input.deliveryFee === undefined ? null : nonNegativeInteger(input.deliveryFee);
  const note = text(input.note);

  if (!datePattern.test(orderDate)) return { error: "訂單日期格式不正確。" };
  if (orderNumber && !orderNumberPattern.test(orderNumber)) return { error: "訂單編號須為日期加上至少三位流水號，例如 20260730001。" };
  if (!isOrderStatus(status) || status === "已出貨") return { error: "訂單狀態不正確；請建立訂單後再執行出貨扣庫存。" };
  if (!orderMethods.includes(orderMethod)) return { error: "請選擇下單方式。" };
  if (!paymentMethods.includes(paymentMethod)) return { error: "付款方式不正確。" };
  if (!reconciliationStatuses.includes(reconciliationStatus)) return { error: "付款狀態不正確。" };
  if (!deliveryMethods.includes(deliveryMethod)) return { error: "配送方式不正確。" };
  if (input.deliveryFee !== undefined && requestedDeliveryFee === null) return { error: "運費必須為零或正整數。" };
  if (!customerId || !uuidPattern.test(customerId)) return { error: "請先選擇一位已建立的客戶。" };
  if (!Array.isArray(input.items) || input.items.length === 0) return { error: "請至少加入一項商品。" };

  const items = (input.items as OrderItemInput[]).map((item) => {
    const productId = text(item.productId);
    return {
      product_id: productId,
      product_name: text(item.productName),
      category: text(item.category),
      unit_price: nonNegativeInteger(item.unitPrice),
      unit_cost: nonNegativeInteger(item.unitCost),
      quantity: nonNegativeInteger(item.quantity),
    };
  });

  if (items.some((item) => !uuidPattern.test(item.product_id) || !item.product_name || item.unit_price === null || item.unit_cost === null || item.quantity === null || item.quantity < 1)) {
    return { error: "商品資料不完整。請使用商品資料庫中已建立的商品建立訂單。" };
  }

  const subtotal = items.reduce((sum, item) => sum + (item.unit_price ?? 0) * (item.quantity ?? 0), 0);
  const costTotal = items.reduce((sum, item) => sum + (item.unit_cost ?? 0) * (item.quantity ?? 0), 0);
  // 賣貨便預設 NT$38，低於免運門檻時允許人員依實際費用調整；
  // 達門檻或非賣貨便一律免運，避免前端傳入過期金額。
  const deliveryFee = deliveryMethod === "賣貨便" && subtotal < 2500
    ? requestedDeliveryFee ?? 38
    : 0;

  return {
    order: {
      requestedOrderNumber: orderNumber,
      customerId,
      orderDate,
      status,
      orderMethod,
      paymentMethod,
      reconciliationStatus,
      deliveryMethod,
      deliveryFee,
      note,
      subtotal,
      total: subtotal + deliveryFee,
      netProfit: subtotal + deliveryFee - costTotal,
      items: items.map((item) => ({ ...item, quantity: item.quantity as number, unit_price: item.unit_price as number, unit_cost: item.unit_cost as number })),
    },
  };
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireSignedIn(request);
    if (!auth.context) return auth.response!;
    const nextFor = new URL(request.url).searchParams.get("nextFor");
    if (nextFor) {
      if (!datePattern.test(nextFor)) return NextResponse.json({ message: "訂單日期格式不正確。" }, { status: 400 });
      return withRefreshedSession(NextResponse.json({ orderNumber: await nextOrderNumber(nextFor) }), auth.context);
    }

    const url = new URL(request.url);
    const includeId = url.searchParams.get("includeId") ?? "";
    const queryText = text(url.searchParams.get("query"));
    const startDate = url.searchParams.get("startDate") ?? "";
    const endDate = url.searchParams.get("endDate") ?? "";
    const status = url.searchParams.get("status") ?? "";
    const requestedPage = Number(url.searchParams.get("page") ?? "1");
    const requestedPageSize = Number(url.searchParams.get("pageSize") ?? "50");
    const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const pageSize = Number.isInteger(requestedPageSize) && requestedPageSize > 0 ? Math.min(requestedPageSize, 100) : 50;
    if ((startDate && !datePattern.test(startDate)) || (endDate && !datePattern.test(endDate))) return NextResponse.json({ message: "日期格式不正確。" }, { status: 400 });
    if (startDate && endDate && startDate > endDate) return NextResponse.json({ message: "結束日期不可早於起始日期。" }, { status: 400 });
    if (includeId && !uuidPattern.test(includeId)) return NextResponse.json({ message: "訂單資料不正確。" }, { status: 400 });
    if (queryText.length > 80) return NextResponse.json({ message: "搜尋關鍵字不可超過 80 個字。" }, { status: 400 });
    if (status && status !== "未付款" && !isOrderStatus(status)) return NextResponse.json({ message: "訂單狀態不正確。" }, { status: 400 });
    const supabase = getSupabaseAdmin();
    // Converted live-sale claims are marked at write time.  Filtering by this
    // indexed column avoids reading every historical claim for each page load.
    let query = supabase.from("orders").select(orderListSelect, { count: "exact" }).eq("order_source", "general").order("order_date", { ascending: false }).order("created_at", { ascending: false });
    if (startDate) query = query.gte("order_date", startDate);
    if (endDate) query = query.lte("order_date", endDate);
    if (status === "未付款") query = query.eq("reconciliation_status", "未付款");
    else if (status) query = query.eq("status", status);
    if (queryText) {
      const pattern = searchPattern(queryText);
      const [customerResult, itemResult, orderNumberResult] = await Promise.all([
        supabase.from("customers").select("id").or(`name.ilike.${pattern},line_name.ilike.${pattern}`).limit(200),
        supabase.from("order_items").select("order_id").ilike("product_name", pattern).limit(500),
        supabase.from("orders").select("id").ilike("order_number", pattern).limit(200),
      ]);
      if (customerResult.error) throw customerResult.error;
      if (itemResult.error) throw itemResult.error;
      if (orderNumberResult.error) throw orderNumberResult.error;
      const customerIds = (customerResult.data ?? []).map((customer) => customer.id);
      const itemOrderIds = (itemResult.data ?? []).map((item) => item.order_id).filter((id): id is string => typeof id === "string");
      const numberOrderIds = (orderNumberResult.data ?? []).map((order) => order.id);
      const matchingOrderIds = [...new Set([...itemOrderIds, ...numberOrderIds])];
      if (customerIds.length) {
        const { data: customerOrders, error: customerOrdersError } = await supabase.from("orders").select("id").in("customer_id", customerIds).limit(500);
        if (customerOrdersError) throw customerOrdersError;
        matchingOrderIds.push(...(customerOrders ?? []).map((order) => order.id));
      }
      const ids = [...new Set(matchingOrderIds)];
      if (!ids.length) {
        return withRefreshedSession(NextResponse.json({ orders: [], pagination: { page, pageSize, total: 0, totalPages: 1 } }), auth.context);
      }
      query = query.in("id", ids);
    }
    const offset = (page - 1) * pageSize;
    const [listResult, directResult] = await Promise.all([
      query.range(offset, offset + pageSize - 1),
      includeId ? supabase.from("orders").select(orderListSelect).eq("id", includeId).eq("order_source", "general").maybeSingle() : Promise.resolve({ data: null, error: null }),
    ]);
    if (listResult.error) throw listResult.error;
    if (directResult.error) throw directResult.error;
    const orders = directResult.data ? [directResult.data, ...(listResult.data ?? [])] : listResult.data ?? [];
    const total = listResult.count ?? 0;
    return withRefreshedSession(NextResponse.json({ orders, pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } }), auth.context);
  } catch (error) {
    return NextResponse.json({ message: errorMessage(error, "無法讀取訂單資料。") }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireSignedIn(request);
    if (!auth.context) return auth.response!;
    const validation = validateOrder(await request.json());
    if ("error" in validation) return NextResponse.json(validation, { status: 400 });

    const payload = validation.order;
    const supabase = getSupabaseAdmin();
    const { data: customer, error: customerError } = await supabase.from("customers").select("id, customer_category").eq("id", payload.customerId).single();
    if (customerError || !customer) return NextResponse.json({ message: "找不到選擇的客戶。" }, { status: 400 });
    const requiredCategory = payload.orderMethod === "員工下單" ? "員工" : "社群";
    if ((customer.customer_category || "社群") !== requiredCategory) return NextResponse.json({ message: `${payload.orderMethod}僅能選擇${requiredCategory}客戶。` }, { status: 400 });
    const orderNumber = payload.requestedOrderNumber || await nextOrderNumber(payload.orderDate);
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .insert({
        order_number: orderNumber,
        customer_id: payload.customerId,
        order_date: payload.orderDate,
        status: payload.status,
        order_method: payload.orderMethod,
        payment_method: payload.paymentMethod,
        reconciliation_status: payload.reconciliationStatus,
        delivery_method: payload.deliveryMethod,
        delivery_fee: payload.deliveryFee,
        note: payload.note,
        subtotal: payload.subtotal,
        total: payload.total,
        net_profit: payload.netProfit,
        order_source: "general",
      })
      .select("id, order_number, status, total, net_profit")
      .single();
    if (orderError) {
      if (orderError.code === "23505") return NextResponse.json({ message: "訂單編號已存在，請重新開啟建立訂單頁以取得最新編號。" }, { status: 409 });
      throw orderError;
    }

    const { error: itemsError } = await supabase.from("order_items").insert(payload.items.map((item) => ({
      order_id: order.id,
      product_id: item.product_id,
      product_name: item.product_name,
      category: item.category,
      unit_price: item.unit_price,
      unit_cost: item.unit_cost,
      quantity: item.quantity,
    })));
    if (itemsError) {
      await supabase.from("orders").delete().eq("id", order.id);
      throw itemsError;
    }

    return withRefreshedSession(NextResponse.json({ order }, { status: 201 }), auth.context);
  } catch (error) {
    return NextResponse.json({ message: errorMessage(error, "無法建立訂單。") }, { status: 500 });
  }
}
