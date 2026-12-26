/** বকেয়া তাগাদার সুন্দর photo card (PNG) canvas-এ আঁকা —
 *  রশিদের ধাঁচে: gradient header, ঘরের icon, বড় করে বকেয়ার
 *  পরিমাণ, ছোট হিসাবের সারি, ভদ্র অনুরোধ আর যোগাযোগ।
 *  কোনো library নয়; site-এর বাংলা font (Hind Siliguri) দিয়েই
 *  আঁকা হয়, তাই ছবিতে বাংলা ঠিকমতো আসে। WhatsApp-এ share
 *  করে পাঠানোর জন্য (মালিকের নির্দেশ 2026-12-26)। */

export interface DueCardData {
  name: string;
  flatRoom: string; // যেমন "ফ্ল্যাট 603 · রুম B · ৬ষ্ঠ তলা"
  monthLabel: string; // যেমন "ডিসেম্বর ২০২৬"
  dueText: string; // যেমন "৳১,২৪২"
  rows: [string, string][]; // ছোট হিসাব: পূর্বের বকেয়া/ভাড়া/ওয়াইফাই/ডাইনিং/আদায়
  requestText: string; // ভদ্র ভাষায় পরিশোধের অনুরোধ
  contact?: string; // Settings-এ থাকলে যোগাযোগের নম্বর
  address?: string; // Settings-এ থাকলে ঠিকানা
  dateText: string; // কার্ড তৈরির তারিখ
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

/** লম্বা লেখা নির্দিষ্ট প্রস্থে ভেঙে লাইন বানানো (শব্দ ধরে)। */
function wrapLines(
  ctx: CanvasRenderingContext2D, text: string, maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

export async function dueCardPngBlob(data: DueCardData): Promise<Blob> {
  try {
    await Promise.all([
      document.fonts.load('700 92px "Hind Siliguri"'),
      document.fonts.load('700 56px "Hind Siliguri"'),
      document.fonts.load('600 42px "Hind Siliguri"'),
      document.fonts.load('500 38px "Hind Siliguri"'),
    ]);
    await document.fonts.ready;
  } catch { /* fall back to system Bengali font */ }

  const font = (weight: number, size: number) =>
    `${weight} ${size}px "Hind Siliguri", "Noto Sans Bengali", sans-serif`;

  // উচ্চতা আগেই হিসাব — অনুরোধের লেখা কয় লাইন হবে তার ওপর নির্ভর করে।
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) throw new Error("canvas-unavailable");
  measure.font = font(500, 40);
  const requestLines = wrapLines(measure, data.requestText, W - PAD * 2 - 48);
  measure.font = font(500, 34);
  const addressLines = data.address
    ? wrapLines(measure, data.address, W - PAD * 2) : [];

  const headerH = 312;
  const whoH = 168; // নাম + ফ্ল্যাট/রুম + মাস
  const dueBoxH = 216; // বড় বকেয়ার বাক্স
  const rowH = 72;
  const requestH = 44 + Math.max(0, requestLines.length - 1) * 58 + 28;
  const footerH = 56 + (data.contact ? 54 : 0) +
    addressLines.length * 46 + 44;
  const H = headerH + whoH + dueBoxH + 36 + data.rows.length * rowH +
    requestH + footerH;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas-unavailable");

  // কার্ডের পেছন + কিনারা
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, 0, 0, W, H, 48);
  ctx.fill();
  ctx.strokeStyle = "#ccfbf1";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Gradient header
  ctx.save();
  roundRect(ctx, 0, 0, W, H, 48);
  ctx.clip();
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, "#0a2e4a");
  grad.addColorStop(0.5, "#0b4a56");
  grad.addColorStop(1, "#0e7c6b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, headerH);
  // হালকা আলোর বৃত্ত (সাজ)
  ctx.fillStyle = "rgba(251,191,36,0.18)";
  ctx.beginPath();
  ctx.arc(W - 90, 30, 190, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.07)";
  ctx.beginPath();
  ctx.arc(60, headerH - 10, 150, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // ঘরের icon tile (favicon-এর মতো: amber tile-এ সাদা ঘর)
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
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const cx = W / 2;
  ctx.beginPath();
  // ছাদ
  ctx.moveTo(cx - 32, tileY + 46);
  ctx.lineTo(cx, tileY + 20);
  ctx.lineTo(cx + 32, tileY + 46);
  // দেয়াল
  ctx.moveTo(cx - 24, tileY + 40);
  ctx.lineTo(cx - 24, tileY + 82);
  ctx.lineTo(cx + 24, tileY + 82);
  ctx.lineTo(cx + 24, tileY + 40);
  // দরজা
  ctx.moveTo(cx - 8, tileY + 82);
  ctx.lineTo(cx - 8, tileY + 60);
  ctx.lineTo(cx + 8, tileY + 60);
  ctx.lineTo(cx + 8, tileY + 82);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = font(700, 56);
  ctx.fillText("স্মার্ট ব্যাচেলর হোম", W / 2, tileY + tile + 66);
  ctx.fillStyle = "rgba(204,251,241,0.92)";
  ctx.font = font(500, 38);
  ctx.fillText("বকেয়া পরিশোধের অনুরোধ", W / 2, tileY + tile + 122);

  // কার জন্য: নাম (লম্বা হলে font ছোট), ফ্ল্যাট/রুম, মাস
  let y = headerH;
  ctx.fillStyle = "#0f172a";
  let nameSize = 52;
  ctx.font = font(700, nameSize);
  while (nameSize > 34 && ctx.measureText(data.name).width > W - PAD * 2) {
    nameSize -= 4;
    ctx.font = font(700, nameSize);
  }
  ctx.fillText(data.name, W / 2, y + 78);
  ctx.fillStyle = "#0f766e";
  ctx.font = font(600, 38);
  ctx.fillText(`${data.flatRoom} · ${data.monthLabel}`, W / 2, y + 134);
  y += whoH;

  // বড় বকেয়ার বাক্স
  const boxX = PAD - 24;
  const boxW = W - (PAD - 24) * 2;
  const dueGrad = ctx.createLinearGradient(boxX, y, boxX + boxW, y + dueBoxH);
  dueGrad.addColorStop(0, "#fff1f2");
  dueGrad.addColorStop(1, "#fef3c7");
  ctx.fillStyle = dueGrad;
  roundRect(ctx, boxX, y, boxW, dueBoxH, 32);
  ctx.fill();
  ctx.strokeStyle = "#fecdd3";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#9f1239";
  ctx.font = font(600, 38);
  ctx.fillText("আপনার বর্তমান বকেয়া", W / 2, y + 66);
  ctx.fillStyle = "#be123c";
  let dueSize = 96;
  ctx.font = font(700, dueSize);
  while (dueSize > 56 && ctx.measureText(data.dueText).width > boxW - 80) {
    dueSize -= 6;
    ctx.font = font(700, dueSize);
  }
  ctx.fillText(data.dueText, W / 2, y + 66 + dueSize + 14);
  y += dueBoxH + 36;

  // ছোট হিসাবের সারি
  for (const [label, value] of data.rows) {
    const midY = y + rowH / 2 + 13;
    ctx.textAlign = "left";
    ctx.fillStyle = "#64748b";
    ctx.font = font(500, 38);
    ctx.fillText(label, PAD, midY);
    ctx.textAlign = "right";
    ctx.fillStyle = "#0f172a";
    ctx.font = font(700, 40);
    ctx.fillText(value, W - PAD, midY);
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(PAD, y + rowH - 4);
    ctx.lineTo(W - PAD, y + rowH - 4);
    ctx.stroke();
    ctx.setLineDash([]);
    y += rowH;
  }

  // ভদ্র অনুরোধ
  y += 44;
  ctx.textAlign = "center";
  ctx.fillStyle = "#334155";
  ctx.font = font(500, 40);
  for (const line of requestLines) {
    ctx.fillText(line, W / 2, y);
    y += 58;
  }
  y += 28 - 58;

  // Footer: যোগাযোগ + ঠিকানা + তারিখ
  y += 56;
  ctx.strokeStyle = "#ccfbf1";
  ctx.lineWidth = 2;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(PAD, y - 34);
  ctx.lineTo(W - PAD, y - 34);
  ctx.stroke();
  if (data.contact) {
    ctx.fillStyle = "#0f766e";
    ctx.font = font(700, 40);
    ctx.fillText(`যোগাযোগ: ${data.contact}`, W / 2, y + 8);
    y += 54;
  }
  if (addressLines.length) {
    ctx.fillStyle = "#64748b";
    ctx.font = font(500, 34);
    for (const line of addressLines) {
      ctx.fillText(line, W / 2, y + 6);
      y += 46;
    }
  }
  ctx.fillStyle = "#94a3b8";
  ctx.font = font(500, 32);
  ctx.fillText(data.dateText, W / 2, y + 8);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("png-failed"))),
      "image/png",
    );
  });
}
