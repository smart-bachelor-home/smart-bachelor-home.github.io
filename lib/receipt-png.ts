/** Draw the money receipt as a PNG photo card on a canvas.
 *  No library: the card is drawn exactly like the on-screen receipt
 *  (gradient header, rows, highlighted amount, signature), using the
 *  site's Bengali font (Hind Siliguri, already loaded by the page),
 *  so Bengali text renders correctly in the image. */

export interface ReceiptCardData {
  receiptNo: string;
  rows: [string, string][]; // label, value — amount row highlighted by label
  amountLabel: string;
  signature?: string;
  signerRole?: string;
}

const W = 1080;
const PAD = 72;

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

export async function receiptPngBlob(data: ReceiptCardData): Promise<Blob> {
  // Make sure the Bengali font is ready before drawing.
  try {
    await Promise.all([
      document.fonts.load('700 56px "Hind Siliguri"'),
      document.fonts.load('600 40px "Hind Siliguri"'),
      document.fonts.load('500 38px "Hind Siliguri"'),
      document.fonts.load('italic 600 52px "Hind Siliguri"'),
    ]);
    await document.fonts.ready;
  } catch { /* fall back to system Bengali font */ }

  const font = (weight: number, size: number, italic = false) =>
    `${italic ? "italic " : ""}${weight} ${size}px "Hind Siliguri", "Noto Sans Bengali", sans-serif`;

  const headerH = 312;
  const rowH = 78;
  const amountH = 104;
  const sigH = data.signature ? 170 : 30;
  const H = headerH + 56 + data.rows.length * rowH + (amountH - rowH) + sigH + 56;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas-unavailable");

  // Card background + border
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, 0, 0, W, H, 48);
  ctx.fill();
  ctx.strokeStyle = "#ccfbf1";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Gradient header (clipped to the card's top corners)
  ctx.save();
  roundRect(ctx, 0, 0, W, H, 48);
  ctx.clip();
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, "#0a2e4a");
  grad.addColorStop(0.5, "#0b4a56");
  grad.addColorStop(1, "#0e7c6b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, headerH);
  ctx.restore();

  // Building icon tile
  const tile = 104;
  const tileX = (W - tile) / 2;
  const tileY = 40;
  const tileGrad = ctx.createLinearGradient(tileX, tileY, tileX + tile, tileY + tile);
  tileGrad.addColorStop(0, "#fbbf24");
  tileGrad.addColorStop(1, "#f97316");
  ctx.fillStyle = tileGrad;
  roundRect(ctx, tileX, tileY, tile, tile, 30);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 4;
  ctx.stroke();
  // Simple building glyph
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  const bx = W / 2 - 24, by = tileY + 24, bw = 48, bh = 56;
  ctx.strokeRect(bx, by, bw, bh);
  ctx.beginPath();
  for (const wy of [by + 16, by + 32]) {
    ctx.moveTo(bx + 12, wy); ctx.lineTo(bx + 20, wy);
    ctx.moveTo(bx + 28, wy); ctx.lineTo(bx + 36, wy);
  }
  ctx.moveTo(W / 2, by + bh); ctx.lineTo(W / 2, by + bh - 14);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = font(700, 56);
  ctx.fillText("স্মার্ট ব্যাচেলর হোম", W / 2, tileY + tile + 66);
  ctx.fillStyle = "rgba(204,251,241,0.92)";
  ctx.font = font(500, 38);
  ctx.fillText(`টাকা প্রাপ্তির রশিদ · ${data.receiptNo}`, W / 2, tileY + tile + 122);

  // Rows
  let y = headerH + 56;
  for (const [label, value] of data.rows) {
    const isAmount = label === data.amountLabel;
    const h = isAmount ? amountH : rowH;
    if (isAmount) {
      ctx.fillStyle = "#ecfdf5";
      roundRect(ctx, PAD - 24, y - 8, W - (PAD - 24) * 2, h - 8, 26);
      ctx.fill();
    }
    const midY = y + h / 2 + 14;
    ctx.textAlign = "left";
    ctx.fillStyle = "#64748b";
    ctx.font = font(500, 38);
    ctx.fillText(label, PAD, midY);
    ctx.textAlign = "right";
    if (isAmount) {
      ctx.fillStyle = "#047857";
      ctx.font = font(700, 58);
    } else {
      ctx.fillStyle = "#0f172a";
      ctx.font = font(700, 40);
    }
    ctx.fillText(value, W - PAD, midY);
    if (!isAmount) {
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(PAD, y + h - 6);
      ctx.lineTo(W - PAD, y + h - 6);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    y += h;
  }

  if (data.signature) {
    ctx.textAlign = "right";
    ctx.fillStyle = "#0f172a";
    ctx.font = font(600, 56, true);
    ctx.fillText(data.signature, W - PAD, y + 84);
    if (data.signerRole) {
      ctx.fillStyle = "#64748b";
      ctx.font = font(500, 32);
      ctx.fillText(data.signerRole, W - PAD, y + 132);
    }
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("png-failed"))),
      "image/png",
    );
  });
}
