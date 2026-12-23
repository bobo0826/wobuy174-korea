import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, requireSignedIn, withRefreshedSession } from "@/lib/auth";
import { validProductCategoryName, validateProductCategoryEdits } from "@/lib/product-category-settings";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

function validateCountry(country: string) {
  if (!country) return "請先選擇國家。";
  if (country.length > 30) return "國家資料不正確。";
  return "";
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireSignedIn(request);
    if (!auth.context) return auth.response!;

    const { searchParams } = new URL(request.url);
    const country = text(searchParams.get("country"));
    const countryError = validateCountry(country);
    if (countryError) return NextResponse.json({ message: countryError }, { status: 400 });

    const supabase = getSupabaseAdmin();
    if (searchParams.get("details") === "1") {
      const { data, error } = await supabase.rpc("get_product_category_details", { p_country: country });
      if (error?.code === "PGRST202") return NextResponse.json({ message: "分類管理尚未啟用。" }, { status: 503 });
      if (error) throw new Error(error.message);
      return withRefreshedSession(NextResponse.json({ categories: data ?? [], managed: true }), auth.context);
    }
    const { data: options, error: readError } = await supabase.rpc("get_product_category_names", { p_country: country });
    if (!readError) return withRefreshedSession(NextResponse.json({ categories: options ?? [], managed: true }), auth.context);
    if (readError.code !== "PGRST202") throw new Error(readError.message);

    // Older deployments can still read custom options before the migration is applied.
    const { data, error } = await supabase
      .from("product_categories")
      .select("id, country, name, created_at")
      .eq("country", country)
      .order("created_at", { ascending: true });
    if (error) throw error;

    return withRefreshedSession(NextResponse.json({ categories: data ?? [], managed: false }), auth.context);
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "無法讀取自訂商品分類。" },
      { status: 503 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireSignedIn(request);
    if (!auth.context) return auth.response!;

    const body = await request.json();
    const country = text(body.country);
    const name = text(body.name);
    const countryError = validateCountry(country);
    if (countryError) return NextResponse.json({ message: countryError }, { status: 400 });
    if (!validProductCategoryName(name)) return NextResponse.json({ message: "商品分類名稱請填寫 1 到 60 個字，不能使用保留的名稱。" }, { status: 400 });

    const supabase = getSupabaseAdmin();
    const { data: existing, error: existingError } = await supabase
      .from("product_categories")
      .select("id, country, name, created_at")
      .eq("country", country)
      .eq("name", name)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing) return withRefreshedSession(NextResponse.json({ category: existing }), auth.context);

    const { data, error } = await supabase
      .from("product_categories")
      .insert({ country, name, created_by: auth.context.profile.displayName })
      .select("id, country, name, created_at")
      .single();
    if (error) throw error;

    return withRefreshedSession(NextResponse.json({ category: data }, { status: 201 }), auth.context);
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "無法新增商品分類。" },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await requireAdmin(request);
    if (!auth.context) return auth.response!;

    const body = await request.json();
    const country = text(body?.country);
    const countryError = validateCountry(country);
    if (countryError) return NextResponse.json({ message: countryError }, { status: 400 });
    const validation = validateProductCategoryEdits(body?.expected, body?.changes, body?.removed ?? []);
    if (!validation) return NextResponse.json({ message: "分類名稱請填寫 1 到 60 個字，不可重複，也不能省略未刪除的分類。" }, { status: 400 });

    const { data, error } = await getSupabaseAdmin().rpc("save_product_category_settings", {
      p_country: country,
      p_expected: validation.expected,
      p_changes: validation.changes,
      p_removed: validation.removed,
      p_performed_by: auth.context.profile.displayName,
    });
    if (error) {
      const status = error.code === "22023" ? 400 : ["40001", "23505", "23503"].includes(error.code) ? 409 : 500;
      const message = error.code === "PGRST202" ? "分類設定尚未啟用。" :
        status === 500 ? "無法儲存分類設定，請稍後再試。" : error.message;
      return NextResponse.json({ message }, { status });
    }
    return withRefreshedSession(NextResponse.json({ categories: data ?? [], managed: true }), auth.context);
  } catch {
    return NextResponse.json({ message: "無法儲存分類設定。" }, { status: 500 });
  }
}
