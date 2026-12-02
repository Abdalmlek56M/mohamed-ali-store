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
  totalLabel: string;
  totalText: string;
  domain: string;
  rows: readonly QuotePngRow[];
}

/** Renders a clean 2x retina PNG price quote sheet matching the store's navy + brand blue palette. */
export async function renderQuotePng(input: QuotePngInput): Promise<Blob> {
  const rtl = input.locale === "ar";
  const width = 900;
  const pad = 40;
  const headerH = 104;
  const rowH = 62;
  const totalH = 72;
  const footerH = 56;
  const height = headerH + 56 + input.rows.length * rowH + totalH + footerH;

  const canvas = document.createElement("canvas");
  canvas.width = width * 2;
  canvas.height = height * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D unavailable");

  ctx.scale(2, 2);
  ctx.direction = rtl ? "rtl" : "ltr";

  // Background
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);

  // Navy header
  ctx.fillStyle = "#0A1422";
  ctx.fillRect(0, 0, width, headerH);
  ctx.fillStyle = "#0A74E0";
  ctx.fillRect(0, headerH - 4, width, 4);

  const startX = rtl ? width - pad : pad;
  const endX = rtl ? pad : width - pad;

  ctx.textBaseline = "middle";
  ctx.fillStyle = "#E8F1FB";
  ctx.textAlign = rtl ? "right" : "left";
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.storeName, startX, 40);

  ctx.fillStyle = "#9DB0C8";
  ctx.font = "500 14px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.title, startX, 70);

  ctx.textAlign = rtl ? "left" : "right";
  ctx.fillStyle = "#86DCFF";
  ctx.font = "700 18px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.documentLabel, endX, 40);
  ctx.fillStyle = "#9DB0C8";
  ctx.font = "500 13px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.dateText, endX, 70);

  // Rows
  let y = headerH + 24;
  for (const row of input.rows) {
    ctx.strokeStyle = "#D8DFE8";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, y + rowH);
    ctx.lineTo(width - pad, y + rowH);
    ctx.stroke();

    ctx.textAlign = rtl ? "right" : "left";
    ctx.fillStyle = "#5A6A80";
    ctx.font = "600 12px system-ui, -apple-system, sans-serif";
    const meta = [row.slot, row.condition, row.quantity > 1 ? `×${row.quantity}` : null].filter(Boolean).join(" · ");
    ctx.fillText(meta, startX, y + 20);

    ctx.fillStyle = "#131C29";
    ctx.font = "600 15px system-ui, -apple-system, sans-serif";
    const maxNameWidth = width - pad * 2 - 170;
    let label = row.name;
    while (label.length > 4 && ctx.measureText(label).width > maxNameWidth) label = `${label.slice(0, -2)}…`;
    ctx.fillText(label, startX, y + 43);

    ctx.textAlign = rtl ? "left" : "right";
    ctx.fillStyle = "#131C29";
    ctx.font = "700 16px system-ui, -apple-system, sans-serif";
    ctx.fillText(row.priceText, endX, y + 32);

    y += rowH;
  }

  // Total box
  y += 16;
  ctx.fillStyle = "#EAF4FF";
  ctx.fillRect(pad, y, width - pad * 2, 56);
  ctx.fillStyle = "#0A74E0";
  ctx.fillRect(rtl ? width - pad - 4 : pad, y, 4, 56);

  ctx.textAlign = rtl ? "right" : "left";
  ctx.fillStyle = "#131C29";
  ctx.font = "700 18px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.totalLabel, rtl ? startX - 16 : startX + 16, y + 28);

  ctx.textAlign = rtl ? "left" : "right";
  ctx.fillStyle = "#075BB3";
  ctx.font = "800 22px system-ui, -apple-system, sans-serif";
  ctx.fillText(input.totalText, rtl ? endX + 16 : endX - 16, y + 28);

  // Footer
  if (input.domain) {
    ctx.textAlign = "center";
    ctx.fillStyle = "#5A6A80";
    ctx.font = "500 13px system-ui, -apple-system, sans-serif";
    ctx.fillText(input.domain, width / 2, height - 24);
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
