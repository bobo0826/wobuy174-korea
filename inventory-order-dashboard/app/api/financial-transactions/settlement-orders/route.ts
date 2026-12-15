import { NextRequest, NextResponse } from "next/server";
import { requireSignedIn, withRefreshedSession } from "@/lib/auth";
import { settlementOrderOption, type SettlementOrderOption } from "@/lib/finance-settlement-orders";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await requireSignedIn(request);
    if (!auth.context) return auth.response!;
    const supabase = getSupabaseAdmin();
    const orders: SettlementOrderOption[] = [];
    const pageSize = 200;

    // The ordinary orders list is intentionally general-only and paginated.
    // Checkout needs eligible orders from both sources, without item details.
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from("orders")
        .select("id, order_number, order_date, total, order_source, status, reconciliation_status, customer_id, customers(name, line_name), live_sale_claims(claim_number, live_sale_campaigns(status))")
        .in("order_source", ["general", "live_sale"])
        .eq("reconciliation_status", "未付款")
        .neq("status", "已取消")
        .not("customer_id", "is", null)
        .order("order_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      for (const row of data ?? []) {
        const option = settlementOrderOption(row);
        if (option) orders.push(option);
      }
      if (!data || data.length < pageSize) break;
    }
    return withRefreshedSession(NextResponse.json({ orders }), auth.context);
  } catch {
    return NextResponse.json({ message: "無法讀取可結帳訂單，請重新整理後再試。" }, { status: 503 });
  }
}
