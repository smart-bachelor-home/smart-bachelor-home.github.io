export const uid = () =>
  Math.random().toString(36).slice(2, 9) + Date.now().toString(36);

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
export const bnNum = (n: number | string): string =>
  String(n).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);

/** Money in Bengali digits everywhere (৳৫,০০০) — same digit style as
 *  counts and dates, so the whole UI reads consistently. */
export const money = (n: number): string =>
  "৳" + bnNum(Math.abs(n).toLocaleString("en-IN"));

/** Dining charge = meal count × meal rate, only when dining is on for
 *  that month's entry (undefined = legacy entry, charge applies). */
export const diningCharge = (
  mealCount: number, mealRate: number, diningEnabled?: boolean
): number => (diningEnabled === false ? 0 : mealCount * mealRate);

/** Ledger formula: বর্তমান বকেয়া = পূর্বের বকেয়া + রানিং মাস +
 *  ওয়াইফাই বিল + ডাইনিং চার্জ − আদায় (negative = অগ্রিম). */
export const ledgerDue = (args: {
  previousDue: number; runningRent: number; wifiBill: number;
  mealCount: number; mealRate: number; diningEnabled?: boolean; paid: number;
}): number =>
  args.previousDue + args.runningRent + args.wifiBill +
  diningCharge(args.mealCount, args.mealRate, args.diningEnabled) - args.paid;

export const MONTHS_BN = [
  "জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন",
  "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর",
];

export const monthLabel = (year: number, month: number): string =>
  `${MONTHS_BN[month - 1]} ${bnNum(year)}`;

/** Floor is derived from the flat number: 6xx = ৬ষ্ঠ তলা, 5xx = ৫ম, 4xx = ৪র্থ.
 *  Four-digit numbers take the first two digits (1001 = ১০ম তলা). */
export function floorOf(flatNumber: string): number {
  const digits = flatNumber.replace(/\D/g, "");
  if (!digits) return 0;
  if (digits.length >= 4) return parseInt(digits.slice(0, 2), 10);
  return parseInt(digits[0], 10);
}

const ORDINALS: Record<number, string> = {
  1: "১ম", 2: "২য়", 3: "৩য়", 4: "৪র্থ", 5: "৫ম", 6: "৬ষ্ঠ",
  7: "৭ম", 8: "৮ম", 9: "৯ম", 10: "১০ম", 11: "১১শ", 12: "১২শ",
};
export const floorLabel = (floor: number): string =>
  `${ORDINALS[floor] || bnNum(floor)} তলা`;

/** Local calendar date (Asia/Dhaka user) — toISOString() is UTC and
 *  would show yesterday in the early morning. */
export const todayISO = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const fmtDate = (iso: string): string => {
  if (!iso) return "—";
  const d = new Date(iso.length <= 10 ? iso + "T00:00:00" : iso);
  if (isNaN(d.getTime())) return iso;
  return `${bnNum(d.getDate())} ${MONTHS_BN[d.getMonth()]} ${bnNum(d.getFullYear())}`;
};

export const fmtDateTime = (iso: string): string => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const h = d.getHours();
  const period = h < 12 ? "সকাল" : h < 17 ? "দুপুর" : h < 20 ? "সন্ধ্যা" : "রাত";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${fmtDate(iso.slice(0, 10))}, ${period} ${bnNum(h12)}:${bnNum(
    String(d.getMinutes()).padStart(2, "0")
  )}`;
};

/** Normalize a room name inside a flat: "a" → "A", trims spaces. */
export const normalizeRoomName = (v: string): string => v.trim().toUpperCase();

const natural = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/** Sort key for the auto-arrangement: floor countdown (৬→৫→৪),
 *  then flat number, then room name (A→B→C), then boarder name. */
export function compareBoarderLocation(
  a: { flatNumber: string; roomName: string; name: string },
  b: { flatNumber: string; roomName: string; name: string }
): number {
  return (
    floorOf(b.flatNumber) - floorOf(a.flatNumber) ||
    natural(a.flatNumber, b.flatNumber) ||
    natural(a.roomName, b.roomName) ||
    natural(a.name, b.name)
  );
}

export interface ArrangedRoom<T> { roomName: string; boarders: T[] }
export interface ArrangedFlat<T> { flatNumber: string; rooms: ArrangedRoom<T>[]; count: number }
export interface ArrangedFloor<T> { floor: number; flats: ArrangedFlat<T>[]; count: number }

/** Group boarders into floor (descending) → flat → room (A/B/C) → boarders. */
export function arrangeBoarders<T extends { flatNumber: string; roomName: string; name: string }>(
  boarders: T[]
): ArrangedFloor<T>[] {
  const sorted = [...boarders].sort(compareBoarderLocation);
  const floors: ArrangedFloor<T>[] = [];
  for (const b of sorted) {
    const floor = floorOf(b.flatNumber);
    let f = floors.find((x) => x.floor === floor);
    if (!f) { f = { floor, flats: [], count: 0 }; floors.push(f); }
    let flat = f.flats.find((x) => x.flatNumber === b.flatNumber);
    if (!flat) { flat = { flatNumber: b.flatNumber, rooms: [], count: 0 }; f.flats.push(flat); }
    let room = flat.rooms.find((x) => x.roomName === b.roomName);
    if (!room) { room = { roomName: b.roomName, boarders: [] }; flat.rooms.push(room); }
    room.boarders.push(b);
    flat.count += 1;
    f.count += 1;
  }
  return floors.sort((a, b) => b.floor - a.floor);
}

/** Serial order for the main boarder list: flat number ascending,
 *  then room (A→B→C), then name — so 100 boarders read in sequence. */
export function compareBoarderSerial(
  a: { flatNumber: string; roomName: string; name: string },
  b: { flatNumber: string; roomName: string; name: string }
): number {
  return (
    natural(a.flatNumber, b.flatNumber) ||
    natural(a.roomName, b.roomName) ||
    natural(a.name, b.name)
  );
}
