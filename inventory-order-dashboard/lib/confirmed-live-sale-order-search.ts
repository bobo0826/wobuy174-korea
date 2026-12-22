type ConfirmedOrderSearchRow = {
  claim_number: string;
  customer_name: string;
  line_name: string;
  campaign: { name: string; campaign_code: string } | null;
  order: {
    order_number: string;
    total: number;
    order_items: Array<{ product_name: string }>;
  };
};

export function confirmedOrderSearch(query: string): (row: ConfirmedOrderSearchRow) => boolean {
  const term = query.normalize("NFKC").trim().toLocaleLowerCase("zh-Hant");
  if (!term) return () => true;

  const match = term.match(/^(?:(nt\$|twd|\$)\s*)?(\d{1,3}(?:,\d{3})+|\d+)(?:\s*(元))?$/);
  const amount = match ? Number(match[2].replaceAll(",", "")) : null;
  const explicitAmount = Boolean(match && (match[1] || match[3] || match[2].includes(",")));

  return (row) => {
    if (amount !== null && row.order.total === amount) return true;
    if (explicitAmount) return false;

    return [
      row.claim_number,
      row.customer_name,
      row.line_name,
      row.campaign?.name,
      row.campaign?.campaign_code,
      row.order.order_number,
      ...row.order.order_items.map((item) => item.product_name),
    ].filter(Boolean).join(" ").normalize("NFKC").toLocaleLowerCase("zh-Hant").includes(term);
  };
}
