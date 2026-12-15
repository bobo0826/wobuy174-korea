type Related<T> = T | T[] | null;

type SettlementClaim = {
  claim_number?: string;
  live_sale_campaigns: Related<{ status: string }>;
};

export type SettlementOrderOption = {
  id: string;
  order_number: string;
  order_date: string;
  order_source: "general" | "live_sale";
  customer_name: string;
  claim_number: string | null;
};

const firstRelated = <T>(value: Related<T>): T | null => Array.isArray(value) ? value[0] ?? null : value;

export function isArchivedSettlementOrder(claim: Related<SettlementClaim>): boolean {
  if (!claim) return false;
  return (Array.isArray(claim) ? claim : [claim]).some(
    (item) => firstRelated(item.live_sale_campaigns)?.status === "已封存",
  );
}

export function settlementOrderOption(row: {
  id: string;
  order_number: string;
  order_date: string;
  order_source: string;
  status: string;
  reconciliation_status: string;
  customer_id: string | null;
  customers: Related<{ name: string }>;
  live_sale_claims: Related<SettlementClaim>;
}): SettlementOrderOption | null {
  if (!row.customer_id || row.status === "已取消" || row.reconciliation_status !== "未付款" || isArchivedSettlementOrder(row.live_sale_claims)) return null;
  return {
    id: row.id,
    order_number: row.order_number,
    order_date: row.order_date,
    order_source: row.order_source === "live_sale" ? "live_sale" : "general",
    customer_name: firstRelated(row.customers)?.name ?? "",
    claim_number: firstRelated(row.live_sale_claims)?.claim_number ?? null,
  };
}
