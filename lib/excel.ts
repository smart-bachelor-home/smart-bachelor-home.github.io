/** আসল Excel (.xlsx) file তৈরি — কোনো বাইরের library ছাড়া।
 *
 *  .xlsx আসলে কয়েকটা XML file-এর zip। এখানে SpreadsheetML XML
 *  নিজে লিখে zip (store, compression ছাড়া) বানানো হয় — file ছোট,
 *  বাংলা লেখা UTF-8-তে ঠিক থাকে, আর টাকার অঙ্ক সংখ্যা হিসেবেই
 *  থাকে (Excel-এ যোগ-বিয়োগ করা যায়)। শিরোনাম সারি গাঢ় রঙে,
 *  column-এর চওড়া বসানো, প্রথম সারি freeze করা থাকে। */

export type ExcelCell = string | number | null | undefined;

export interface ExcelSheet {
  /** Sheet-এর নাম (সর্বোচ্চ ৩১ অক্ষর)। */
  name: string;
  headers: string[];
  rows: ExcelCell[][];
  /** প্রতি column-এর চওড়া (Excel এককে); না দিলে লেখা দেখে হিসাব হবে। */
  widths?: number[];
  /** যেসব column-এর সংখ্যা টাকার অঙ্কের মতো সাজবে (1,000)। 0 থেকে গোনা। */
  moneyCols?: number[];
  /** শেষ সারিটা মোটের সারি হলে গাঢ় করে দেখাবে। */
  boldLastRow?: boolean;
}

const escXml = (v: string): string =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // XML-এ চলবে না এমন control অক্ষর বাদ
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

/** Column নম্বর (0 থেকে) → Excel অক্ষর (A, B, …, Z, AA)। */
function colName(n: number): string {
  let s = "";
  let x = n + 1;
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}

// Style সূচক (styles.xml-এর cellXfs ক্রমের সঙ্গে মিলিয়ে)
const STYLE = {
  normal: 0,
  header: 1,
  money: 2,
  bold: 3,
  boldMoney: 4,
  wrap: 5,
} as const;

function sheetXml(sheet: ExcelSheet): string {
  const money = new Set(sheet.moneyCols || []);
  const widths = sheet.headers.map((h, i) => {
    if (sheet.widths && sheet.widths[i]) return sheet.widths[i];
    let w = [...h].length + 2;
    for (const row of sheet.rows) {
      const v = row[i];
      if (v !== null && v !== undefined) {
        w = Math.max(w, Math.min([...String(v)].length + 2, 42));
      }
    }
    return Math.max(9, w);
  });
  const cols = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("");

  const cellXml = (v: ExcelCell, col: number, rowIdx: number, isHeader: boolean, isTotal: boolean): string => {
    const ref = `${colName(col)}${rowIdx + 1}`;
    if (v === null || v === undefined || v === "") {
      return isHeader || isTotal ? `<c r="${ref}" s="${isHeader ? STYLE.header : STYLE.bold}"/>` : "";
    }
    if (typeof v === "number" && isFinite(v)) {
      const style = isTotal
        ? (money.has(col) ? STYLE.boldMoney : STYLE.bold)
        : money.has(col) ? STYLE.money : STYLE.normal;
      return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
    }
    const style = isHeader ? STYLE.header : isTotal ? STYLE.bold : STYLE.wrap;
    return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escXml(String(v))}</t></is></c>`;
  };

  const headerRow = `<row r="1" ht="30" customHeight="1">${sheet.headers
    .map((h, i) => cellXml(h, i, 0, true, false)).join("")}</row>`;
  const bodyRows = sheet.rows.map((row, r) => {
    const isTotal = !!sheet.boldLastRow && r === sheet.rows.length - 1;
    const cells = sheet.headers
      .map((_, i) => cellXml(row[i], i, r + 1, false, isTotal)).join("");
    return `<row r="${r + 2}"${isTotal ? ' ht="22" customHeight="1"' : ""}>${cells}</row>`;
  }).join("");

  const lastRef = `${colName(Math.max(0, sheet.headers.length - 1))}${sheet.rows.length + 1}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
<cols>${cols}</cols>
<sheetData>${headerRow}${bodyRows}</sheetData>
<autoFilter ref="A1:${lastRef}"/>
</worksheet>`;
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0"/></numFmts>
<fonts count="3">
<font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><name val="Calibri"/></font>
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF0B4A56"/><bgColor rgb="FF0B4A56"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE6F3F5"/><bgColor rgb="FFE6F3F5"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>
<xf numFmtId="164" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// ---------- Zip (store) ----------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function zipStore(files: { name: string; data: Uint8Array }[]): Blob {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  // নির্দিষ্ট তারিখ (2026-01-01) — file-এর ভেতরের সময় নিয়ে ঝামেলা নয়
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 নাম
    local.setUint16(8, 0, true); // store
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, f.data.length, true);
    local.setUint32(22, f.data.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, f.data);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, dosTime, true);
    cen.setUint16(14, dosDate, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, f.data.length, true);
    cen.setUint32(24, f.data.length, true);
    cen.setUint16(28, nameBytes.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), nameBytes);

    offset += 30 + nameBytes.length + f.data.length;
  }

  const centralSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  return new Blob(
    [...chunks, ...central, new Uint8Array(end.buffer)] as BlobPart[],
    { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
  );
}

/** একটা sheet-এর Excel file বানিয়ে download করো। */
export function downloadExcel(fileName: string, sheet: ExcelSheet): void {
  const enc = new TextEncoder();
  const sheetName = (sheet.name || "Sheet1").slice(0, 31);
  const files = [
    {
      name: "[Content_Types].xml",
      data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    },
    {
      name: "_rels/.rels",
      data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    },
    {
      name: "xl/workbook.xml",
      data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: enc.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    },
    { name: "xl/worksheets/sheet1.xml", data: enc.encode(sheetXml(sheet)) },
    { name: "xl/styles.xml", data: enc.encode(STYLES_XML) },
  ];
  const blob = zipStore(files);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName.endsWith(".xlsx") ? fileName : `${fileName}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
