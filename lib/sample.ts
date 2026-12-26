import type { AppState, BillingMonth, Boarder, Payment } from "./types";

/** নমুনা তথ্য: সব category বোঝার জন্য। প্রতিটা নমুনা record-এর id-তে
 *  "sample-" prefix আর নামে "নমুনা" থাকে, তাই আসল তথ্য থেকে আলাদা করে
 *  চেনা যায় এবং এক বাটনে শুধু নমুনাগুলোই মুছে ফেলা যায়। আসল তথ্য
 *  কখনো ছোঁয়া হয় না (শুধু মাসের মিল রেট ৳৪৫ ও ওয়াইফাই ৳১০০ বসে,
 *  confirm-এ জানিয়ে)। */
export const SAMPLE_MEAL_RATE = 45;
export const SAMPLE_WIFI = 100;
const PREFIX = "sample-";

export const hasSampleData = (s: AppState): boolean =>
  s.boarders.some((b) => b.id.startsWith(PREFIX)) ||
  s.notices.some((n) => n.id.startsWith(PREFIX)) ||
  s.tickets.some((t) => t.id.startsWith(PREFIX));

interface SampleSpec {
  name: string;
  flat: string; room: string; rent: number; meals: number;
  dining: boolean; previousDue: number; deposit: number;
  status: "active" | "left"; note: string;
  payments: { day: number; amount: number; method: Payment["method"] }[];
}

/** হিসাবের সব অবস্থা: পুরো পরিশোধ, আংশিক (বকেয়া), অগ্রিম, আগের মাসের
 *  বকেয়া টানা, ডাইনিং বন্ধ, মিল ০, একাধিক কিস্তি, চেক-আউট করা বর্ডার।
 *  ডাইনিং = মিল × ৳৪৫, ওয়াইফাই সবার ৳১০০। */
const SPECS: SampleSpec[] = [
  { name: "নমুনা আরিফ হোসেন", flat: "603", room: "A", rent: 2500, meals: 30, dining: true, previousDue: 0,
    deposit: 5000, status: "active", note: "নমুনা — পুরো পরিশোধ (বকেয়া ৳০)",
    payments: [{ day: 5, amount: 3950, method: "cash" }] },
  { name: "নমুনা রহিম উদ্দিন", flat: "603", room: "B", rent: 2200, meals: 24, dining: true, previousDue: 0,
    deposit: 4000, status: "active", note: "নমুনা — আংশিক আদায়, বাকি বকেয়া",
    payments: [{ day: 7, amount: 2000, method: "bkash" }] },
  { name: "নমুনা সাকিব হাসান", flat: "602", room: "A", rent: 2000, meals: 0, dining: false, previousDue: 0,
    deposit: 3000, status: "active", note: "নমুনা — ডাইনিং বন্ধ, বেশি দিয়ে অগ্রিম",
    payments: [{ day: 3, amount: 2500, method: "nagad" }] },
  { name: "নমুনা তানভীর আহমেদ", flat: "503", room: "A", rent: 1800, meals: 18, dining: true, previousDue: 500,
    deposit: 3000, status: "active", note: "নমুনা — আগের মাসের বকেয়া টানা, দুই কিস্তিতে আদায়",
    payments: [
      { day: 6, amount: 1000, method: "bkash" },
      { day: 15, amount: 500, method: "cash" },
    ] },
  { name: "নমুনা নাঈম ইসলাম", flat: "503", room: "B", rent: 1800, meals: 0, dining: true, previousDue: 0,
    deposit: 2000, status: "active", note: "নমুনা — মিল ০, এখনো কোনো আদায় হয়নি",
    payments: [] },
  { name: "নমুনা ফাহিম চৌধুরী", flat: "503", room: "C", rent: 1600, meals: 40, dining: true, previousDue: 0,
    deposit: 2000, status: "active", note: "নমুনা — বেশি মিল, দুই কিস্তিতে পুরো পরিশোধ",
    payments: [
      { day: 8, amount: 2000, method: "nagad" },
      { day: 20, amount: 1500, method: "bkash" },
    ] },
  { name: "নমুনা রাকিব খান", flat: "402", room: "A", rent: 1500, meals: 10, dining: true, previousDue: 0,
    deposit: 1500, status: "active", note: "নমুনা — কম ভাড়া, পুরো পরিশোধ",
    payments: [{ day: 4, amount: 2050, method: "cash" }] },
  { name: "নমুনা সিয়াম সরকার", flat: "402", room: "B", rent: 1500, meals: 0, dining: true, previousDue: 0,
    deposit: 1500, status: "left", note: "নমুনা — চেক-আউট করে চলে গেছেন",
    payments: [] },
];

const isoDay = (month: BillingMonth, day: number): string => {
  const now = new Date();
  const isCurrent = month.year === now.getFullYear() && month.month === now.getMonth() + 1;
  const d = isCurrent ? Math.min(day, now.getDate()) : day;
  return `${month.year}-${String(month.month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};

/** নমুনা তথ্য যোগ করে (state clone-এর উপর কাজ করে, commit-এর ভিতরে ডাকুন)।
 *  আগের নমুনা থাকলে কিছু করে না — duplicate হয় না। */
export function addSampleData(s: AppState, month: BillingMonth, actor: string): boolean {
  if (hasSampleData(s)) return false;

  // মাসের মিল রেট ৳৪৫ ও ওয়াইফাই ৳১০০ (confirm-এ আগেই জানানো হয়);
  // ওয়াইফাই বদলালে এই মাসের সবার wifiBill নতুন মান অনুযায়ী বসে।
  s.months = s.months.map((m) =>
    m.id === month.id ? { ...m, mealRate: SAMPLE_MEAL_RATE, wifiAmount: SAMPLE_WIFI } : m);
  s.entries = s.entries.map((e) => {
    if (e.monthId !== month.id) return e;
    const b = s.boarders.find((x) => x.id === e.boarderId);
    return { ...e, wifiBill: b && b.wifi ? SAMPLE_WIFI : 0 };
  });

  let receiptSeq = 0;
  SPECS.forEach((spec, i) => {
    const n = i + 1;
    const boarder: Boarder = {
      id: `${PREFIX}boarder-${n}`,
      code: `SAMPLE-${String(n).padStart(2, "0")}`,
      name: spec.name,
      mobile: "", facebook: "", nid: "", photo: "", emergency: "",
      joinDate: isoDay(month, 1),
      leaveDate: spec.status === "left" ? isoDay(month, 2) : "",
      flatNumber: spec.flat, roomName: spec.room,
      rent: spec.rent, wifi: true, dining: spec.dining,
      deposit: spec.deposit, status: spec.status, remarks: spec.note,
    };
    s.boarders.push(boarder);
    if (spec.status !== "active") return;
    s.entries.push({
      id: `${PREFIX}entry-${n}`, monthId: month.id, boarderId: boarder.id,
      flatSnapshot: spec.flat, roomSnapshot: spec.room,
      previousDue: spec.previousDue, runningRent: spec.rent,
      wifiBill: SAMPLE_WIFI, mealCount: spec.meals, diningEnabled: spec.dining,
      remarks: spec.note,
      signature: n === 1 ? "নমুনা স্বাক্ষর" : "",
      signerRole: n === 1 ? actor : "",
      signedAt: n === 1 ? new Date().toISOString() : "",
    });
    for (const p of spec.payments) {
      receiptSeq += 1;
      s.payments.push({
        id: `${PREFIX}payment-${receiptSeq}`, monthId: month.id, boarderId: boarder.id,
        date: isoDay(month, p.day), amount: p.amount, method: p.method,
        trxId: p.method === "cash" ? "" : `SAMPLE${receiptSeq}`,
        receivedBy: actor,
        receiptNo: `SBH-SAMPLE-${String(receiptSeq).padStart(3, "0")}`,
      });
    }
  });

  s.notices.unshift({
    id: `${PREFIX}notice-1`,
    title: "নমুনা নোটিশ — মাসের হিসাব",
    body: "এটি নমুনা নোটিশ। এখানে সবার জন্য ঘোষণা লেখা হয়, যেমন ভাড়া দেওয়ার শেষ তারিখ বা পানির লাইনের কাজের খবর। বর্ডারের তথ্য edit করে আসল তথ্য বসানো যাবে।",
    createdAt: new Date().toISOString(), createdBy: actor,
  });
  s.tickets.unshift({
    id: `${PREFIX}ticket-1`, boarderId: `${PREFIX}boarder-2`,
    locationSnapshot: "ফ্ল্যাট 603 · রুম B", category: "রক্ষণাবেক্ষণ",
    description: "নমুনা অভিযোগ — রুমের ফ্যানটা ধীরে ঘুরছে, দেখে দিলে ভালো হয়।",
    status: "pending", editorNote: "",
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  });
  return true;
}

/** শুধু নমুনা record মোছে — আসল বর্ডার/হিসাব/আদায়/নোটিশ/অভিযোগ অক্ষত।
 *  পরের মাসে তৈরি হওয়া নমুনা বর্ডারের entry/payment-ও (boarderId দিয়ে) মুছবে।
 *  মিল রেট/ওয়াইফাইয়ের মান (৪৫/১০০) থেকে যায়, মাসিক সেটিংস থেকে বদলানো যায়। */
export function removeSampleData(s: AppState): void {
  const isSample = (id: string) => id.startsWith(PREFIX);
  s.boarders = s.boarders.filter((b) => !isSample(b.id));
  s.entries = s.entries.filter((e) => !isSample(e.id) && !isSample(e.boarderId));
  s.payments = s.payments.filter((p) => !isSample(p.id) && !isSample(p.boarderId));
  s.notices = s.notices.filter((n) => !isSample(n.id));
  s.tickets = s.tickets.filter((t) => !isSample(t.id) && !isSample(t.boarderId));
}
