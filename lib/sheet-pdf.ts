/** Draw a list/account sheet as a multi-page A4 PDF.
 *
 *  মালিকের নির্দেশ (2026-12-25): PNG নয়, PDF file হবে — অনেক পেজের
 *  information থাকতে পারে। তাই প্রতি পেজে header ও column-শিরোনাম
 *  আবার আসে, নিচে পেজ নম্বর থাকে ("পেজ ১/৩")।
 *
 *  বাংলা ঠিক রাখতে canvas-এ শিট এঁকে (site-এর Hind Siliguri font)
 *  পেজ অনুযায়ী ছবি বসিয়ে PDF বানানো হয় — font embed-এর ঝামেলা
 *  নেই, কোনো library-ও লাগে না। A4 আকার: column বেশি হলে
 *  landscape, কম হলে portrait — print-এ সুন্দর, ফোনেও খোলে। */

export type SheetTone = "normal" | "strong" | "due" | "ok" | "muted";

export interface SheetCell {
  text: string;
  /** ছোট দ্বিতীয় লাইন (যেমন নামের নিচে username, ডাইনিংয়ের নিচে মিল×রেট)। */
  sub?: string;
  tone?: SheetTone;
  /** sub লাইনের আলাদা রঙ (যেমন মোট সারিতে লাল বকেয়ার নিচে সবুজ অগ্রিম)। */
  subTone?: SheetTone;
  /** সারির প্রথম cell-এ থাকলে পুরো সারিটা section শিরোনাম
   *  (যেমন "বিদায়ী বর্ডার") — text বাঁয়ে, sub ডানে ছোট করে। */
  section?: boolean;
  /** সারির প্রথম cell-এ থাকলে সারিটা মোট সারির সাজে আঁকা হবে
   *  (মাঝখানে মোট সারি বসাতে, যেমন সক্রিয়দের মোটের পর
   *  বিদায়ী বর্ডার section)। */
  total?: boolean;
}

export interface SheetColumn {
  header: string;
  /** শিরোনামের নিচে ছোট দ্বিতীয় লাইন (যেমন "সর্বশেষ হিসাব"-এর নিচে
   *  "বকেয়া / অগ্রিম")। থাকলে শিরোনাম সারি একটু লম্বা হবে। */
  subHeader?: string;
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
  /** শেষের মোট সারি (গাঢ় রঙে, শেষ পেজে)। */
  totalRow?: SheetCell[];
  emptyText?: string;
  /** অনেক column-এর শিটে (যেমন মিল লিস্টে তারিখ ১–৩১) পাশের
   *  ফাঁকা জায়গা কমিয়ে সব column এক পেজের চওড়ায় ধরা হয়। */
  compact?: boolean;
}

/* A4 মাপ (point) আর canvas-এর ঘনত্ব (~200dpi, print-এ পরিষ্কার)। */
const A4_SHORT = 595.28;
const A4_LONG = 841.89;
const PX_PER_PT = 2.8;

const PAD = 30;
const HEADER_H = 60;
const COL_HEAD_H = 27;
const COL_HEAD_SUB_H = 38;
const FOOTER_H = 24;
const FONT_SIZE = 13;
const SUB_SIZE = 10.5;
const LINE_H = 16.5;
const SUB_LINE_H = 13.5;
const ROW_PAD_Y = 6;
const CELL_PAD_X = 8;

const TONE_COLOR: Record<SheetTone, string> = {
  normal: "#1e293b",
  strong: "#0f172a",
  due: "#dc2626",
  ok: "#047857",
  muted: "#64748b",
};

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const bnNum = (n: number) => String(n).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);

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

/** সারির উচ্চতা ধরে পেজ ভাগ: প্রতি পেজে কোন সারিগুলো যাবে তার index।
 *  মোট সারি (থাকলে) শেষ item হিসেবে ধরা হয়; সেটা একা নতুন পেজে
 *  পড়লে আগের সারিটাও সঙ্গে টেনে আনা হয়, যাতে মোট সারি একা না থাকে। */
export function paginateRows(
  rowHeights: number[], capacity: number, hasTotal: boolean,
  sectionRows: boolean[] = [],
): number[][] {
  const pages: number[][] = [];
  let page: number[] = [];
  let used = 0;
  rowHeights.forEach((h, i) => {
    if (page.length && used + h > capacity) {
      pages.push(page);
      page = [];
      used = 0;
    }
    page.push(i);
    used += h;
  });
  // Section শিরোনাম পেজের শেষ সারি হয়ে একা পড়ে থাকলে
  // পরের পেজের শুরুতে সরিয়ে নেওয়া হয়।
  for (let p = 0; p < pages.length - 1; p++) {
    const pageRows = pages[p];
    if (pageRows.length > 1 && sectionRows[pageRows[pageRows.length - 1]]) {
      pages[p + 1].unshift(pageRows.pop() as number);
    }
  }
  if (page.length || pages.length === 0) pages.push(page);
  if (hasTotal && pages.length > 1) {
    const last = pages[pages.length - 1];
    const prev = pages[pages.length - 2];
    if (last.length === 1 && prev.length > 1) {
      last.unshift(prev.pop() as number);
    }
  }
  return pages;
}

export interface PdfPageImage {
  jpeg: Uint8Array;
  widthPx: number;
  heightPx: number;
  pageWPt: number;
  pageHPt: number;
}

/** JPEG ছবি বসিয়ে PDF file বানানো (কোনো library ছাড়া, byte-accurate xref)। */
export function buildPdf(pages: PdfPageImage[], title: string): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let length = 0;
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === "string" ? enc.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };

  // PDF metadata-তে বাংলা শিরোনাম: UTF-16BE hex।
  const titleHex = "FEFF" + [...title]
    .map((ch) => ch.codePointAt(0)!.toString(16).padStart(4, "0"))
    .join("");

  const pageCount = pages.length;
  // Object নম্বর: 1 Catalog, 2 Pages, তারপর প্রতি পেজে Page/Content/Image।
  const pageObj = (i: number) => 3 + i * 3;
  const contentObj = (i: number) => 4 + i * 3;
  const imageObj = (i: number) => 5 + i * 3;
  const infoObj = 3 + pageCount * 3;
  const objectCount = infoObj;

  const offsets = new Array<number>(objectCount + 1).fill(0);
  const beginObj = (n: number) => {
    offsets[n] = length;
    push(`${n} 0 obj\n`);
  };

  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  beginObj(1);
  push("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  beginObj(2);
  push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(" ")}] /Count ${pageCount} >>\nendobj\n`);

  pages.forEach((p, i) => {
    const w = p.pageWPt.toFixed(2);
    const h = p.pageHPt.toFixed(2);
    beginObj(pageObj(i));
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] ` +
      `/Resources << /XObject << /Im0 ${imageObj(i)} 0 R >> >> ` +
      `/Contents ${contentObj(i)} 0 R >>\nendobj\n`,
    );
    const content = `q\n${w} 0 0 ${h} 0 0 cm\n/Im0 Do\nQ\n`;
    beginObj(contentObj(i));
    push(`<< /Length ${enc.encode(content).length} >>\nstream\n${content}endstream\nendobj\n`);
    beginObj(imageObj(i));
    push(
      `<< /Type /XObject /Subtype /Image /Width ${p.widthPx} /Height ${p.heightPx} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode ` +
      `/Length ${p.jpeg.length} >>\nstream\n`,
    );
    push(p.jpeg);
    push("\nendstream\nendobj\n");
  });

  beginObj(infoObj);
  push(`<< /Title <${titleHex}> /Producer (Smart Bachelor Home) >>\nendobj\n`);

  const xrefAt = length;
  push(`xref\n0 ${objectCount + 1}\n0000000000 65535 f \n`);
  for (let n = 1; n <= objectCount; n++) {
    push(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  }
  push(
    `trailer\n<< /Size ${objectCount + 1} /Root 1 0 R /Info ${infoObj} 0 R >>\n` +
    `startxref\n${xrefAt}\n%%EOF\n`,
  );

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

interface LaidCell { lines: string[]; subLines: string[]; cell: SheetCell }
interface LaidRow { cells: LaidCell[]; height: number; total?: boolean; section?: boolean }

export async function sheetPdfBlob(data: SheetData): Promise<Blob> {
  try {
    await Promise.all([
      document.fonts.load('700 20px "Hind Siliguri"'),
      document.fonts.load('700 13px "Hind Siliguri"'),
      document.fonts.load('600 13px "Hind Siliguri"'),
      document.fonts.load('500 12px "Hind Siliguri"'),
      document.fonts.load('500 10.5px "Hind Siliguri"'),
    ]);
    await document.fonts.ready;
  } catch { /* fall back to system Bengali font */ }

  const font = (weight: number, size: number) =>
    `${weight} ${size}px "Hind Siliguri", "Noto Sans Bengali", sans-serif`;

  // Column বেশি হলে A4 landscape, কম হলে portrait।
  const landscape = data.columns.length >= 6;
  // মিল লিস্টের মতো অনেক column-এর শিটে পাশের ফাঁক কমানো হয়।
  const pad = data.compact ? 16 : PAD;
  const cellPadX = data.compact ? 2 : CELL_PAD_X;
  const pageW = landscape ? A4_LONG : A4_SHORT;
  const pageH = landscape ? A4_SHORT : A4_LONG;
  const innerW = pageW - pad * 2;
  const totalUnits = data.columns.reduce((s, c) => s + c.width, 0) || 1;
  const colW = data.columns.map((c) => (c.width / totalUnits) * innerW);
  const colX: number[] = [];
  colW.reduce((x, w, i) => { colX[i] = x; return x + w; }, pad);

  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) throw new Error("canvas-unavailable");

  const layoutRow = (row: SheetCell[], total = false): LaidRow => {
    if (row[0]?.section) {
      return {
        cells: [{ lines: [row[0].text], subLines: row[0].sub ? [row[0].sub] : [], cell: row[0] }],
        height: 30, section: true,
      };
    }
    total = total || !!row[0]?.total;
    let height = LINE_H;
    const cells = data.columns.map((col, i) => {
      const cell = row[i] || { text: "" };
      measure.font = font(
        total || cell.tone === "strong" || cell.tone === "due" || cell.tone === "ok" ? 700 : 600,
        FONT_SIZE,
      );
      const lines = wrapText(measure, cell.text, colW[i] - cellPadX * 2);
      measure.font = font(500, SUB_SIZE);
      const subLines = cell.sub ? wrapText(measure, cell.sub, colW[i] - cellPadX * 2) : [];
      height = Math.max(height, lines.length * LINE_H + subLines.length * SUB_LINE_H);
      return { lines, subLines, cell };
    });
    return { cells, height: height + ROW_PAD_Y * 2, total };
  };

  const laidRows = data.rows.map((r) => layoutRow(r));
  const laidTotal = data.totalRow ? layoutRow(data.totalRow, true) : null;
  const allRows = laidTotal ? [...laidRows, laidTotal] : laidRows;
  const colHeadH = data.columns.some((c) => c.subHeader) ? COL_HEAD_SUB_H : COL_HEAD_H;
  const capacity = pageH - HEADER_H - colHeadH - FOOTER_H;
  const pages = data.rows.length === 0 && !laidTotal
    ? [[]]
    : paginateRows(allRows.map((r) => r.height), capacity, !!laidTotal,
        allRows.map((r) => !!r.section));
  const pageCount = pages.length;

  const drawPage = (rowIndexes: number[], pageIndex: number): HTMLCanvasElement => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(pageW * PX_PER_PT);
    canvas.height = Math.round(pageH * PX_PER_PT);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas-unavailable");
    ctx.scale(PX_PER_PT, PX_PER_PT);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, pageW, pageH);

    // Gradient header (রশিদের মতোই) — প্রতি পেজে আবার।
    const grad = ctx.createLinearGradient(0, 0, pageW, 0);
    grad.addColorStop(0, "#0a2e4a");
    grad.addColorStop(0.5, "#0b4a56");
    grad.addColorStop(1, "#0e7c6b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, pageW, HEADER_H);

    const tile = 34;
    const tileX = pad;
    const tileY = (HEADER_H - tile) / 2;
    const tileGrad = ctx.createLinearGradient(tileX, tileY, tileX + tile, tileY + tile);
    tileGrad.addColorStop(0, "#fbbf24");
    tileGrad.addColorStop(1, "#f97316");
    ctx.fillStyle = tileGrad;
    roundRect(ctx, tileX, tileY, tile, tile, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    const bx = tileX + tile / 2 - 8, by = tileY + 7, bw = 16, bh = 19;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.beginPath();
    for (const wy of [by + 5.5, by + 11]) {
      ctx.moveTo(bx + 4, wy); ctx.lineTo(bx + 6.5, wy);
      ctx.moveTo(bx + 9.5, wy); ctx.lineTo(bx + 12, wy);
    }
    ctx.moveTo(tileX + tile / 2, by + bh);
    ctx.lineTo(tileX + tile / 2, by + bh - 4.5);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = font(700, 20);
    ctx.fillText("স্মার্ট ব্যাচেলর হোম", tileX + tile + 12, HEADER_H / 2 - 2);
    ctx.fillStyle = "rgba(204,251,241,0.95)";
    ctx.font = font(600, 13.5);
    const subLine = data.subtitle ? `${data.title} · ${data.subtitle}` : data.title;
    ctx.fillText(subLine, tileX + tile + 12, HEADER_H / 2 + 19);

    // Column শিরোনাম সারি — প্রতি পেজে আবার। টাকার column-এর
    // শিরোনামও ডানদিকে, যাতে অঙ্কের সঙ্গে এক লাইনে থাকে।
    let y = HEADER_H;
    ctx.fillStyle = "#0b3b4f";
    ctx.fillRect(0, y, pageW, colHeadH);
    data.columns.forEach((col, i) => {
      const align = col.align || "left";
      ctx.textAlign = align;
      const x = align === "right" ? colX[i] + colW[i] - cellPadX
        : align === "center" ? colX[i] + colW[i] / 2
        : colX[i] + cellPadX;
      ctx.fillStyle = "#ffffff";
      ctx.font = font(700, 12.5);
      if (col.subHeader) {
        ctx.fillText(col.header, x, y + 16);
        ctx.fillStyle = "rgba(204,251,241,0.85)";
        ctx.font = font(600, 10);
        ctx.fillText(col.subHeader, x, y + 30);
      } else {
        // subHeader-ওয়ালা শিটে বাকি শিরোনাম নিচের লাইনে বসে,
        // যাতে সব শিরোনামের গোড়া এক সারিতে থাকে।
        ctx.fillText(col.header, x,
          y + (colHeadH === COL_HEAD_SUB_H ? 30 : COL_HEAD_H / 2 + 4.5));
      }
      if (i > 0) {
        ctx.strokeStyle = "rgba(255,255,255,0.14)";
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(colX[i], y + 4);
        ctx.lineTo(colX[i], y + colHeadH - 4);
        ctx.stroke();
      }
    });
    y += colHeadH;

    const drawRow = (laid: LaidRow, stripe: boolean) => {
      if (laid.section) {
        // Section শিরোনাম: পুরো চওড়া গাঢ় ব্যান্ড, বাঁয়ে নাম,
        // ডানে ছোট করে সংখ্যা/বিবরণ।
        ctx.fillStyle = "#334155";
        ctx.fillRect(0, y, pageW, laid.height);
        ctx.textAlign = "left";
        ctx.fillStyle = "#ffffff";
        ctx.font = font(700, 14);
        ctx.fillText(laid.cells[0].lines[0] || "", pad, y + laid.height / 2 + 5);
        if (laid.cells[0].subLines[0]) {
          ctx.textAlign = "right";
          ctx.fillStyle = "rgba(226,232,240,0.9)";
          ctx.font = font(600, 11.5);
          ctx.fillText(laid.cells[0].subLines[0], pageW - pad, y + laid.height / 2 + 4);
        }
        y += laid.height;
        return;
      }
      if (laid.total) {
        ctx.fillStyle = "#e6f3f5";
        ctx.fillRect(0, y, pageW, laid.height);
        ctx.fillStyle = "#0e7c6b";
        ctx.fillRect(0, y, pageW, 1.8);
      } else if (stripe) {
        ctx.fillStyle = "#f8fafc";
        ctx.fillRect(0, y, pageW, laid.height);
      }
      laid.cells.forEach((laidCell, i) => {
        const col = data.columns[i];
        const align = col.align || "left";
        ctx.textAlign = align;
        const x = align === "right" ? colX[i] + colW[i] - cellPadX
          : align === "center" ? colX[i] + colW[i] / 2
          : colX[i] + cellPadX;
        const tone = laidCell.cell.tone || "normal";
        ctx.fillStyle = TONE_COLOR[laid.total && tone === "normal" ? "strong" : tone];
        ctx.font = font(
          laid.total || tone === "strong" || tone === "due" || tone === "ok" ? 700 : 600,
          FONT_SIZE,
        );
        let ly = y + ROW_PAD_Y + FONT_SIZE - 2;
        for (const line of laidCell.lines) {
          ctx.fillText(line, x, ly);
          ly += LINE_H;
        }
        if (laidCell.subLines.length) {
          ctx.fillStyle = laidCell.cell.subTone
            ? TONE_COLOR[laidCell.cell.subTone] : "#64748b";
          ctx.font = font(500, SUB_SIZE);
          ly += 1;
          for (const line of laidCell.subLines) {
            ctx.fillText(line, x, ly);
            ly += SUB_LINE_H;
          }
        }
      });
      // সারির নিচের দাগ + column ভাগের হালকা দাগ — চোখে
      // সারি ধরে এগোনো সহজ হয়, বিশেষ করে বকেয়ার column-এ।
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(pad, y + laid.height - 0.4);
      ctx.lineTo(pageW - pad, y + laid.height - 0.4);
      for (let i = 1; i < colX.length; i++) {
        ctx.moveTo(colX[i], y + 3);
        ctx.lineTo(colX[i], y + laid.height - 3);
      }
      ctx.stroke();
      y += laid.height;
    };

    if (rowIndexes.length === 0) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#64748b";
      ctx.font = font(600, 14);
      ctx.fillText(data.emptyText || "কোনো তথ্য নেই।", pageW / 2, y + 42);
    } else {
      rowIndexes.forEach((rowIdx) => {
        // Stripe মূল তালিকার ক্রম অনুযায়ী, পেজ বদলালেও ধারাবাহিক।
        drawRow(allRows[rowIdx], rowIdx % 2 === 1);
      });
    }

    // Footer: বাঁয়ে নাম, ডানে পেজ নম্বর।
    ctx.font = font(500, 10.5);
    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "left";
    ctx.fillText("স্মার্ট ব্যাচেলর হোম", pad, pageH - 9);
    ctx.textAlign = "right";
    ctx.fillText(`পেজ ${bnNum(pageIndex + 1)}/${bnNum(pageCount)}`, pageW - pad, pageH - 9);

    return canvas;
  };

  const pageImages: PdfPageImage[] = [];
  for (let i = 0; i < pages.length; i++) {
    const canvas = drawPage(pages[i], i);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("pdf-failed"))),
        "image/jpeg",
        0.92,
      );
    });
    pageImages.push({
      jpeg: new Uint8Array(await blob.arrayBuffer()),
      widthPx: canvas.width,
      heightPx: canvas.height,
      pageWPt: pageW,
      pageHPt: pageH,
    });
  }

  const pdf = buildPdf(pageImages, `স্মার্ট ব্যাচেলর হোম — ${data.title}`);
  return new Blob([pdf.buffer as ArrayBuffer], { type: "application/pdf" });
}

/** শিট PDF download করো। */
export async function downloadSheetPdf(fileName: string, data: SheetData): Promise<void> {
  const blob = await sheetPdfBlob(data);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** শিটের PDF file-টাই share করো; file share না চললে download হয়ে যাবে।
 *  Returns "shared" | "downloaded" | "cancelled". */
export async function shareSheetPdf(
  fileName: string, data: SheetData, title: string,
): Promise<"shared" | "downloaded" | "cancelled"> {
  const blob = await sheetPdfBlob(data);
  const file = new File([blob], fileName, { type: "application/pdf" });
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
