export interface QuotePngRow {
  slot: string;
  name: string;
  condition: string | null;
  quantity: number;
  priceText: string;
}

export interface QuotePngInput {
  locale: string;
  storeName: string;
  documentLabel: string;
  title: string;
  dateText: string;
  partsSummary: string;
  itemHeader: string;
  qtyHeader: string;
  priceHeader: string;
  totalLabel: string;
  totalText: string;
  validityText: string;
  ctaText: string;
  domain: string;
  rows: readonly QuotePngRow[];
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  let label = text;
  while (label.length > 4 && ctx.measureText(label).width > maxWidth) {
    label = `${label.slice(0, -2)}…`;
  }
  return label;
}

/** Renders a clean 2x retina PNG official price quote sheet matching the store's navy + brand blue palette. */
export async function renderQuotePng(input: QuotePngInput): Promise<Blob> {
  const rtl = input.locale === "ar";
  const width = 960;
  const pad = 40;
  const innerW = width - pad * 2;
  const headerH = 112;
  const metaH = 58;
  const tableGap = 20;
  const tableHeadH = 38;
  const rowH = 60;
  const totalSectionH = 96;
  const footerH = 74;
  const height = headerH + metaH + tableGap + tableHeadH + input.rows.length * rowH + totalSectionH + footerH;

  const canvas = document.createElement("canvas");
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable");

  ctx.scale(2, 2);
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textBaseline = "middle";

  // Page background + crisp outer border
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = "#CBD5E1";
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, width - 1, height - 1);

  // Navy letterhead header
  ctx.fillStyle = "#0A1422";
  ctx.fillRect(0, 0, width, headerH);
  ctx.fillStyle = "#0A74E0";
  ctx.fillRect(0, headerH - 4, width, 4);

  const startX = rtl ? width - pad : pad;
  const endX = rtl ? pad : width - pad;

  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = rtl ? "right" : "left";
  ctx.font = "700 24px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.storeName, startX, 40);

  if (input.domain) {
    ctx.fillStyle = "#9DB0C8";
    ctx.font = "500 13px system-ui, -apple-system, sans-serif";
    ctx.fillText(input.domain, startX, 74);
  }

  ctx.textAlign = rtl ? "left" : "right";
  ctx.fillStyle = "#86DCFF";
  ctx.font = "700 20px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.documentLabel, endX, 40);

  ctx.fillStyle = "#CBD5E1";
  ctx.font = "500 13px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.dateText, endX, 74);

  // Metadata strip
  ctx.fillStyle = "#F4F7FA";
  ctx.fillRect(1, headerH, width - 2, metaH);
  ctx.strokeStyle = "#D8DFE8";
  ctx.beginPath();
  ctx.moveTo(0, headerH + metaH);
  ctx.lineTo(width, headerH + metaH);
  ctx.stroke();

  ctx.textAlign = rtl ? "right" : "left";
  ctx.fillStyle = "#131C29";
  ctx.font = "700 17px system-ui, -apple-system, sans-serif";
  ctx.fillText(fitText(ctx, input.title, innerW - 220), startX, headerH + metaH / 2);

  ctx.textAlign = rtl ? "left" : "right";
  ctx.fillStyle = "#475569";
  ctx.font = "600 14px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.partsSummary, endX, headerH + metaH / 2);

  // Table geometry
  const tableTop = headerH + metaH + tableGap;
  const idxCenterX = rtl ? width - pad - 24 : pad + 24;
  const itemStartX = rtl ? width - pad - 58 : pad + 58;
  const qtyCenterX = rtl ? pad + 196 : width - pad - 196;
  const priceEndX = rtl ? pad + 16 : width - pad - 16;
  const maxNameWidth = innerW - 58 - 250;

  // Table header bar
  ctx.fillStyle = "#E8EEF5";
  ctx.fillRect(pad, tableTop, innerW, tableHeadH);
  ctx.strokeStyle = "#CBD5E1";
  ctx.strokeRect(pad + 0.5, tableTop + 0.5, innerW - 1, tableHeadH - 1);

  ctx.fillStyle = "#475569";
  ctx.font = "700 12px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("#", idxCenterX, tableTop + tableHeadH / 2);
  ctx.textAlign = rtl ? "right" : "left";
  ctx.fillText(input.itemHeader, itemStartX, tableTop + tableHeadH / 2);
  ctx.textAlign = "center";
  ctx.fillText(input.qtyHeader, qtyCenterX, tableTop + tableHeadH / 2);
  ctx.textAlign = rtl ? "left" : "right";
  ctx.fillText(input.priceHeader, priceEndX, tableTop + tableHeadH / 2);

  // Table rows
  let y = tableTop + tableHeadH;
  input.rows.forEach((row, index) => {
    ctx.fillStyle = index % 2 === 1 ? "#F8FAFC" : "#FFFFFF";
    ctx.fillRect(pad, y, innerW, rowH);

    ctx.strokeStyle = "#E2E8F0";
    ctx.beginPath();
    ctx.moveTo(pad, y + rowH);
    ctx.lineTo(width - pad, y + rowH);
    ctx.moveTo(pad + 0.5, y);
    ctx.lineTo(pad + 0.5, y + rowH);
    ctx.moveTo(width - pad - 0.5, y);
    ctx.lineTo(width - pad - 0.5, y + rowH);
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#64748B";
    ctx.font = "700 13px system-ui, -apple-system, sans-serif";
    ctx.fillText(String(index + 1).padStart(2, "0"), idxCenterX, y + rowH / 2);

    ctx.textAlign = rtl ? "right" : "left";
    ctx.fillStyle = "#5A6A80";
    ctx.font = "600 12px system-ui, -apple-system, sans-serif";
    const meta = [row.slot, row.condition].filter(Boolean).join(" · ");
    ctx.fillText(meta, itemStartX, y + 20);

    ctx.fillStyle = "#131C29";
    ctx.font = "600 15px system-ui, -apple-system, sans-serif";
    ctx.fillText(fitText(ctx, row.name, maxNameWidth), itemStartX, y + 41);

    ctx.textAlign = "center";
    ctx.fillStyle = "#131C29";
    ctx.font = "600 14px system-ui, -apple-system, sans-serif";
    ctx.fillText(String(row.quantity), qtyCenterX, y + rowH / 2);

    ctx.textAlign = rtl ? "left" : "right";
    ctx.fillStyle = "#131C29";
    ctx.font = "700 15px system-ui, -apple-system, sans-serif";
    ctx.fillText(row.priceText, priceEndX, y + rowH / 2);

    y += rowH;
  });

  // End-aligned Total Summary Card
  const boxW = 360;
  const boxH = 64;
  const boxX = rtl ? pad : width - pad - boxW;
  const boxY = y + 16;
  ctx.fillStyle = "#EAF4FF";
  ctx.fillRect(boxX, boxY, boxW, boxH);
  ctx.strokeStyle = "#BFDBFE";
  ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1);
  ctx.fillStyle = "#0A74E0";
  ctx.fillRect(rtl ? boxX + boxW - 4 : boxX, boxY, 4, boxH);

  ctx.textAlign = rtl ? "right" : "left";
  ctx.fillStyle = "#131C29";
  ctx.font = "700 16px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.totalLabel, rtl ? boxX + boxW - 18 : boxX + 18, boxY + boxH / 2);

  ctx.textAlign = rtl ? "left" : "right";
  ctx.fillStyle = "#075BB3";
  ctx.font = "800 22px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.totalText, rtl ? boxX + 18 : boxX + boxW - 18, boxY + boxH / 2);

  // Footer strip
  const footerTop = height - footerH;
  ctx.fillStyle = "#F8FAFC";
  ctx.fillRect(1, footerTop, width - 2, footerH - 1);
  ctx.strokeStyle = "#E2E8F0";
  ctx.beginPath();
  ctx.moveTo(0, footerTop);
  ctx.lineTo(width, footerTop);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#475569";
  ctx.font = "500 12px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.validityText, width / 2, footerTop + 22);

  ctx.fillStyle = "#64748B";
  ctx.fillText(input.ctaText, width / 2, footerTop + 42);

  if (input.domain) {
    ctx.fillStyle = "#131C29";
    ctx.font = "600 12px system-ui, -apple-system, sans-serif";
    ctx.fillText(input.domain, width / 2, footerTop + 60);
  }

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("PNG export failed"))), "image/png");
  });
}

/** Copies the PNG blob to clipboard when supported, or falls back to downloading it. */
export async function copyQuotePng(blob: Blob, filename: string): Promise<"copied" | "downloaded"> {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return "copied";
    } catch {
      // Clipboard write may be denied outside a direct gesture or insecure context: fall back to download.
    }
  }
  downloadQuotePng(blob, filename);
  return "downloaded";
}

export function downloadQuotePng(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
