const convenienceStoreFee = 38;
const freeShippingThreshold = 2500;

export const liveSaleShippingRule = `門市自取免運；賣貨便運費 NT$ ${convenienceStoreFee}，商品小計滿 NT$ ${freeShippingThreshold.toLocaleString("zh-TW")} 免運。`;

export function getLiveSaleShipping(preferredDelivery: string, subtotal: number) {
  const method = preferredDelivery === "賣貨便" ? "賣貨便" : "門市自取";
  const fee = method === "賣貨便" && subtotal < freeShippingThreshold ? convenienceStoreFee : 0;
  return { method, fee, total: subtotal + fee };
}
