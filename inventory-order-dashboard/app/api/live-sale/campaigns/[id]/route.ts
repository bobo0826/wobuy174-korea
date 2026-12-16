import { NextRequest, NextResponse } from "next/server";
import { requireSignedIn, withRefreshedSession } from "@/lib/auth";
import { googleSheetCsvUrls } from "@/lib/google-sheet-import";
import { promoteLiveSaleProduct } from "@/lib/live-sale-products";
import { countsTowardLiveSaleDemand, summarizePendingLiveSaleStock, type LiveSaleDemandSource } from "@/lib/live-sale-availability";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
type ClaimStatus = "待核對" | "待結帳" | "已結帳" | "已轉訂單" | "已取消";
type ConvertedOrder = Record<string, unknown> & { status: string; order_items: Array<Record<string, unknown>> };

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const campaignStatuses = ["進行中", "已結單", "已封存"];
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";
const nonNegativeInteger = (value: unknown) => value === null || value === "" || value === undefined ? null : (Number.isInteger(Number(value)) && Number(value) >= 0 ? Number(value) : undefined);
const errorMessage = (error: unknown, fallback: string) => {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return fallback;
};

function buildCampaignDetail(
  campaign: Record<string, unknown>,
  claims: Array<Record<string, unknown>>,
  items: Array<Record<string, unknown>>,
  products: Array<Record<string, unknown>>,
  allocations: Array<Record<string, unknown>>,
  convertedOrders: ConvertedOrder[],
  liveSaleProducts: Array<Record<string, unknown>>,
) {
  const itemsByClaim = new Map<string, Array<Record<string, unknown>>>();
  for (const item of items) {
    const claimItems = itemsByClaim.get(item.claim_id as string) ?? [];
    claimItems.push(item);
    itemsByClaim.set(item.claim_id as string, claimItems);
  }
  const productById = new Map(products.map((product) => [product.id as string, product]));
  const liveProductById = new Map(liveSaleProducts.map((product) => [product.id as string, product]));
  const receivedByProductId = new Map(
    allocations.map((allocation) => [
      allocation.product_id as string,
      Number(allocation.received_quantity) || 0,
    ]),
  );
  const convertedOrderById = new Map(convertedOrders.map((order) => [order.id as string, order]));
  const hydratedClaims: Array<Record<string, unknown> & { items: Array<Record<string, unknown>>; converted_order: ConvertedOrder | null }> = claims.map((claim) => ({
    ...claim,
    converted_order: typeof claim.converted_order_id === "string" ? convertedOrderById.get(claim.converted_order_id) ?? null : null,
    items: itemsByClaim.get(claim.id as string) ?? [],
  }));

  const summary = { claimCount: 0, activeAmount: 0, paidAmount: 0, pendingAmount: 0, unresolvedCount: 0 };
  const procurementLines = new Map<string, {
    productId: string | null;
    liveSaleProductId: string | null;
    productName: string;
    specification: string;
    category: string;
    orderStatus: "已下單" | "未下單";
    demandQuantity: number;
    paidQuantity: number;
    unresolvedQuantity: number;
    sourceClaims: Array<LiveSaleDemandSource & { customerId: string }>;
    pendingClaims: LiveSaleDemandSource[];
  }>();

  const lineFor = (item: Record<string, unknown>) => {
    const liveSaleProductId = text(item.live_sale_product_id) || null;
    const productId = text(item.product_id) || (liveSaleProductId ? text(liveProductById.get(liveSaleProductId)?.promoted_product_id) : "") || null;
    const key = productId ?? (liveSaleProductId ? `live:${liveSaleProductId}` : `unresolved:${String(item.product_name)}:${String(item.specification)}`);
    const current = procurementLines.get(key) ?? {
      productId,
      liveSaleProductId,
      productName: String(item.product_name || "待確認商品"),
      specification: String(item.specification || ""),
      category: String(item.category || ""),
      orderStatus: "已下單" as const,
      demandQuantity: 0,
      paidQuantity: 0,
      unresolvedQuantity: 0,
      sourceClaims: [],
      pendingClaims: [],
    };
    procurementLines.set(key, current);
    return current;
  };

  for (const claim of hydratedClaims) {
    const status = claim.status as ClaimStatus;
    const converted = claim.converted_order;
    const amount = converted && typeof converted.total === "number"
      ? Math.max(0, converted.total - (Number(converted.delivery_fee) || 0))
      : Number(claim.claim_total) || 0;
    const countsAsRevenue = status !== "已取消" && converted?.status !== "已取消";
    summary.claimCount += 1;
    if (countsAsRevenue) summary.activeAmount += amount;
    if (countsAsRevenue && (status === "已結帳" || status === "已轉訂單")) summary.paidAmount += amount;
    if (status === "待結帳") summary.pendingAmount += amount;
    if (status === "待核對") summary.unresolvedCount += 1;
    if (status === "已取消") continue;

    const source = {
      claimId: String(claim.id),
      claimNumber: String(claim.claim_number),
      customerId: text(claim.customer_id),
      customerName: text(claim.customer_name) || text(claim.line_name) || "未配對客戶",
      createdAt: String(claim.created_at),
    };
    // 歷史數量保留原始喊單，不受出貨或正式訂單調整影響。
    for (const item of claim.items) {
      const current = lineFor(item);
      const quantity = Number(item.quantity) || 0;
      current.demandQuantity += quantity;
      if (status === "已結帳" || status === "已轉訂單") current.paidQuantity += quantity;
      if (!current.productId || status === "待核對") current.unresolvedQuantity += quantity;
      current.sourceClaims.push({ ...source, quantity });
    }

    // 已轉單且尚未出貨時，按正式訂單目前的品項與數量計算，不重算原始喊單。
    if (!countsTowardLiveSaleDemand(status, claim.converted_order?.status)) continue;
    for (const item of claim.converted_order?.order_items ?? claim.items) {
      const quantity = Number(item.quantity);
      if (!Number.isInteger(quantity) || quantity <= 0) continue;
      lineFor(item).pendingClaims.push({ ...source, quantity });
    }
  }

  // 檔期商品庫中尚未被喊單的商品也需要在採購表可見：人員若實際買到它，
  // 可直接由採購表登錄到貨，首次登錄時才會建立正式商品與庫存。
  const claimedLiveProductIds = new Set(
    items
      .map((item) => item.live_sale_product_id)
      .filter((value): value is string => typeof value === "string" && Boolean(value)),
  );
  for (const liveProduct of liveSaleProducts) {
    const liveSaleProductId = typeof liveProduct.id === "string" ? liveProduct.id : "";
    if (!liveSaleProductId || claimedLiveProductIds.has(liveSaleProductId) || procurementLines.has(`live:${liveSaleProductId}`)) continue;
    const productId = typeof liveProduct.promoted_product_id === "string" && liveProduct.promoted_product_id
      ? liveProduct.promoted_product_id
      : null;
    if (productId && procurementLines.has(productId)) continue;
    procurementLines.set(productId ?? `live:${liveSaleProductId}`, {
      productId,
      liveSaleProductId,
      productName: String(liveProduct.name || "未命名檔期商品"),
      specification: String(liveProduct.specification || ""),
      category: String(liveProduct.category || ""),
      orderStatus: "未下單",
      demandQuantity: 0,
      paidQuantity: 0,
      unresolvedQuantity: 0,
      sourceClaims: [],
      pendingClaims: [],
    });
  }

  const procurement = [...procurementLines.values()].map(({ sourceClaims, pendingClaims, ...line }) => {
    const product = line.productId ? productById.get(line.productId) : undefined;
    const displayProduct = product ?? (line.liveSaleProductId ? liveProductById.get(line.liveSaleProductId) : undefined);
    const availableQuantity = product && product.available_stock !== null && product.available_stock !== undefined ? Number(product.available_stock) : null;
    const buyers = new Map<string, { id: string; name: string; quantity: number }>();
    for (const source of sourceClaims.sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
      const buyerId = source.customerId || source.claimId;
      const buyer = buyers.get(buyerId);
      if (buyer) buyer.quantity += source.quantity;
      else buyers.set(buyerId, { id: buyerId, name: source.customerName, quantity: source.quantity });
    }
    return {
      ...line,
      productName: text(displayProduct?.name) || line.productName,
      category: displayProduct ? text(displayProduct.category) : line.category,
      specification: displayProduct ? text(displayProduct.specification) : line.specification,
      receivedQuantity: line.productId
        ? receivedByProductId.get(line.productId) ?? 0
        : null,
      availableQuantity,
      ...summarizePendingLiveSaleStock(availableQuantity, pendingClaims),
      availabilityNote: product ? "已同步商品資料庫可售庫存" : "",
      buyers: [...buyers.values()],
    };
  }).sort((a, b) => a.orderStatus.localeCompare(b.orderStatus, "zh-Hant") || b.demandQuantity - a.demandQuantity || a.productName.localeCompare(b.productName, "zh-Hant"));

  return { campaign, claims: hydratedClaims, summary, procurement };
}

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const auth = await requireSignedIn(request);
    if (!auth.context) return auth.response!;
    const { id } = await params;
    if (!uuidPattern.test(id)) return NextResponse.json({ message: "連線檔期資料不正確。" }, { status: 400 });
    const supabase = getSupabaseAdmin();
    const { data: campaign, error: campaignError } = await supabase
      .from("live_sale_campaigns")
      .select("id, name, campaign_code, status, start_date, end_date, note, source_spreadsheet_url, created_by, created_at, updated_at")
      .eq("id", id)
      .maybeSingle();
    if (campaignError) throw campaignError;
    if (!campaign) return NextResponse.json({ message: "找不到連線檔期。" }, { status: 404 });

    const { data: claims, error: claimError } = await supabase
      .from("live_sale_claims")
      .select("id, campaign_id, claim_number, customer_id, customer_name, line_name, community_name, source_inbox_id, status, notification_status, claim_total, note, payment_marked_at, payment_marked_by, converted_order_id, created_at, updated_at, customers(id, name, line_name, preferred_delivery_method)")
      .eq("campaign_id", id)
      .order("created_at", { ascending: false });
    if (claimError) throw claimError;
    const claimIds = (claims ?? []).map((claim) => claim.id);
    const { data: items, error: itemError } = claimIds.length
      ? await supabase.from("live_sale_claim_items").select("id, claim_id, product_id, live_sale_product_id, product_name, category, specification, unit_price, quantity, created_at").in("claim_id", claimIds)
      : { data: [], error: null };
    if (itemError) throw itemError;
    const { data: liveSaleProducts, error: liveSaleProductError } = await supabase
      .from("live_sale_products")
      .select("id, campaign_id, name, category, specification, promoted_product_id")
      .eq("campaign_id", id);
    if (liveSaleProductError) throw liveSaleProductError;
    const convertedOrderIds = [...new Set((claims ?? []).map((claim) => claim.converted_order_id).filter((orderId): orderId is string => typeof orderId === "string" && uuidPattern.test(orderId)))];
    const { data: convertedOrders, error: convertedOrderError } = convertedOrderIds.length
      ? await supabase.from("orders").select("id, order_number, status, payment_method, reconciliation_status, delivery_method, delivery_fee, total, net_profit, order_items(product_id, product_name, category, quantity)").in("id", convertedOrderIds)
      : { data: [], error: null };
    if (convertedOrderError) throw convertedOrderError;
    const productIds = [...new Set([
      ...(items ?? []).map((item) => item.product_id),
      ...(liveSaleProducts ?? []).map((item) => item.promoted_product_id),
      ...(convertedOrders ?? []).flatMap((order) => order.order_items.map((item) => item.product_id)),
    ].filter((item): item is string => typeof item === "string" && uuidPattern.test(item)))];
    const { data: products, error: productError } = productIds.length
      ? await supabase.from("products").select("id, name, category, specification, available_stock").in("id", productIds)
      : { data: [], error: null };
    if (productError) throw productError;
    const { data: allocations, error: allocationError } = productIds.length
      ? await supabase
        .from("live_sale_campaign_products")
        .select("product_id, received_quantity")
        .eq("campaign_id", id)
        .in("product_id", productIds)
      : { data: [], error: null };
    if (allocationError) throw allocationError;
    return withRefreshedSession(NextResponse.json(buildCampaignDetail(campaign, claims ?? [], items ?? [], products ?? [], allocations ?? [], convertedOrders ?? [], liveSaleProducts ?? [])), auth.context);
  } catch (error) {
    return NextResponse.json({ message: errorMessage(error, "無法讀取連線檔期內容。") }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const auth = await requireSignedIn(request);
    if (!auth.context) return auth.response!;
    const { id } = await params;
    if (!uuidPattern.test(id)) return NextResponse.json({ message: "連線檔期資料不正確。" }, { status: 400 });
    const body = await request.json() as Record<string, unknown>;
    const action = text(body.action);
    const supabase = getSupabaseAdmin();
    const { data: currentCampaign, error: currentCampaignError } = await supabase
      .from("live_sale_campaigns")
      .select("id, status, campaign_code")
      .eq("id", id)
      .maybeSingle();
    if (currentCampaignError) throw currentCampaignError;
    if (!currentCampaign) return NextResponse.json({ message: "找不到連線檔期。" }, { status: 404 });
    if (currentCampaign.status === "已封存") {
      return NextResponse.json({ message: "已封存檔期僅供查看，不能再修改。" }, { status: 409 });
    }

    if (action === "updateSupply") {
      const productId = text(body.productId);
      const availableQuantity = nonNegativeInteger(body.availableQuantity);
      const note = text(body.note);
      if (!uuidPattern.test(productId) || availableQuantity === undefined) return NextResponse.json({ message: "可供應數量資料不正確。" }, { status: 400 });
      const { data, error } = await supabase
        .from("live_sale_campaign_products")
        .upsert({ campaign_id: id, product_id: productId, available_quantity: availableQuantity, note, updated_by: auth.context.profile.displayName, updated_at: new Date().toISOString() }, { onConflict: "campaign_id,product_id" })
        .select("product_id, available_quantity, note, updated_at")
        .single();
      if (error) throw error;
      return withRefreshedSession(NextResponse.json({ allocation: data }), auth.context);
    }

    if (action === "updateReceived") {
      const productId = text(body.productId);
      const receivedQuantity = nonNegativeInteger(body.receivedQuantity);
      if (!uuidPattern.test(productId) || receivedQuantity === undefined || receivedQuantity === null) {
        return NextResponse.json({ message: "到貨數量資料不正確。" }, { status: 400 });
      }
      const { data, error } = await supabase.rpc("set_live_sale_received_quantity", {
        p_campaign_id: id,
        p_product_id: productId,
        p_received_quantity: receivedQuantity,
        p_performed_by: auth.context.profile.displayName,
      });
      if (error) throw error;
      const receipt = Array.isArray(data) ? data[0] : data;
      return withRefreshedSession(NextResponse.json({ receipt }), auth.context);
    }

    if (action === "updateReceivedBatch") {
      const rawEntries = Array.isArray(body.entries) ? body.entries : [];
      if (!rawEntries.length) {
        return NextResponse.json({ message: "沒有需要更新的到貨數量。" }, { status: 400 });
      }
      const formalEntries = new Map<string, number>();
      const stagedEntries = new Map<string, number>();
      for (const rawEntry of rawEntries) {
        if (!rawEntry || typeof rawEntry !== "object") {
          return NextResponse.json({ message: "批量到貨資料不正確。" }, { status: 400 });
        }
        const entry = rawEntry as Record<string, unknown>;
        const productId = text(entry.productId);
        const liveSaleProductId = text(entry.liveSaleProductId);
        const target = productId || liveSaleProductId;
        const entries = productId ? formalEntries : stagedEntries;
        const receivedQuantity = entry.receivedQuantity;
        if (!uuidPattern.test(target) || Boolean(productId && liveSaleProductId) || entries.has(target) ||
          typeof receivedQuantity !== "number" || !Number.isInteger(receivedQuantity) || receivedQuantity < (productId ? 0 : 1) || receivedQuantity > 2147483647) {
          return NextResponse.json({ message: "批量到貨資料不正確，請確認商品與數量。" }, { status: 400 });
        }
        entries.set(target, receivedQuantity);
      }

      if (stagedEntries.size) {
        const { data: stagedProducts, error } = await supabase
          .from("live_sale_products")
          .select("id, promoted_product_id")
          .eq("campaign_id", id)
          .in("id", [...stagedEntries.keys()]);
        if (error) throw error;
        if (stagedProducts.length !== stagedEntries.size) {
          return NextResponse.json({ message: "有檔期商品已不存在，請重新整理後再更新。" }, { status: 409 });
        }
        for (const staged of stagedProducts) {
          if (staged.promoted_product_id && formalEntries.has(staged.promoted_product_id)) {
            return NextResponse.json({ message: "有商品已轉為正式商品且重複修改，請重新整理後再更新。" }, { status: 409 });
          }
        }
        // 正式商品建立沿用既有流程；所有到貨與庫存異動則交給同一次批量交易。
        for (const [liveSaleProductId, receivedQuantity] of stagedEntries) {
          const promoted = await promoteLiveSaleProduct(currentCampaign, liveSaleProductId);
          if (formalEntries.has(promoted.product.id)) {
            return NextResponse.json({ message: "有商品重複修改，請重新整理後再更新。" }, { status: 409 });
          }
          formalEntries.set(promoted.product.id, receivedQuantity);
        }
      }
      const { data, error } = await supabase.rpc("set_live_sale_received_quantities", {
        p_campaign_id: id,
        p_entries: [...formalEntries].sort(([left], [right]) => left.localeCompare(right)).map(([productId, receivedQuantity]) => ({ productId, receivedQuantity })),
        p_performed_by: auth.context.profile.displayName,
      });
      if (error) throw error;
      return withRefreshedSession(NextResponse.json({ receipts: data ?? [] }), auth.context);
    }

    if (action === "receiveUnclaimed") {
      const liveSaleProductId = text(body.liveSaleProductId);
      const receivedQuantity = nonNegativeInteger(body.receivedQuantity);
      if (!uuidPattern.test(liveSaleProductId) || receivedQuantity === undefined || receivedQuantity === null) {
        return NextResponse.json({ message: "到貨數量資料不正確。" }, { status: 400 });
      }
      const campaign = await supabase
        .from("live_sale_campaigns")
        .select("id, campaign_code")
        .eq("id", id)
        .maybeSingle();
      if (campaign.error) throw campaign.error;
      if (!campaign.data) return NextResponse.json({ message: "找不到連線檔期。" }, { status: 404 });
      const promoted = await promoteLiveSaleProduct(campaign.data, liveSaleProductId);
      const { data, error } = await supabase.rpc("set_live_sale_received_quantity", {
        p_campaign_id: id,
        p_product_id: promoted.product.id,
        p_received_quantity: receivedQuantity,
        p_performed_by: auth.context.profile.displayName,
      });
      if (error) throw error;
      const receipt = Array.isArray(data) ? data[0] : data;
      return withRefreshedSession(NextResponse.json({ receipt, product: promoted.product }), auth.context);
    }

    if (action === "updateCampaign") {
      const status = text(body.status);
      const note = text(body.note);
      const name = text(body.name);
      const startDate = text(body.startDate);
      const endDate = text(body.endDate);
      const sourceSpreadsheetUrl = text(body.sourceSpreadsheetUrl);
      if (!campaignStatuses.includes(status)) return NextResponse.json({ message: "檔期狀態不正確。" }, { status: 400 });
      if (!name || name.length > 80) return NextResponse.json({ message: "請輸入 1 至 80 字的連線檔期名稱。" }, { status: 400 });
      if (!datePattern.test(startDate) || (endDate && !datePattern.test(endDate))) return NextResponse.json({ message: "檔期日期格式不正確。" }, { status: 400 });
      if (endDate && endDate < startDate) return NextResponse.json({ message: "結束日期不可早於開始日期。" }, { status: 400 });
      if (sourceSpreadsheetUrl) {
        try {
          googleSheetCsvUrls(sourceSpreadsheetUrl);
        } catch {
          return NextResponse.json({ message: "請逐行填入有效的 Google 試算表工作表連結。" }, { status: 400 });
        }
      }
      const { data, error } = await supabase.from("live_sale_campaigns").update({ name, status, note, start_date: startDate, end_date: endDate || null, source_spreadsheet_url: sourceSpreadsheetUrl, updated_at: new Date().toISOString() }).eq("id", id).select("id, name, campaign_code, status, start_date, end_date, note, source_spreadsheet_url, created_by, created_at, updated_at").single();
      if (error) throw error;
      // 未被喊單的檔期商品只作為本檔期暫存資料。檔期封存時清除它們，
      // 已有人喊單的品項則已保留在正式商品資料庫，不會被這裡影響。
      let clearedLiveProductCount = 0;
      if (status === "已封存") {
        const { data: cleared, error: cleanupError } = await supabase
          .from("live_sale_products")
          .delete()
          .eq("campaign_id", id)
          .is("promoted_product_id", null)
          .select("id");
        if (cleanupError) throw cleanupError;
        clearedLiveProductCount = cleared?.length ?? 0;
      }
      return withRefreshedSession(NextResponse.json({ campaign: data, clearedLiveProductCount }), auth.context);
    }

    return NextResponse.json({ message: "不支援的連線檔期操作。" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ message: errorMessage(error, "無法更新連線檔期。") }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    const auth = await requireSignedIn(request);
    if (!auth.context) return auth.response!;
    const { id } = await params;
    if (!uuidPattern.test(id)) return NextResponse.json({ message: "連線檔期資料不正確。" }, { status: 400 });

    const supabase = getSupabaseAdmin();
    const { data: campaign, error: campaignError } = await supabase
      .from("live_sale_campaigns")
      .select("id, status")
      .eq("id", id)
      .maybeSingle();
    if (campaignError) throw campaignError;
    if (!campaign) return NextResponse.json({ message: "找不到連線檔期。" }, { status: 404 });
    if (campaign.status === "已封存") {
      return NextResponse.json({ message: "已封存檔期僅供查看，不能再刪除。" }, { status: 409 });
    }
    const { count, error: countError } = await supabase
      .from("live_sale_claims")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", id);
    if (countError) throw countError;
    if ((count ?? 0) > 0) return NextResponse.json({ message: "此檔期已有喊單紀錄，為保留歷史與避免影響後續訂單，不能刪除；請改用「已封存」。" }, { status: 409 });

    const { error } = await supabase.from("live_sale_campaigns").delete().eq("id", id);
    if (error) throw error;
    return withRefreshedSession(NextResponse.json({ ok: true, id }), auth.context);
  } catch (error) {
    return NextResponse.json({ message: errorMessage(error, "無法刪除連線檔期。") }, { status: 500 });
  }
}
