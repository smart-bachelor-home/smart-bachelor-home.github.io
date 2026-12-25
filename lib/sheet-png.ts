/** Draw a list/account sheet as a PNG photo card on a canvas.
 *
 *  মালিকের নির্দেশ (2026-12-25): Excel file নয় — sheet-এর মতো সাজানো
 *  ছবি (PNG) হবে, যাতে ফোনেও খোলে, share করা যায়, print-ও করা যায়।
 *  শুধু প্রয়োজনীয় column, বড় লেখা — ফোনে zoom করে পড়া যাবে।
 *  No library: drawn with the site's Bengali font (Hind Siliguri,
 *  already loaded by the page), same gradient header as the receipt. */

export type SheetTone = "normal" | "strong" | "due" | "ok" | "muted";

export interface SheetCell {
  text: string;
  /** ছোট দ্বিতীয় লাইন (যেমন নামের নিচে username, ডাইনিংয়ের নিচে মিল×রেট)। */
  sub?: string;
  tone?: SheetTone;
}

export interface SheetColumn {
  header: string;
  /** আপেক্ষিক চওড়া — সব column-এর যোগফলের ভাগে জায়গা পাবে। */
  width: number;
  align?: "left" | "center" | "right";
}

export interface SheetData {
  /** শিটের নাম, যেমন "বর্ডার তালিকা" / "মাসিক হিসাব — ডিসেম্বর ২০২৬"। */
  title: string;
  /** তারিখ/মাস/মোট সংখ্যার ছোট লাইন। */
  subtitle?: string;
  columns: SheetColumn[];
  rows: SheetCell[][];
  /** শেষের মোট সারি (গাঢ় রঙে)। */
  totalRow?: SheetCell[];
  emptyText?: string;
}

const PAD = 48;
const HEADER_H = 196;
const COL_HEAD_H = 72;
const FONT_SIZE = 36;
const SUB_SIZE = 28;
const LINE_H = 46;
const SUB_LINE_H = 38;
const ROW_PAD_Y = 22;

const TONE_COLOR: Record<SheetTone, string> = {
  normal: "#1e293b",
  strong: "#0f172a",
  due: "#dc2626",
  ok: "#047857",
  muted: "#64748b",
};

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** শব্দ ধরে লাইন ভাগ; একটা শব্দই বেশি লম্বা হলে অক্ষর ধরে ভাগ। */
function wrapText(
  ctx: CanvasRenderingContext2D, text: string, maxWidth: number,
): string[] {
  const clean = String(text ?? "").trim();
  if (!clean) return [""];
  const lines: string[] = [];
  // এক শব্দই column-এর চেয়ে লম্বা হলে অক্ষর ধরে ভাগ করে lines-এ দাও,
  // শেষ টুকরোটা ফেরত দাও যাতে পরের শব্দ তার সঙ্গে বসতে পারে।
  const pushLongWord = (word: string): string => {
    let chunk = "";
    for (const ch of word) {
      if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
        lines.push(chunk);
        chunk = ch;
      } else chunk += ch;
    }
    return chunk;
  };
  for (const para of clean.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const trial = line ? `${line} ${word}` : word;
      if (ctx.measureText(trial).width <= maxWidth) {
        line = trial;
      } else {
        if (line) lines.push(line);
        line = ctx.measureText(word).width <= maxWidth ? word : pushLongWord(word);
      }
    }
    lines.push(line);
  }
  return lines.length ? lines : [""];
}

export async function sheetPngBlob(data: SheetData): Promise<Blob> {
  try {
    await Promise.all([
      document.fonts.load('700 54px "Hind Siliguri"'),
      document.fonts.load('700 36px "Hind Siliguri"'),
      document.fonts.load('600 36px "Hind Siliguri"'),
      document.fonts.load('500 34px "Hind Siliguri"'),
      document.fonts.load('500 28px "Hind Siliguri"'),
    ]);
    await document.fonts.ready;
  } catch { /* fall back to system Bengali font */ }

  const font = (weight: number, size: number) =>
    `${weight} ${size}px "Hind Siliguri", "Noto Sans Bengali", sans-serif`;

  // ফোনে zoom করে পড়ার মতো চওড়া: column বেশি হলে ছবিও চওড়া।
  const W = Math.max(1200, Math.min(1900, data.columns.length * 205));
  const innerW = W - PAD * 2;
  const totalUnits = data.columns.reduce((s, c) => s + c.width, 0) || 1;
  const colW = data.columns.map((c) => (c.width / totalUnits) * innerW);
  const colX: number[] = [];
  colW.reduce((x, w, i) => { colX[i] = x; return x + w; }, PAD);

  // মাপার জন্য অস্থায়ী canvas context।
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) throw new Error("canvas-unavailable");

  interface LaidCell { lines: string[]; subLines: string[]; cell: SheetCell }
  const layoutRow = (row: SheetCell[]): { cells: LaidCell[]; height: number } => {
    let height = LINE_H;
    const cells = data.columns.map((col, i) => {
      const cell = row[i] || { text: "" };
      measure.font = font(cell.tone === "strong" || cell.tone === "due" || cell.tone === "ok" ? 700 : 600, FONT_SIZE);
      const lines = wrapText(measure, cell.text, colW[i] - 28);
      measure.font = font(500, SUB_SIZE);
      const subLines = cell.sub ? wrapText(measure, cell.sub, colW[i] - 28) : [];
      height = Math.max(height, lines.length * LINE_H + subLines.length * SUB_LINE_H);
      return { lines, subLines, cell };
    });
    return { cells, height: height + ROW_PAD_Y * 2 };
  };

  const laidRows = data.rows.map(layoutRow);
  const laidTotal = data.totalRow ? layoutRow(data.totalRow) : null;
  const emptyH = data.rows.length === 0 ? 130 : 0;
  const H = HEADER_H + COL_HEAD_H +
    laidRows.reduce((s, r) => s + r.height, 0) +
    (laidTotal ? laidTotal.height : 0) + emptyH + 64;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas-unavailable");

  // পেছনের সাদা কার্ড
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  // Gradient header (রশিদের মতোই)
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, "#0a2e4a");
  grad.addColorStop(0.5, "#0b4a56");
  grad.addColorStop(1, "#0e7c6b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, HEADER_H);

  // Building icon tile
  const tile = 92;
  const tileX = PAD;
  const tileY = (HEADER_H - tile) / 2;
  const tileGrad = ctx.createLinearGradient(tileX, tileY, tileX + tile, tileY + tile);
  tileGrad.addColorStop(0, "#fbbf24");
  tileGrad.addColorStop(1, "#f97316");
  ctx.fillStyle = tileGrad;
  roundRect(ctx, tileX, tileY, tile, tile, 26);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  const bx = tileX + tile / 2 - 21, by = tileY + 20, bw = 42, bh = 50;
  ctx.strokeRect(bx, by, bw, bh);
  ctx.beginPath();
  for (const wy of [by + 14, by + 28]) {
    ctx.moveTo(bx + 10, wy); ctx.lineTo(bx + 17, wy);
    ctx.moveTo(bx + 25, wy); ctx.lineTo(bx + 32, wy);
  }
  ctx.moveTo(tileX + tile / 2, by + bh);
  ctx.lineTo(tileX + tile / 2, by + bh - 12);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  ctx.font = font(700, 54);
  ctx.fillText("স্মার্ট ব্যাচেলর হোম", tileX + tile + 32, HEADER_H / 2 - 6);
  ctx.fillStyle = "rgba(204,251,241,0.95)";
  ctx.font = font(600, 38);
  const subLine = data.subtitle ? `${data.title} · ${data.subtitle}` : data.title;
  ctx.fillText(subLine, tileX + tile + 32, HEADER_H / 2 + 52);

  // Column শিরোনাম সারি
  let y = HEADER_H;
  ctx.fillStyle = "#0b3b4f";
  ctx.fillRect(0, y, W, COL_HEAD_H);
  ctx.fillStyle = "#ffffff";
  ctx.font = font(700, 34);
  data.columns.forEach((col, i) => {
    const align = col.align || "left";
    ctx.textAlign = align;
    const x = align === "right" ? colX[i] + colW[i] - 16
      : align === "center" ? colX[i] + colW[i] / 2
      : colX[i] + 16;
    ctx.fillText(col.header, x, y + COL_HEAD_H / 2 + 12);
  });
  y += COL_HEAD_H;

  const drawRow = (
    laid: { cells: LaidCell[]; height: number },
    opts: { stripe?: boolean; total?: boolean },
  ) => {
    if (opts.total) {
      ctx.fillStyle = "#e6f3f5";
      ctx.fillRect(0, y, W, laid.height);
      ctx.fillStyle = "#0e7c6b";
      ctx.fillRect(0, y, W, 4);
    } else if (opts.stripe) {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(0, y, W, laid.height);
    }
    laid.cells.forEach((laidCell, i) => {
      const col = data.columns[i];
      const align = col.align || "left";
      ctx.textAlign = align;
      const x = align === "right" ? colX[i] + colW[i] - 16
        : align === "center" ? colX[i] + colW[i] / 2
        : colX[i] + 16;
      const tone = laidCell.cell.tone || "normal";
      ctx.fillStyle = TONE_COLOR[opts.total && tone === "normal" ? "strong" : tone];
      ctx.font = font(
        opts.total || tone === "strong" || tone === "due" || tone === "ok" ? 700 : 600,
        FONT_SIZE,
      );
      let ly = y + ROW_PAD_Y + FONT_SIZE - 4;
      for (const line of laidCell.lines) {
        ctx.fillText(line, x, ly);
        ly += LINE_H;
      }
      if (laidCell.subLines.length) {
        ctx.fillStyle = "#64748b";
        ctx.font = font(500, SUB_SIZE);
        ly += 2;
        for (const line of laidCell.subLines) {
          ctx.fillText(line, x, ly);
          ly += SUB_LINE_H;
        }
      }
    });
    // সারির নিচের হালকা দাগ
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PAD, y + laid.height - 1);
    ctx.lineTo(W - PAD, y + laid.height - 1);
    ctx.stroke();
    y += laid.height;
  };

  laidRows.forEach((row, i) => drawRow(row, { stripe: i % 2 === 1 }));

  if (data.rows.length === 0) {
    ctx.textAlign = "center";
    ctx.fillStyle = "#64748b";
    ctx.font = font(600, 38);
    ctx.fillText(data.emptyText || "কোনো তথ্য নেই।", W / 2, y + 82);
    y += emptyH;
  }

  if (laidTotal) drawRow(laidTotal, { total: true });

  // নিচের ছোট লাইন
  ctx.textAlign = "center";
  ctx.fillStyle = "#94a3b8";
  ctx.font = font(500, 28);
  ctx.fillText("স্মার্ট ব্যাচেলর হোম", W / 2, y + 44);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("png-failed"))),
      "image/png",
    );
  });
}

/** শিট-ছবি PNG download করো। */
export async function downloadSheetPng(fileName: string, data: SheetData): Promise<void> {
  const blob = await sheetPngBlob(data);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** শিট-ছবিটাই share করো; file share না চললে download হয়ে যাবে।
 *  Returns "shared" | "downloaded" | "cancelled". */
export async function shareSheetPng(
  fileName: string, data: SheetData, title: string,
): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob = await sheetPngBlob(data);
  const file = new File([blob], fileName, { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ title, files: [file] });
      return "shared";
    } catch (err) {
      if ((err as Error).name === "AbortError") return "cancelled";
      throw err;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "downloaded";
}
