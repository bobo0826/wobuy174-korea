type ImageItem = {
  name: string;
  specification: string;
  quantity: number;
  unitPrice: number;
};

export type ConfirmationSlipImage = {
  number: string;
  date: string;
  customer: string;
  items: ImageItem[];
  subtotal: number;
  shipping: { method: string; fee: number; total: number } | null;
  shippingRule: string;
};

type TextStyle = {
  size: number;
  weight?: number;
  color?: string;
  align?: "left" | "right" | "center";
};

type TextRun = {
  text: string;
  x: number;
  y: number;
  font: string;
  color: string;
  align: "left" | "right" | "center";
};

const width = 640;
const side = 28;
const right = width - side;
const bodyWidth = right - side;
const ink = "#292824";
const muted = "#58544D";
const green = "#3C5D48";
const line = "#E6E1DB";
const fontFamily = '-apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
const currency = (value: number) => `NT$ ${value.toLocaleString("zh-TW")}`;

const graphemes = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter("zh-TW", { granularity: "grapheme" })
  : null;

export function wrapConfirmationImageText(value: string, maxWidth: number, measure: (text: string) => number): string[] {
  return value.split(/\r?\n/).flatMap((paragraph) => {
    const lines: string[] = [];
    let buffer = "";
    const append = (word: string) => {
      if (!buffer || measure(buffer + word) <= maxWidth) {
        buffer += buffer ? word : word.trimStart();
      } else {
        lines.push(buffer.trimEnd());
        buffer = word.trimStart();
      }
    };
    for (const word of paragraph.match(/\S+|\s+/gu) ?? []) {
      if (measure(word) <= maxWidth) {
        append(word);
      } else {
        const chunks = graphemes ? Array.from(graphemes.segment(word), ({ segment }) => segment) : Array.from(word);
        for (const chunk of chunks) append(chunk);
      }
    }
    lines.push(buffer.trimEnd());
    return lines;
  });
}

export function layoutConfirmationSlipImage(data: ConfirmationSlipImage, measure: (text: string, font: string) => number) {
  const text: TextRun[] = [];
  const boxes: { x: number; y: number; w: number; h: number; color: string }[] = [];
  const box = (x: number, y: number, w: number, h: number, color: string) => boxes.push({ x, y, w, h, color });
  const label = (value: string, x: number, y: number, maxWidth: number, style: TextStyle) => {
    const font = `${style.weight ?? 400} ${style.size}px ${fontFamily}`;
    const lineHeight = Math.ceil(style.size * 1.38);
    const lines = wrapConfirmationImageText(value, maxWidth, (part) => measure(part, font));
    for (const [index, part] of lines.entries()) {
      text.push({ text: part, x, y: y + index * lineHeight, font, color: style.color ?? ink, align: style.align ?? "left" });
    }
    return lines.length * lineHeight;
  };

  box(0, 0, width, 6, green);
  label("wobuy174＿", side, 27, bodyWidth, { size: 15, weight: 700, color: green });
  label("訂單明細確認", side, 51, bodyWidth, { size: 30, weight: 700 });
  label("請確認商品品項、規格與數量。", side, 99, bodyWidth, { size: 16, color: muted });

  const metaY = 133;
  const metaCol = (bodyWidth - 32) / 3;
  const metaHeight = Math.max(...[
    ["喊單編號", data.number || "—"],
    ["喊單日期", data.date || "—"],
    ["訂購者", data.customer || "—"],
  ].map(([heading, value], index) => {
    const x = side + 16 + index * metaCol;
    label(heading, x, metaY + 12, metaCol - 14, { size: 14, color: muted });
    return label(value, x, metaY + 34, metaCol - 14, { size: 17, weight: 700 });
  })) + 46;
  box(side, metaY, bodyWidth, metaHeight, "#F5F3EE");

  let y = metaY + metaHeight + 20;
  box(0, y, width, 36, "#F5F3EE");
  const columns = [
    { x: side, w: 300, heading: "品項", align: "left" },
    { x: side + 324, w: 42, heading: "數量", align: "center" },
    { x: right - 118, w: 94, heading: "單價", align: "right" },
    { x: right, w: 106, heading: "小計", align: "right" },
  ] as const;
  for (const column of columns) label(column.heading, column.x, y + 9, column.w, { size: 14, weight: 700, color: muted, align: column.align });
  y += 36;

  for (const [index, item] of data.items.entries()) {
    const top = y + 13;
    const main = label(item.name, columns[0].x, top, columns[0].w, { size: 18, weight: 700 });
    const spec = item.specification
      ? label(`規格：${item.specification}`, columns[0].x, top + main + 3, columns[0].w, { size: 14, color: muted }) + 3
      : 0;
    const valueHeight = Math.max(...[String(item.quantity), currency(item.unitPrice), currency(item.quantity * item.unitPrice)].map((value, i) => {
      const column = columns[i + 1];
      return label(value, column.x, top + 2, column.w, { size: 16, weight: i === 2 ? 700 : 500, align: column.align });
    })) + 2;
    const rowHeight = Math.max(52, Math.max(main + spec, valueHeight) + 26);
    if (index % 2 !== 0) box(0, y, width, rowHeight, "#FCFBF9");
    y += rowHeight;
    box(0, y - 1, width, 1, line);
  }

  const footerTop = y;
  y += 16;
  const info = (heading: string, value: string, strong = false) => {
    const leftHeight = label(heading, side, y, 235, { size: 16, weight: strong ? 700 : 400 });
    const rightHeight = label(value, right, y, 335, { size: strong ? 23 : 16, weight: 700, align: "right", color: strong ? green : ink });
    y += Math.max(leftHeight, rightHeight) + 6;
  };
  info("商品小計", currency(data.subtotal));
  info("預計配送", data.shipping?.method ?? "待確認");
  info("運費", data.shipping ? (data.shipping.fee ? currency(data.shipping.fee) : "免運") : "待確認配送方式");
  if (data.shipping) {
    box(side, y + 1, bodyWidth, 1, "#D7E1D4");
    y += 11;
    info("含運合計", currency(data.shipping.total), true);
  }
  y += 3;
  y += label(data.shippingRule, side, y, bodyWidth, { size: 13, color: muted });
  const height = y + 18;
  boxes.unshift({ x: 0, y: footerTop, w: width, h: height - footerTop, color: "#F1F5F0" });
  return { width, height, text, boxes };
}

export async function createConfirmationSlipPng(data: ConfirmationSlipImage): Promise<Blob> {
  await document.fonts?.ready;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("這個瀏覽器無法產生訂單圖片。");

  const layout = layoutConfirmationSlipImage(data, (value, font) => {
    context.font = font;
    return context.measureText(value).width;
  });
  // Keep long slips within a conservative canvas size while preserving every row.
  const scale = Math.min(2, 11_000 / layout.height, Math.sqrt(12_000_000 / (layout.width * layout.height)));
  if (scale < 0.65) throw new Error("這張訂單明細太長，無法存成單張圖片。");
  canvas.width = Math.ceil(layout.width * scale);
  canvas.height = Math.ceil(layout.height * scale);
  context.scale(scale, scale);
  context.fillStyle = "white";
  context.fillRect(0, 0, layout.width + 1, layout.height + 1);
  for (const { color, x, y, w, h } of layout.boxes) {
    context.fillStyle = color;
    context.fillRect(x, y, w, h);
  }
  context.textBaseline = "top";
  for (const run of layout.text) {
    context.font = run.font;
    context.textAlign = run.align;
    context.fillStyle = run.color;
    context.fillText(run.text, run.x, run.y);
  }
  try {
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error("無法儲存圖片，請再試一次。")),
      "image/png",
    ));
  } finally {
    canvas.width = canvas.height = 0;
  }
}
