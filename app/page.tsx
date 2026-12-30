"use client";

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowLeft, ArrowRight, BadgeCheck, BedDouble, Bell, BookOpen, Building2, CalendarDays,
  Check, CheckCircle2, ChevronRight, ClipboardList, Copy, Crown, Download,
  FileText, HandCoins, Home, KeyRound, Layers, LogOut, MapPin, MessageCircle, Pencil,
  Menu, Phone, Plus, Printer, Camera, Receipt, ScrollText, Search, Settings as SettingsIcon,
  Share2, ShieldCheck, ShoppingBasket, Sparkles, Trash2, TrendingUp, UserRound, Users,
  Mailbox, UtensilsCrossed, Wallet, Wifi, X,
} from "lucide-react";
import type {
  Actor, AppState, AuditEntry, BillingEntry, BillingMonth, Boarder,
  Expense, MealEntry, MoneyRequest, Payment, RegistrationRequest, Ticket,
} from "@/lib/types";
import {
  CLOUD_MODE, createEditorAccount, fetchCloudState, fetchEditorProfile,
  fetchPortalPin, fetchPublicSettings, listEditors, portalLogin, portalSubmitMeal,
  portalSubmitMoneyRequest,
  portalSubmitTicket, submitRegistrationRequest,
  saveCloudState, setEditorActive, setPortalPin, stateForCloud, supabase,
  upsertEditor,
  type EditorProfile, type EditorRecord,
  type PublicSettings,
} from "@/lib/supabase";
import {
  arrangeBoarders, bnNum, boarderUsernameBase, boarderUsernames,
  compareBoarderLocation, compareBoarderSerial, diningCharge,
  findBoarderByUsername, floorLabel, floorOf, fmtDate, fmtDateTime, ledgerDue,
  money, MONTHS_BN, monthLabel, normalizeRoomName, normalizeUsername, todayISO, uid,
} from "@/lib/utils";
import { receiptPngBlob } from "@/lib/receipt-png";
import { dueCardPngBlob } from "@/lib/due-card-png";
import { downloadSheetPdf, shareSheetPdf, type SheetData } from "@/lib/sheet-pdf";
import {
  SAMPLE_MEAL_RATE, SAMPLE_WIFI, addSampleData, hasSampleData, removeSampleData,
} from "@/lib/sample";

const STORAGE_KEY = "smart-bachelor-home-v1";
const BACKUP_AT_KEY = "smart-bachelor-home-last-backup";
// Refresh-এ যেই page-এ ছিলেন সেই page-এই থাকবে (মালিকের
// নির্দেশ 2026-12-30) — বর্তমান view/tab browser-এ মনে রাখা হয়।
const VIEW_KEY = "smart-bachelor-home-view";

/** Escape user-typed text before putting it into the print window HTML. */
const esc = (v: string | number): string =>
  String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** wa.me needs full international format: 01XXXXXXXXX → 8801XXXXXXXXX. */
const waLink = (num: string): string => {
  let d = enDigits(num).replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("01") && d.length === 11) d = "880" + d.slice(1);
  return `https://wa.me/${d}`;
};
/** WhatsApp brand glyph (speech bubble + handset), drawn inline since
 *  lucide has no brand icons. */
const WhatsAppIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M20.52 3.48A11.87 11.87 0 0 0 12.04 0C5.46 0 .1 5.35.1 11.93c0 2.1.55 4.16 1.6 5.97L0 24l6.27-1.64a11.9 11.9 0 0 0 5.76 1.47h.01c6.58 0 11.93-5.35 11.93-11.93 0-3.19-1.24-6.19-3.45-8.42ZM12.04 21.8a9.82 9.82 0 0 1-5-1.37l-.36-.21-3.72.97 1-3.63-.24-.37a9.86 9.86 0 0 1-1.51-5.26C2.21 6.5 6.62 2.09 12.05 2.09c2.63 0 5.1 1.02 6.96 2.88a9.82 9.82 0 0 1 2.88 6.96c0 5.43-4.42 9.87-9.85 9.87Zm5.4-7.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.65.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.76-1.64-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.5 0 1.47 1.07 2.89 1.22 3.09.15.2 2.1 3.21 5.1 4.5.71.31 1.27.49 1.7.63.72.23 1.37.2 1.88.12.57-.09 1.75-.72 2-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z" />
  </svg>
);

/** ছোট WhatsApp icon বাটন — click করলে সরাসরি ওই বর্ডারের WhatsApp
 *  chat খুলবে। কার্ড/সারিতে বসালে click যেন info না খোলে, তাই
 *  stopPropagation করা। নম্বর না থাকলে showEmpty দিলে ধূসর icon
 *  দেখায় (মালিকের নির্দেশ 2026-12-25: icon সবসময় দেখাবে, যাতে
 *  নম্বর না থাকলেও বোঝা যায় কোথায় যোগ করতে হবে)। */
const WhatsAppButton = ({ num, name, small, showEmpty }: { num?: string; name?: string; small?: boolean; showEmpty?: boolean }) => {
  if (!num || !num.replace(/\D/g, "")) {
    if (!showEmpty) return null;
    return (
      <span aria-label="WhatsApp নম্বর নেই" title="WhatsApp নম্বর নেই"
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-slate-300/70 text-slate-500 ring-1 ring-slate-400/40 ${small ? "h-8 w-8" : "h-10 w-10"}`}>
        <WhatsAppIcon size={small ? 16 : 20} />
      </span>
    );
  }
  return (
    <a href={waLink(num)} target="_blank" rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      aria-label={name ? `${name}-কে WhatsApp-এ message দিন` : "WhatsApp-এ message দিন"}
      title="WhatsApp-এ message দিন"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-green-600 text-white shadow-md shadow-emerald-600/30 transition hover:brightness-110 active:scale-95 ${small ? "h-8 w-8" : "h-10 w-10"}`}>
      <WhatsAppIcon size={small ? 16 : 20} />
    </a>
  );
};

/** Facebook link থেকে খোলার মতো ঠিকানা বানানো (মালিকের নির্দেশ
 *  2026-12-25): পুরো link, facebook.com/নাম, কিংবা শুধু username —
 *  সবই চলবে। খালি ঘর বা skip-এর চিহ্নমাত্র (-, +, একটা অক্ষর)
 *  থাকলে "" ফেরত আসে, তখন icon ধূসর দেখায়। */
const fbLink = (v?: string): string => {
  const t = (v || "").trim();
  if (!t) return "";
  if (/^https?:\/\//i.test(t)) return /^https?:\/\/(www\.|m\.)?(facebook|fb)\.com\//i.test(t) ? t : "";
  if (/^(www\.|m\.)?(facebook|fb)\.com\/.+/i.test(t)) return `https://${t}`;
  if (/^[A-Za-z0-9][A-Za-z0-9.]{4,}$/.test(t)) return `https://www.facebook.com/${t}`;
  return "";
};

/** Facebook brand glyph (f), lucide-তে brand icon নেই বলে inline। */
const FacebookIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.09 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07Z" />
  </svg>
);

/** ছোট Facebook icon বাটন — WhatsApp বাটনের পাশে থাকে, click
 *  করলে সরাসরি ওই বর্ডারের Facebook খুলবে; link না থাকলে/
 *  চিহ্নমাত্র থাকলে ধূসর icon (showEmpty দিলে)। */
const FacebookButton = ({ link, name, small, showEmpty }: { link?: string; name?: string; small?: boolean; showEmpty?: boolean }) => {
  const href = fbLink(link);
  if (!href) {
    if (!showEmpty) return null;
    return (
      <span aria-label="Facebook link নেই" title="Facebook link নেই"
        className={`inline-flex shrink-0 items-center justify-center rounded-full bg-slate-300/70 text-slate-500 ring-1 ring-slate-400/40 ${small ? "h-8 w-8" : "h-10 w-10"}`}>
        <FacebookIcon size={small ? 16 : 20} />
      </span>
    );
  }
  return (
    <a href={href} target="_blank" rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      aria-label={name ? `${name}-এর Facebook খুলুন` : "Facebook খুলুন"}
      title="Facebook খুলুন"
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-md shadow-blue-600/30 transition hover:brightness-110 active:scale-95 ${small ? "h-8 w-8" : "h-10 w-10"}`}>
      <FacebookIcon size={small ? 16 : 20} />
    </a>
  );
};

/** "তাগাদা পাঠান" বাটন — বকেয়া থাকলেই শুধু দেখায়। click করলে
 *  সুন্দর photo card তৈরি হয়ে WhatsApp-এ যাবে (মালিকের নির্দেশ
 *  2026-12-26)। কার্ড/সারিতে বসালে click যেন info না খোলে, তাই
 *  stopPropagation করা। */
const DueReminderButton = ({ onSend, small }: {
  onSend: () => Promise<void>; small?: boolean;
}) => {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" disabled={busy}
      onClick={async (e) => {
        e.stopPropagation();
        if (busy) return;
        setBusy(true);
        try { await onSend(); } finally { setBusy(false); }
      }}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 font-bold text-white shadow-md shadow-emerald-600/30 transition hover:brightness-110 active:scale-[0.97] disabled:opacity-60 ${
        small ? "min-h-[34px] px-2.5 py-1 text-[13px]" : "min-h-[38px] px-3.5 py-1.5 text-sm"}`}>
      <WhatsAppIcon size={small ? 14 : 16} />
      {busy ? "কার্ড তৈরি হচ্ছে…" : "তাগাদা পাঠান"}
    </button>
  );
};

const ACTORS: Actor[] = ["Admin", "Moderator"];

/** Cash is "ক্যাশ" so it never reads like the "নগদ (Nagad)" mobile wallet.
 *  Stored method values ("cash"/"bkash"/"nagad") are unchanged. */
const methodLabel = (m: Payment["method"]): string =>
  m === "cash" ? "ক্যাশ" : m === "bkash" ? "বিকাশ" : "নগদ (Nagad)";

/** Transaction ID মেলানোর রূপ: বড় হাতের অক্ষর, ফাঁকা জায়গা বাদ।
 *  একই ID দুইবার approve আটকাতে এই রূপেই তুলনা হয় (database-এর
 *  portal_submit_money_request-ও একই নিয়ম ব্যবহার করে)। */
const normTrxId = (v: string): string =>
  (v || "").trim().toUpperCase().replace(/\s+/g, "");

/** এই transaction ID আগেই কোনো আদায়ে বা অনুমোদিত/অপেক্ষমাণ
 *  request-এ আছে কিনা (নিজের request বাদে)। বাতিল request ধরা হয়
 *  না — ভুল হলে বাতিলের পর আবার পাঠানো যাবে। */
const trxIdTaken = (st: AppState, trxId: string, exceptRequestId?: string): boolean => {
  const t = normTrxId(trxId);
  if (!t) return false;
  if (st.payments.some((x) => normTrxId(x.trxId) === t)) return true;
  return (st.moneyRequests || []).some((r) =>
    r.id !== exceptRequestId && r.status !== "rejected" && normTrxId(r.trxId) === t);
};

const MONEY_REQUEST_STATUS: Record<MoneyRequest["status"], string> = {
  pending: "অপেক্ষমাণ", approved: "অনুমোদিত", rejected: "বাতিল",
};

const REGISTRATION_STATUS: Record<RegistrationRequest["status"], string> = {
  pending: "অপেক্ষমাণ", approved: "অনুমোদিত", rejected: "বাতিল",
};

/** বাংলা সংখ্যা ইংরেজিতে বদলে শুধু সংখ্যাগুলো নেওয়া — সংরক্ষিত
 *  নম্বর বাংলা সংখ্যায় লেখা থাকলেও duplicate যাচাইয়ে মিলবে। */
const enDigits = (v: string): string =>
  (v || "").replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
const digitsOf = (v: string): string => enDigits(v).replace(/\D/g, "");

/** Registration duplicate যাচাই: একই NID বা WhatsApp নম্বরে
 *  বর্তমান (সক্রিয়) বর্ডার থাকলে, কিংবা অপেক্ষমাণ registration
 *  request থাকলে duplicate। চলে যাওয়া (বিদায়ী) বর্ডার আবার
 *  registration করতে পারবেন — তাঁর পুরনো অনুমোদিত request-ও
 *  আটকাবে না; অনুমোদিত request শুধু তখনই আটকায় যখন ওই বর্ডার
 *  এখনো সক্রিয় আছেন। বাতিল request আটকায় না। অর্থবহ সংখ্যা
 *  থাকলেই মেলানো হয় — skip-এর চিহ্নমাত্র (-/+) থাকলে duplicate
 *  ধরা হয় না, আর বাংলা সংখ্যায় লেখা নম্বরও ইংরেজিতে বদলে
 *  মেলানো হয়। Database RPC-তেও একই নিয়ম। */
const registrationDuplicate = (
  st: AppState, nid: string, mobile: string, exceptRequestId?: string
): boolean => {
  const nidDigits = digitsOf(nid);
  const mobileDigits = digitsOf(mobile);
  const nidHit = (v: string) =>
    nidDigits.length >= 6 && digitsOf(v) === nidDigits;
  const mobileHit = (v: string) =>
    mobileDigits.length >= 11 &&
    digitsOf(v).slice(-11) === mobileDigits.slice(-11);
  if (st.boarders.some((b) =>
    b.status !== "left" && (nidHit(b.nid) || mobileHit(b.mobile)))) return true;
  return (st.registrationRequests || []).some((r) => {
    if (r.id === exceptRequestId) return false;
    const blocks = !r.status || r.status === "pending" ||
      (r.status === "approved" && st.boarders.some((b) =>
        b.id === r.boarderId && b.status !== "left"));
    return blocks && (nidHit(r.nid) || mobileHit(r.mobile));
  });
};

/** Dining is never a fixed charge: always show the multiplication behind it
 *  (মিল সংখ্যা × মিল রেট) wherever the charge appears, so a figure like
 *  ৳১,০০০ never looks like a preset amount. Both numbers are Admin/Moderator-entered:
 *  meal count per boarder, meal rate in the month settings. */
const diningBreakdown = (e: BillingEntry, mealRate: number): string =>
  e.diningEnabled === false
    ? "ডাইনিং বন্ধ"
    : `${bnNum(e.mealCount)} মিল × ${money(mealRate)}`;

/** পোর্টালের মিলের মাসিক মোট — আজ পর্যন্তের দিনগুলোই ধরা হয়,
 *  সামনের তারিখের আগাম বন্ধ (count কম) এখনই হিসাবে ঢুকবে না,
 *  ওই দিন এলে auto জমার সঙ্গে যোগ হবে। মাসের হিসাব শুরু হওয়ার
 *  আগেই মিল জমা পড়লে, হিসাব তৈরির সময় এই মোটটাই বসে। */
const portalMealTotal = (
  st: AppState, boarderId: string, year: number, month: number
): number => (st.mealEntries || [])
  .filter((x) => x.boarderId === boarderId && x.date <= todayISO() &&
    x.date.startsWith(`${year}-${String(month).padStart(2, "0")}-`))
  .reduce((sum, x) => sum + x.count, 0);

/** Auto মিল চালু হওয়ার তারিখ (মালিকের নির্দেশ 2026-12-30):
 *  এই তারিখ থেকে প্রতিদিন দুপুর+রাত (২ মিল) নিজে থেকে হিসাবে
 *  জমে, বর্ডার পোর্টালে শুধু দুপুর/রাত আলাদা বন্ধ করতে পারেন।
 *  আগের দিনগুলোতে auto মিল বসবে না — পুরনো হিসাব বদলাবে না। */
const AUTO_MEAL_START = "2026-12-30";
const addDaysISO = (iso: string, days: number): string => {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
/** কোন মিল বন্ধ তার ছোট লেখা — পুরনো entry-তে জানা নেই, খালি। */
const mealOffLabel = (x: MealEntry): string =>
  x.lunch === false && x.dinner === false ? "দুপুর+রাত বন্ধ"
  : x.lunch === false ? "দুপুর বন্ধ"
  : x.dinner === false ? "রাত বন্ধ" : "";

/** Auto মিল জমা: আজ পর্যন্ত প্রতিদিনের দুপুর+রাত মিল হিসাবে
 *  যোগ করা (মালিকের নির্দেশ 2026-12-30)। দিনের entry না থাকলে
 *  দুটোই চালু (২ মিল) ধরে entry তৈরি হয়; আগাম বন্ধ করা দিনের
 *  entry থাকলে ওই দিন এলে তার count-ই যোগ হয়। শুধু বদলটুকু
 *  (delta) মিল সংখ্যায় যোগ হয়, তাই Admin হাতে বসানো মিল সংখ্যা
 *  (অতিরিক্ত/guest মিলসহ) মুছে যায় না। ডাইনিং বন্ধ বর্ডার,
 *  বিদায়ী বর্ডার, লক মাস আর যোগদানের আগের দিন বাদ। মাস/হিসাব
 *  তৈরি না থাকলে entry জমা থাকে (accrued নয়) — হিসাব তৈরির
 *  সময় মোটটা বসে যায়। কিছু বদলালে true। */
const accrueAutoMeals = (
  st: AppState, today: string, onlyBoarderId?: string
): boolean => {
  if (today < AUTO_MEAL_START) return false;
  let changed = false;
  const now = new Date().toISOString();
  st.mealEntries = st.mealEntries || [];
  for (const b of st.boarders) {
    if (onlyBoarderId && b.id !== onlyBoarderId) continue;
    if (b.status !== "active" || !b.dining) continue;
    const join = /^\d{4}-\d{2}-\d{2}$/.test(b.joinDate || "")
      ? b.joinDate : "";
    const autoFrom = /^\d{4}-\d{2}-\d{2}$/.test(b.mealAutoFrom || "")
      ? b.mealAutoFrom! : "";
    const from = [AUTO_MEAL_START, join, autoFrom].sort().pop()!;
    for (let date = from; date <= today; date = addDaysISO(date, 1)) {
      const [y, mo] = date.split("-").map(Number);
      const month = st.months.find((m) => m.year === y && m.month === mo);
      if (month?.locked) continue;
      const entry = month
        ? st.entries.find((e) => e.monthId === month.id && e.boarderId === b.id)
        : undefined;
      if (entry && entry.diningEnabled === false) continue;
      const existing = st.mealEntries.find(
        (x) => x.boarderId === b.id && x.date === date);
      if (!existing) {
        st.mealEntries.unshift({
          id: uid(), boarderId: b.id, date, count: 2,
          lunch: true, dinner: true, accrued: Boolean(entry),
          createdAt: now, updatedAt: now,
        });
        if (entry) entry.mealCount = Math.max(0, entry.mealCount + 2);
        changed = true;
      } else if (existing.accrued === false && entry) {
        entry.mealCount = Math.max(0, entry.mealCount + existing.count);
        existing.accrued = true;
        existing.updatedAt = now;
        changed = true;
      }
    }
  }
  return changed;
};

function initialState(): AppState {
  const now = new Date();
  return {
    version: 2,
    settings: { address: "", phone: "", whatsapp: "", pin: "", totalSeats: 0 },
    boarders: [],
    months: [{
      id: uid(), year: now.getFullYear(), month: now.getMonth() + 1,
      // নতুন/খালি হিসাবের default: মিল রেট ৳৪৫, ওয়াইফাই ৳১০০
      // (মালিকের নির্দেশ 2026-12-25; চলমান হিসাবের মান বদলায় না)।
      mealRate: SAMPLE_MEAL_RATE, wifiAmount: SAMPLE_WIFI, dueDate: "", locked: false,
    }],
    entries: [], payments: [], notices: [], tickets: [], expenses: [], moneyRequests: [], mealEntries: [], registrationRequests: [], audit: [],
    boarderCounter: 0, receiptCounter: 0,
  };
}

/** Accept current (v2) state and migrate the old room/seat model (v1):
 *  old room number becomes the flat number, old seat label the room name.
 *  Returns null for anything unrecognizable (never silently overwritten). */
function migrateState(raw: unknown): AppState | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, any>;
  if (!p.settings || typeof p.settings !== "object") return null;
  for (const k of ["boarders", "months", "entries", "payments", "notices", "tickets", "audit"]) {
    if (!Array.isArray(p[k])) return null;
  }
  const settings = {
    address: p.settings.address || "", phone: p.settings.phone || "",
    whatsapp: p.settings.whatsapp || "", pin: p.settings.pin || "", pinSet: Boolean(p.settings.pinSet),
    // পুরনো manual খালি-সিট লেখা (vacancyInfo) আর নেই — মোট সিট থেকে auto।
    totalSeats: Math.max(0, Math.floor(Number(p.settings.totalSeats) || 0)),
  };
  // পুরনো ভূমিকার নাম থাকলে নতুন দুই নামে মেলানো (খাতা/রশিদ/নোটিশে)
  const roleLabel = (v: any): string =>
    typeof v === "string" && v.startsWith("Super") ? "Admin"
    : typeof v === "string" && /^Editor \d+$/.test(v) ? "Moderator"
    : v;
  // বর্ডার মুছে গেলে তাঁর অভিযোগও থাকবে না — আগের মালিকহীন
  // (orphan) অভিযোগ থাকলে তথ্য পড়ার সময়ই সরে যাবে।
  const dropOrphanTickets = (tickets: any[], boarders: any[]) => {
    const ids = new Set((boarders || []).map((b: any) => b.id));
    return (tickets || []).filter((t: any) => ids.has(t.boarderId));
  };
  const relabel = (q: any) => ({
    ...q,
    tickets: dropOrphanTickets(q.tickets, q.boarders),
    entries: q.entries.map((e: any) => ({ ...e, signerRole: roleLabel(e.signerRole || "") })),
    payments: q.payments.map((x: any) => ({ ...x, receivedBy: roleLabel(x.receivedBy || "") })),
    notices: q.notices.map((n: any) => ({ ...n, createdBy: roleLabel(n.createdBy || "") })),
    audit: q.audit.map((a: any) => ({
      ...a, actor: roleLabel(a.actor || ""),
      oldValue: roleLabel(a.oldValue || ""), newValue: roleLabel(a.newValue || ""),
    })),
  });
  // খরচের হিসাব পরে যোগ হয়েছে (2026-12-25) — পুরনো তথ্য/backup-এ
  // expenses না থাকলে খালি তালিকা ধরা হয়, পুরনো হিসাব ভাঙে না।
  const expenses = (Array.isArray(p.expenses) ? p.expenses : [])
    .filter((x: any) => x && typeof x === "object")
    .map((x: any) => ({
      id: x.id || uid(), date: x.date || "", category: x.category || "অন্যান্য",
      description: x.description || "", amount: Number(x.amount) || 0,
      spentBy: roleLabel(x.spentBy || ""), createdAt: x.createdAt || "",
      updatedAt: x.updatedAt || "",
    }));
  // Send Money Request পরে যোগ হয়েছে (2026-12-26) — পুরনো
  // তথ্য/backup-এ moneyRequests না থাকলে খালি তালিকা ধরা হয়।
  // বর্ডার মুছে গেলে তাঁর request-ও থাকবে না (অভিযোগের মতোই)।
  const moneyRequests: MoneyRequest[] = (Array.isArray(p.moneyRequests) ? p.moneyRequests : [])
    .filter((x: any) => x && typeof x === "object" &&
      (p.boarders || []).some((b: any) => b.id === x.boarderId))
    .map((x: any) => ({
      id: x.id || uid(), boarderId: x.boarderId,
      locationSnapshot: x.locationSnapshot || "",
      amount: Number(x.amount) || 0,
      method: x.method === "nagad" ? "nagad" as const : "bkash" as const,
      trxId: x.trxId || "", senderNumber: x.senderNumber || "",
      note: x.note || "",
      status: (x.status === "approved" || x.status === "rejected" ? x.status : "pending") as MoneyRequest["status"],
      seenAt: typeof x.seenAt === "string" && x.seenAt ? x.seenAt : undefined,
      createdAt: x.createdAt || "", updatedAt: x.updatedAt || x.createdAt || "",
      reviewedBy: roleLabel(x.reviewedBy || ""), reviewedAt: x.reviewedAt || "",
      receiptNo: x.receiptNo || "", monthId: x.monthId || "",
    }));
  // পোর্টালের মিল পরে যোগ হয়েছে (2026-12-26) — পুরনো
  // তথ্য/backup-এ mealEntries না থাকলে খালি তালিকা ধরা হয়।
  // বর্ডার মুছে গেলে তাঁর মিলও থাকবে না (অভিযোগের মতোই)।
  const mealEntries: MealEntry[] = (Array.isArray(p.mealEntries) ? p.mealEntries : [])
    .filter((x: any) => x && typeof x === "object" &&
      (p.boarders || []).some((b: any) => b.id === x.boarderId) &&
      /^\d{4}-\d{2}-\d{2}$/.test(x.date || ""))
    .map((x: any) => ({
      id: x.id || uid(), boarderId: x.boarderId, date: x.date,
      count: Math.min(3, Math.max(0, Math.round(Number(x.count) || 0))),
      // দুপুর/রাত বন্ধের অবস্থা (2026-12-30) — পুরনো entry-তে নেই,
      // তখন undefined থাকে, পুরনো হিসাব ভাঙে না।
      lunch: typeof x.lunch === "boolean" ? x.lunch : undefined,
      dinner: typeof x.dinner === "boolean" ? x.dinner : undefined,
      accrued: typeof x.accrued === "boolean" ? x.accrued : undefined,
      createdAt: x.createdAt || "", updatedAt: x.updatedAt || x.createdAt || "",
    }));
  // Registration request পরে যোগ হয়েছে (2026-12-26) — পুরনো
  // তথ্য/backup-এ না থাকলে খালি তালিকা ধরা হয়।
  const registrationRequests: RegistrationRequest[] =
    (Array.isArray(p.registrationRequests) ? p.registrationRequests : [])
      .filter((x: any) => x && typeof x === "object")
      .map((x: any) => ({
        id: x.id || uid(), name: x.name || "", mobile: x.mobile || "",
        facebook: x.facebook || "", nid: x.nid || "",
        photo: typeof x.photo === "string" &&
          x.photo.startsWith("data:image/jpeg;base64,") && x.photo.length <= 60000
          ? x.photo : "",
        emergency: x.emergency || "", joinDate: x.joinDate || "",
        flatNumber: x.flatNumber || "", roomName: x.roomName || "",
        rent: Number(x.rent) || 0, wifi: !!x.wifi, dining: !!x.dining,
        deposit: Number(x.deposit) || 0, remarks: x.remarks || "",
        status: (x.status === "approved" || x.status === "rejected"
          ? x.status : "pending") as RegistrationRequest["status"],
        seenAt: typeof x.seenAt === "string" && x.seenAt ? x.seenAt : undefined,
        createdAt: x.createdAt || "", updatedAt: x.updatedAt || x.createdAt || "",
        reviewedBy: roleLabel(x.reviewedBy || ""), reviewedAt: x.reviewedAt || "",
        boarderId: x.boarderId || "",
      }));
  // Facebook link ও NID পরে যোগ হয়েছে (2026-12-25) — পুরনো
  // তথ্য/backup-এ না থাকলে খালি ধরা হয়, পুরনো হিসাব ভাঙে না।
  const normBoarders = (list: any[]) => (list || []).map((b: any) => ({
    ...b, mobile: b.mobile || "", facebook: b.facebook || "",
    nid: b.nid || "", emergency: b.emergency || "", remarks: b.remarks || "",
    // ছবি পরে যোগ হয়েছে (2026-12-26) — শুধু ছোট JPEG data URL
    // গ্রহণ করা হয়, বড়/অন্য কিছু থাকলে বাদ (তথ্য ভারী হবে না)।
    photo: typeof b.photo === "string" &&
      b.photo.startsWith("data:image/jpeg;base64,") && b.photo.length <= 60000
      ? b.photo : "",
  }));
  if (p.version === 2) return { ...relabel(p), settings, expenses, moneyRequests, mealEntries, registrationRequests, boarders: normBoarders(p.boarders) } as AppState;
  if (p.version !== 1 || !Array.isArray(p.rooms) || !Array.isArray(p.seats)) return null;
  const roomNum = (id: string | null) => p.rooms.find((r: any) => r.id === id)?.number || "";
  const seatLabel = (id: string | null) => p.seats.find((x: any) => x.id === id)?.label || "";
  return {
    version: 2, settings,
    boarders: p.boarders.map((b: any) => ({
      id: b.id, code: b.code || "", name: b.name || "", mobile: b.mobile || "",
      facebook: b.facebook || "", nid: b.nid || "", photo: "",
      emergency: b.emergency || "", joinDate: b.joinDate || "", leaveDate: b.leaveDate || "",
      flatNumber: roomNum(b.roomId), roomName: normalizeRoomName(seatLabel(b.seatId)) || "A",
      rent: b.rent || 0, wifi: !!b.wifi, dining: !!b.dining, deposit: b.deposit || 0,
      status: b.status === "left" ? "left" : "active", remarks: b.remarks || "",
    })),
    months: p.months,
    entries: p.entries.map((e: any) => ({
      ...e, flatSnapshot: e.roomSnapshot || "", roomSnapshot: e.seatSnapshot || "",
    })),
    payments: relabel(p).payments, notices: relabel(p).notices,
    tickets: dropOrphanTickets(p.tickets, p.boarders)
      .map((t: any) => ({ ...t, locationSnapshot: t.roomNumber || "" })),
    audit: relabel(p).audit, expenses, moneyRequests, mealEntries, registrationRequests,
    boarderCounter: p.boarderCounter || 0, receiptCounter: p.receiptCounter || 0,
  };
}

/** মাসের ক্রম (বছর×১২+মাস) — শৃঙ্খল সাজানোর জন্য। */
const monthOrderOf = (m: { year: number; month: number }): number => m.year * 12 + m.month;
/** চলতি বা আগের সর্বশেষ খোলা মাস — ভবিষ্যৎ মাস আগে তৈরি থাকলেও
 *  নতুন বর্ডার/আদায় সেখানে যাবে না (recheck 2026-12-28)। */
const currentOpenMonth = (months: BillingMonth[]): BillingMonth | undefined => {
  const now = new Date();
  const cur = now.getFullYear() * 12 + (now.getMonth() + 1);
  return [...months].filter((m) => !m.locked && monthOrderOf(m) <= cur)
    .sort((a, b) => monthOrderOf(b) - monthOrderOf(a))[0];
};

const entryDueInState = (s: AppState, e: BillingEntry): number => {
  const m = s.months.find((x) => x.id === e.monthId);
  const paid = s.payments
    .filter((x) => x.monthId === e.monthId && x.boarderId === e.boarderId)
    .reduce((sum, x) => sum + x.amount, 0);
  return ledgerDue({
    previousDue: e.previousDue, runningRent: e.runningRent,
    wifiBill: e.wifiBill, mealCount: e.mealCount,
    mealRate: m ? m.mealRate : 0, diningEnabled: e.diningEnabled, paid,
  });
};

export interface ChainMismatch {
  boarderId: string; monthId: string; expected: number; actual: number;
}

/** পূর্বের বকেয়ার শৃঙ্খল মেলানো (রিচেক 2026-12-25): প্রতি বর্ডারের
 *  entry মাসের ক্রমে সাজিয়ে পরের entry-র পূর্বের বকেয়া = ঠিক আগের
 *  entry-র বর্তমান বকেয়া বসানো হয় — মাঝে মাস বাদ গেলেও বা পরে
 *  পুরনো মাস যোগ হলেও হিসাব নিজে ঠিক হয়ে যাবে। প্রথম entry-র
 *  পূর্বের বকেয়া (শুরুর বকেয়া) হাতে বসানো, তা ছোঁয়া হয় না।
 *  লক মাসের হিসাব বদলানো হয় না — অমিল থাকলে তালিকা ফেরত আসে,
 *  যাতে সতর্কতা দেখানো যায়। */
function reconcilePreviousDues(s: AppState): ChainMismatch[] {
  const mismatches: ChainMismatch[] = [];
  const monthById = new Map(s.months.map((m) => [m.id, m]));
  const byBoarder = new Map<string, BillingEntry[]>();
  for (const e of s.entries) {
    const arr = byBoarder.get(e.boarderId) || [];
    arr.push(e);
    byBoarder.set(e.boarderId, arr);
  }
  for (const entries of byBoarder.values()) {
    const sorted = [...entries].sort((a, b) =>
      monthOrderOf(monthById.get(a.monthId) || { year: 0, month: 0 }) -
      monthOrderOf(monthById.get(b.monthId) || { year: 0, month: 0 }));
    let prevDue: number | null = null;
    for (const e of sorted) {
      if (prevDue !== null && e.previousDue !== prevDue) {
        if (monthById.get(e.monthId)?.locked) {
          mismatches.push({
            boarderId: e.boarderId, monthId: e.monthId,
            expected: prevDue, actual: e.previousDue,
          });
        } else {
          e.previousDue = prevDue;
        }
      }
      prevDue = entryDueInState(s, e);
    }
  }
  return mismatches;
}

/** লক মাসে শৃঙ্খলের অমিল আছে কিনা (না বদলে শুধু যাচাই)। */
function chainMismatches(s: AppState): ChainMismatch[] {
  return reconcilePreviousDues(structuredClone(s));
}

/** দুজন একসঙ্গে বদলালে তিন-পক্ষ মিল (রিচেক 2026-12-25): শেষ
 *  সংরক্ষিত হিসাব (base) থেকে আমার বদলগুলো সর্বশেষ online হিসাবের
 *  (remote) ওপর বসানো হয় — অন্যের বদল মুছে যায় না, আমার বদলও
 *  হারায় না। একই জিনিস দুজনেই বদলে থাকলে আমারটা থাকে (সংখ্যা
 *  জানানো হয়)। মোছা: remote-এ অপরিবর্তিত থাকলেই মুছবে, অন্যে
 *  বদলে থাকলে থেকে যাবে। */
function mergeStates(
  base: AppState, local: AppState, remote: AppState
): { merged: AppState; bothChanged: number } {
  let bothChanged = 0;
  const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const mergeList = <T extends { id: string }>(b: T[], l: T[], r: T[]): T[] => {
    const baseById = new Map(b.map((x) => [x.id, x]));
    const localById = new Map(l.map((x) => [x.id, x]));
    const remoteById = new Map(r.map((x) => [x.id, x]));
    const out: T[] = [];
    for (const item of r) {
      const baseItem = baseById.get(item.id);
      const localItem = localById.get(item.id);
      if (!baseItem) { out.push(item); continue; } // অন্যের নতুন যোগ
      if (!localItem) {
        // আমি মুছেছি — অন্যে বদলে থাকলে রাখা হবে
        if (!eq(baseItem, item)) { out.push(item); bothChanged += 1; }
        continue;
      }
      const localChanged = !eq(baseItem, localItem);
      const remoteChanged = !eq(baseItem, item);
      if (localChanged && remoteChanged && !eq(localItem, item)) bothChanged += 1;
      out.push(localChanged ? localItem : item);
    }
    for (const item of l) {
      if (!remoteById.has(item.id) && !baseById.has(item.id)) out.push(item);
    }
    return out;
  };
  const settings = { ...remote.settings };
  (Object.keys(local.settings) as (keyof AppState["settings"])[]).forEach((k) => {
    if (!eq(base.settings[k], local.settings[k])) {
      if (!eq(base.settings[k], remote.settings[k]) &&
          !eq(local.settings[k], remote.settings[k])) bothChanged += 1;
      (settings as Record<string, unknown>)[k] = local.settings[k];
    }
  });
  const merged: AppState = {
    ...remote,
    settings,
    boarders: mergeList(base.boarders, local.boarders, remote.boarders),
    months: mergeList(base.months, local.months, remote.months),
    entries: mergeList(base.entries, local.entries, remote.entries),
    payments: mergeList(base.payments, local.payments, remote.payments),
    notices: mergeList(base.notices, local.notices, remote.notices),
    tickets: mergeList(base.tickets, local.tickets, remote.tickets),
    expenses: mergeList(base.expenses || [], local.expenses || [], remote.expenses || []),
    moneyRequests: mergeList(base.moneyRequests || [], local.moneyRequests || [], remote.moneyRequests || []),
    mealEntries: mergeList(base.mealEntries || [], local.mealEntries || [], remote.mealEntries || []),
    registrationRequests: mergeList(base.registrationRequests || [], local.registrationRequests || [], remote.registrationRequests || []),
    audit: mergeList(base.audit, local.audit, remote.audit)
      .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
      .slice(0, 1000),
    boarderCounter: Math.max(local.boarderCounter, remote.boarderCounter),
    receiptCounter: Math.max(local.receiptCounter, remote.receiptCounter),
  };
  reconcilePreviousDues(merged);
  return { merged, bothChanged };
}

type View = "home" | "editor" | "portal" | "register" | "guide";
type Tab = "overview" | "flats" | "ledger" | "meals" | "expenses" | "notices" | "tickets" | "audit" | "settings" | "guide";
const VIEWS: View[] = ["home", "editor", "portal", "register", "guide"];
const TABS: Tab[] = ["overview", "flats", "ledger", "meals", "expenses", "notices", "tickets", "audit", "settings", "guide"];

const inputCls =
  "w-full min-h-[48px] rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-[15px] font-medium text-slate-900 shadow-[inset_0_1px_2px_rgba(15,40,60,0.05)] outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/15 disabled:opacity-60";
const labelCls = "mb-1.5 block text-sm font-bold text-slate-700";
// Compact variant for login/portal cards so the whole card fits a laptop screen.
const inputClsCompact =
  "w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-[15px] font-medium text-slate-900 shadow-[inset_0_1px_2px_rgba(15,40,60,0.05)] outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/15 disabled:opacity-60";
const labelClsCompact = "mb-1 block text-[13px] font-bold text-slate-700";
// Mandatory ঘর খালি থাকলে লাল border (মালিকের নির্দেশ 2026-12-25)।
const inputErrClsCompact =
  "w-full min-h-[44px] rounded-xl border-2 border-red-500 bg-red-50 px-3.5 py-2 text-[15px] font-medium text-slate-900 outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-red-500 focus:bg-white focus:ring-4 focus:ring-red-500/15 disabled:opacity-60";
const btnPrimary =
  "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-teal-700 via-emerald-600 to-teal-600 px-3.5 py-2 text-[15px] font-bold text-white shadow-lg shadow-emerald-700/25 transition hover:shadow-xl hover:shadow-emerald-700/30 hover:brightness-110 active:scale-[0.98] disabled:opacity-50 disabled:shadow-none";
const btnAccent =
  "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-3.5 py-2 text-[15px] font-bold text-white shadow-lg shadow-orange-500/30 transition hover:shadow-xl hover:shadow-orange-500/35 hover:brightness-110 active:scale-[0.98] disabled:opacity-50";
const btnGhost =
  "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[15px] font-bold text-slate-700 shadow-sm transition hover:border-teal-300 hover:text-teal-800 hover:shadow active:scale-[0.98] disabled:opacity-50";
const cardCls =
  "rounded-2xl border border-white/70 bg-white/95 p-3.5 shadow-[0_10px_32px_-18px_rgba(8,47,73,0.30)] ring-1 ring-slate-900/[0.04] sm:p-5";
const tableWrapCls =
  "overflow-x-auto rounded-2xl border border-white/70 bg-white shadow-[0_12px_36px_-20px_rgba(8,47,73,0.35)] ring-1 ring-slate-900/[0.04]";
const theadCls =
  "bg-gradient-to-r from-[#0a2e4a] via-[#0b4a56] to-[#0e7c6b] text-left text-white";

/** বর্ডারের ছবি ছোট করে বানানো (মালিকের নির্দেশ 2026-12-26):
 *  মাঝখান থেকে বর্গাকার কেটে সর্বোচ্চ ২০০px JPEG — সাধারণত
 *  ১০–২৫KB, যাতে app_state/backup/Supabase free সীমা ভারী না হয়।
 *  তবু বড় হলে quality ও আকার ধাপে ধাপে কমানো হয়। */
async function fileToBoarderPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("bad-image"));
      i.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    if (!side) throw new Error("bad-image");
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    for (const size of [200, 160, 128]) {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no-canvas");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
      for (const q of [0.82, 0.72, 0.6, 0.5]) {
        const data = canvas.toDataURL("image/jpeg", q);
        if (data.length <= 40000) return data;
      }
    }
    throw new Error("too-big");
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Colourful initial avatar for a boarder (colour picked from the name).
 *  ছবি থাকলে গোল ছবি, না থাকলে নামের প্রথম অক্ষর আগের মতোই। */
const AVATAR_GRADIENTS = [
  "from-teal-500 to-emerald-600", "from-sky-500 to-blue-600",
  "from-violet-500 to-purple-600", "from-amber-500 to-orange-600",
  "from-rose-500 to-pink-600", "from-cyan-500 to-teal-600",
  "from-indigo-500 to-violet-600", "from-emerald-500 to-green-600",
];
function Avatar({ name, photo, size = "md" }: {
  name: string; photo?: string; size?: "sm" | "md" | "lg";
}) {
  const clean = (name || "?").trim();
  const initial = clean ? [...clean][0] : "?";
  let hash = 0;
  for (const ch of clean) hash = (hash * 31 + ch.codePointAt(0)!) % 997;
  const dim = size === "lg" ? "h-14 w-14 text-2xl" : size === "sm" ? "h-9 w-9 text-base" : "h-11 w-11 text-lg";
  if (photo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={photo} alt={clean ? `${clean}-এর ছবি` : "বর্ডারের ছবি"}
        className={`${dim} shrink-0 rounded-full object-cover shadow-md shadow-slate-900/15 ring-2 ring-white`} />
    );
  }
  return (
    <span aria-hidden className={`flex ${dim} shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length]} font-bold text-white shadow-md shadow-slate-900/15 ring-2 ring-white`}>
      {initial}
    </span>
  );
}

/** KPI / stat card with a colourful icon tile.
 *  টাকার অঙ্ক কখনো কাটা (truncate) যাবে না — পুরো অঙ্ক দেখা
 *  মালিকের নির্দেশ (2026-12-26, Android screenshot)। onClick
 *  থাকলে কার্ডটা বাটন: চাপ দিলে সংশ্লিষ্ট লিস্ট/পেজ খুলবে,
 *  ডানদিকে ছোট তীর চিহ্নে তা বোঝা যাবে। */
function StatCard({ icon: Icon, label, value, sub, tile, glow, onClick, className = "" }: any) {
  const inner = (
    <>
      <span aria-hidden className={`pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full ${glow} blur-2xl`} />
      <div className="relative flex items-start gap-2.5 sm:gap-3.5">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${tile} text-white shadow-lg sm:h-12 sm:w-12 sm:rounded-2xl [&_svg]:h-[18px] [&_svg]:w-[18px] sm:[&_svg]:h-[23px] sm:[&_svg]:w-[23px]`}>
          <Icon size={23} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-bold uppercase leading-tight tracking-wide text-slate-500 sm:text-[13px]">{label}</span>
          <span className="block whitespace-nowrap text-[18px] font-bold leading-tight tracking-tight text-slate-900 min-[400px]:text-[20px] sm:text-[26px]">{value}</span>
          {sub && <span className="block text-[11px] font-medium leading-tight text-slate-500 sm:text-[13px]">{sub}</span>}
        </span>
        {onClick && (
          <ChevronRight size={18} aria-hidden
            className="mt-1 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-teal-700" />
        )}
      </div>
    </>
  );
  const cls = `card-lift relative overflow-hidden rounded-2xl border border-white/70 bg-white/95 p-3 shadow-[0_10px_30px_-18px_rgba(8,47,73,0.32)] ring-1 ring-slate-900/[0.04] sm:p-4 ${className}`;
  return onClick ? (
    <button type="button" onClick={onClick} aria-label={`${label} — লিস্ট দেখুন`}
      className={`group w-full cursor-pointer text-left transition hover:ring-teal-600/30 active:scale-[0.98] ${cls}`}>
      {inner}
    </button>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/** Page heading with a gradient icon chip. */
function PageTitle({ icon: Icon, title, sub, chip = "from-teal-600 to-emerald-600" }: any) {
  return (
    <div className="flex items-start gap-2.5 sm:gap-3.5">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${chip} text-white shadow-md shadow-teal-700/25 sm:h-11 sm:w-11 [&_svg]:h-5 [&_svg]:w-5 sm:[&_svg]:h-[22px] sm:[&_svg]:w-[22px]`}>
        <Icon size={24} />
      </span>
      <div className="min-w-0">
        <h1 className="text-[20px] font-bold leading-tight tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
        {sub && <div className="mt-0.5 text-[13px] leading-snug text-slate-500 sm:text-sm">{sub}</div>}
      </div>
    </div>
  );
}

/** Friendly empty state. */
function EmptyState({ icon: Icon, title, text, children }: any) {
  return (
    <div className={`${cardCls} animate-rise py-6 text-center sm:py-8`}>
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-[18px] bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-xl shadow-emerald-600/30 sm:h-[72px] sm:w-[72px] sm:rounded-[22px] [&_svg]:h-7 [&_svg]:w-7 sm:[&_svg]:h-[34px] sm:[&_svg]:w-[34px]">
        <Icon size={34} />
      </span>
      <h2 className="mt-3 text-lg font-bold text-slate-900 sm:mt-4 sm:text-xl">{title}</h2>
      {text && <p className="mx-auto mt-1.5 max-w-md leading-relaxed text-slate-600">{text}</p>}
      {children}
    </div>
  );
}

function Field({ label, children, error, required }: {
  label: string; children: React.ReactNode; error?: string; required?: boolean;
}) {
  return (
    <label className="block">
      <span className={`${labelCls} ${error ? "text-red-700" : ""}`}>
        {label}{required && <span className="text-red-600"> *</span>}
      </span>
      {children}
      {error && (
        <span className="mt-1 flex items-center gap-1 text-sm font-bold text-red-700">
          <AlertTriangle size={14} /> {error}
        </span>
      )}
    </label>
  );
}

/** মাস সিলেক্টর (মালিকের নির্দেশ 2026-12-25): হিসাবের page-গুলোতে
 *  মাস বেছে বিগত ও সামনের মাসের হিসাবও দেখা যাবে। সিলেক্টরে
 *  বিগত ১২ মাস (চলতি মাসসহ) + সামনের ২৪ মাস সবসময় থাকবে
 *  (তথ্য থাকুক বা না থাকুক — যেমন ডিসেম্বর ২০২৬ চললে
 *  জানুয়ারি ২০২৬ থেকে ডিসেম্বর ২০২৮), তার বাইরে তথ্যে থাকা
 *  মাসগুলোও যোগ হবে। চলতি মাস খুঁজে পাওয়া সহজ রাখতে দুই
 *  দলে সাজানো: "চলতি ও সামনের মাস" (চলতি মাস সবার আগে,
 *  তারপর সামনের মাসগুলো ক্রমে) আর "বিগত মাস" (নতুন আগে)।
 *  সব page-এ একই ধাঁচের dropdown। */
interface MonthOption { value: string; label: string; group?: string }

function MonthSelect({ value, onChange, options, full }: {
  value: string; onChange: (v: string) => void;
  options: MonthOption[]; full?: boolean;
}) {
  const groups: { name: string; items: MonthOption[] }[] = [];
  for (const o of options) {
    const name = o.group || "";
    const g = groups.find((x) => x.name === name);
    if (g) g.items.push(o); else groups.push({ name, items: [o] });
  }
  const opts = groups.map((g) => {
    const items = g.items.map((o) => (
      <option key={o.value} value={o.value}>{o.label}</option>
    ));
    return g.name
      ? <optgroup key={g.name} label={g.name}>{items}</optgroup>
      : <Fragment key="plain">{items}</Fragment>;
  });
  if (full) {
    return (
      <select className={inputCls} value={value} aria-label="মাস বেছে নিন"
        onChange={(e) => onChange(e.target.value)}>
        {opts}
      </select>
    );
  }
  return (
    <label className="inline-flex min-h-[46px] w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 shadow-sm transition hover:border-teal-300 sm:w-auto">
      <CalendarDays size={17} className="shrink-0 text-teal-700" />
      <span className="text-sm font-bold text-slate-500">মাস</span>
      <select className="min-h-[44px] w-full max-w-[190px] flex-1 bg-transparent font-bold text-slate-900 outline-none sm:w-auto sm:flex-none"
        value={value} aria-label="মাস বেছে নিন"
        onChange={(e) => onChange(e.target.value)}>
        {opts}
      </select>
    </label>
  );
}

/** হিসাবের মাসগুলো নতুন থেকে পুরনো ক্রমে। */
const sortedBillingMonths = (months: BillingMonth[]): BillingMonth[] =>
  [...months].sort((a, b) => b.year - a.year || b.month - a.month);

const billingMonthOptions = (months: BillingMonth[]): MonthOption[] =>
  sortedBillingMonths(months).map((m) => ({
    value: m.id,
    label: monthLabel(m.year, m.month) + (m.locked ? " (লক)" : ""),
  }));

/** সিলেক্টরে সবসময় থাকা মাসগুলো (মালিকের নির্দেশ 2026-12-25):
 *  বিগত ১২ মাস (চলতি মাসসহ) + সামনের ২৪ মাস — যেমন
 *  ডিসেম্বর ২০২৬ চললে জানুয়ারি ২০২৬ থেকে ডিসেম্বর ২০২৮
 *  (২০২৭, ২০২৮-এর মাসগুলোও select করা যাবে)। তথ্য থাকুক বা
 *  না থাকুক, সব মাস সিলেক্টরে দেখা যাবে; খালি মাস বাছলে
 *  "{মাস বছর}-এর কোনো হিসাব নেই" বার্তা আসবে। "YYYY-MM" key। */
const selectorMonthKeys = (): string[] => {
  const now = new Date();
  const keys: string[] = [];
  for (let i = -11; i <= 24; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return keys;
};

const currentMonthKey = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
};

/** মাসের key অনুযায়ী দল: চলতি ও সামনের মাস আগে (চলতি মাস
 *  সবার আগে, সামনেরগুলো ক্রমে), তারপর বিগত মাস নতুন আগে। */
const monthGroupOf = (key: string): string =>
  key >= currentMonthKey() ? "চলতি ও সামনের মাস" : "বিগত মাস";

const sortMonthKeysForSelector = (keys: string[]): string[] => {
  const cur = currentMonthKey();
  const ahead = keys.filter((k) => k >= cur).sort();
  const past = keys.filter((k) => k < cur).sort().reverse();
  return [...ahead, ...past];
};

const monthKeyOf = (year: number, month: number): string =>
  `${year}-${String(month).padStart(2, "0")}`;

/** দেখার page-গুলোর (বর্ডার তালিকা, ফ্ল্যাট/রুম) মাস সিলেক্টর:
 *  হিসাবের তথ্যে থাকা মাসগুলো + বিগত ১২ ও সামনের ২৪ মাস।
 *  তথ্যে না থাকা মাসের value "cal:YYYY-MM" — বাছলে "{মাস}-এর
 *  কোনো হিসাব নেই" বার্তা আসবে, page ভাঙবে না। তথ্যে এর বাইরের
 *  মাস থাকলে সেগুলোও থাকবে। */
const billingViewMonthOptions = (months: BillingMonth[]): MonthOption[] => {
  const byKey = new Map<string, MonthOption[]>();
  for (const m of sortedBillingMonths(months)) {
    const k = monthKeyOf(m.year, m.month);
    const arr = byKey.get(k) || [];
    arr.push({
      value: m.id, group: monthGroupOf(k),
      label: monthLabel(m.year, m.month) + (m.locked ? " (লক)" : "") +
        (k === currentMonthKey() ? " (চলতি মাস)" : ""),
    });
    byKey.set(k, arr);
  }
  for (const k of selectorMonthKeys()) {
    if (!byKey.has(k)) {
      byKey.set(k, [{
        value: `cal:${k}`, group: monthGroupOf(k),
        label: calMonthLabel(k) + (k === currentMonthKey() ? " (চলতি মাস)" : ""),
      }]);
    }
  }
  return sortMonthKeysForSelector([...byKey.keys()])
    .flatMap((k) => byKey.get(k)!);
};

/** তারিখ থেকে "YYYY-MM" — স্থানীয় তারিখ অনুযায়ী, যাতে মাসের
 *  প্রথম/শেষ দিনের লেখা ভুল মাসে না যায়। */
const calMonthKey = (iso: string): string => {
  if (!iso) return "";
  if (iso.length <= 10) return iso.slice(0, 7);
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

const calMonthLabel = (key: string): string =>
  monthLabel(Number(key.slice(0, 4)), Number(key.slice(5, 7)));

/** চিঠি বক্স/নোটিশ/Admin Log-এর মাসের তালিকা: বিগত ১২ ও সামনের
 *  ২৪ মাস সবসময় + তথ্যে থাকা বাকি মাস; সবার আগে "সব মাস",
 *  তারপর চলতি ও সামনের মাস, শেষে বিগত মাস। */
const calendarMonthOptions = (dates: string[]): MonthOption[] => {
  const keys = new Set<string>(selectorMonthKeys());
  for (const d of dates) {
    const k = calMonthKey(d);
    if (/^\d{4}-\d{2}$/.test(k)) keys.add(k);
  }
  return [
    { value: "all", label: "সব মাস" },
    ...sortMonthKeysForSelector([...keys]).map((k) => ({
      value: k, group: monthGroupOf(k),
      label: calMonthLabel(k) + (k === currentMonthKey() ? " (চলতি মাস)" : ""),
    })),
  ];
};

/** খোলা modal-গুলোর স্তূপ — Esc চাপলে শুধু সবচেয়ে ওপরেরটাই বন্ধ হবে। */
const modalStack: symbol[] = [];

function Modal({ title, onClose, children, wide }: {
  title: string; onClose: () => void; children: React.ReactNode; wide?: boolean;
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const id = Symbol("modal");
    modalStack.push(id);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && modalStack[modalStack.length - 1] === id) {
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      const i = modalStack.indexOf(id);
      if (i >= 0) modalStack.splice(i, 1);
    };
  }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex items-end justify-center bg-[#06202e]/60 p-0 backdrop-blur-[3px] sm:items-center sm:p-4">
      <div className={`animate-pop max-h-[96dvh] w-full overflow-y-auto rounded-t-[26px] bg-[#fbfdfd] shadow-2xl ring-1 ring-white/40 sm:rounded-[26px] ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}>
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-gradient-to-r from-[#0a2e4a] via-[#0b4a56] to-[#0e7c6b] px-5 py-2.5 text-white sm:px-6">
          <h3 className="min-w-0 truncate text-[17px] font-bold">{title}</h3>
          <button onClick={onClose} aria-label="বন্ধ করুন" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15 transition hover:bg-white/30 active:scale-95">
            <X size={19} />
          </button>
        </div>
        <div className="p-4 sm:p-5">{children}</div>
      </div>
    </div>
  );
}

export default function Page() {
  const [state, setState] = useState<AppState>(initialState);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<View>("home");
  const [actor, setActor] = useState<Actor | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  // Refresh-এ আগের page ফিরিয়ে আনা (মালিকের নির্দেশ 2026-12-30):
  // view/tab localStorage-এ মনে থাকে, refresh-এর পর login session
  // ফিরে এলেই সেই page-ই খোলে — প্রথম page-এ নিয়ে যায় না।
  // Logout-এ মনে রাখা view মুছে যায় (cloudLogout/portal logout)।
  const [viewRestored, setViewRestored] = useState(false);
  const viewSaveSuppressRef = useRef(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(VIEW_KEY) || "null");
      if (saved && VIEWS.includes(saved.view)) setView(saved.view);
      if (saved && TABS.includes(saved.tab)) setTab(saved.tab);
    } catch { /* ভাঙা মান থাকলে প্রথম page-ই খুলবে */ }
    setViewRestored(true);
  }, []);
  useEffect(() => {
    if (!viewRestored) return;
    if (viewSaveSuppressRef.current) {
      viewSaveSuppressRef.current = false;
      return;
    }
    try { localStorage.setItem(VIEW_KEY, JSON.stringify({ view, tab })); } catch { /* ignore */ }
  }, [view, tab, viewRestored]);
  const clearSavedView = () => {
    viewSaveSuppressRef.current = true;
    try { localStorage.removeItem(VIEW_KEY); } catch { /* ignore */ }
  };
  // Android/mobile three-bar menu (মালিকের নির্দেশ 2026-12-26):
  // phone-এ tab bar-এর বদলে drawer + নিচে bottom navigation।
  const [menuOpen, setMenuOpen] = useState(false);
  const [regDoneName, setRegDoneName] = useState<string | null>(null);
  // Page/tab বদলালে সবসময় ওপর থেকে খুলবে (guideline মাঝখান
  // থেকে খোলার bug, browser test 2026-12-28)।
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view, tab]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [menuOpen]);
  const [toast, setToast] = useState("");
  const [monthId, setMonthId] = useState<string>("");
  // Admin Log-এর মাস ছাঁকনি ("all" = সব মাস)
  const [auditMonth, setAuditMonth] = useState<string>("all");
  const [portalBoarderId, setPortalBoarderId] = useState<string | null>(null);
  const [storageBlocked, setStorageBlocked] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ----- Cloud (Supabase) mode -----
  const [editorProfile, setEditorProfile] = useState<EditorProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(!CLOUD_MODE);
  const [cloudStatus, setCloudStatus] = useState<
    "idle" | "loading" | "ready" | "saving" | "error" | "conflict" | "migration"
  >("idle");
  const [cloudError, setCloudError] = useState("");
  // Arrived via a password-reset / invite email link → set a new password
  // first. This is also how the very first Admin sets their password when
  // their account was created by an invite from the Supabase dashboard.
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const cloudVersionRef = useRef(0);
  const lastSavedRef = useRef("");
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localStateRef = useRef<AppState | null>(null);
  const [publicSettings, setPublicSettings] = useState<PublicSettings | null>(null);
  const [portalCloudState, setPortalCloudState] = useState<AppState | null>(null);
  const portalCredsRef = useRef<{ username: string; pin: string } | null>(null);
  const cloudLoadedForRef = useRef("");
  const [syncError, setSyncError] = useState("");
  // একসঙ্গে বদল / internet না থাকা (রিচেক 2026-12-25): সীমিত
  // চেষ্টা, তারপর থেমে বার্তা + backup download-এর সুযোগ।
  const [syncConflict, setSyncConflict] = useState("");
  const [retryNonce, setRetryNonce] = useState(0);
  const saveInFlightRef = useRef(false);
  const saveAttemptsRef = useRef<{ json: string; count: number }>({ json: "", count: 0 });
  // Logout-এর পর browser-এ হিসাব আবার লেখা বন্ধ রাখার পতাকা
  const localClearedRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  // Auto মিল জমা দিনে একবার (Admin খুললেই আজ পর্যন্ত জমে যাবে)
  const autoMealAccruedRef = useRef("");

  // রশিদে "গ্রহণ করেছেন" আর Admin Log-এ ভূমিকার নাম নয়, login করা
  // ব্যক্তির আসল নাম আসবে — allowlist-এ বসানো নাম, না থাকলে
  // email-এর আগের অংশ। Local mode-এ profile নেই, তখন ভূমিকার নামই।
  const actorName =
    editorProfile?.name?.trim() ||
    editorProfile?.email?.split("@")[0] ||
    actor || "—";

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const migrated = migrateState(JSON.parse(raw));
        if (migrated) {
          reconcilePreviousDues(migrated);
          localStateRef.current = migrated;
          setState(migrated);
        } else {
          // Never silently overwrite unreadable data with the zero state.
          localStorage.setItem(STORAGE_KEY + "-unreadable-copy", raw);
          setStorageBlocked(true);
        }
      }
    } catch {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) localStorage.setItem(STORAGE_KEY + "-unreadable-copy", raw);
      } catch { /* ignore */ }
      setStorageBlocked(true);
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded || storageBlocked) return;
    // Logout-এর পর মুছে ফেলা হিসাব আবার browser-এ লেখা হবে না।
    if (CLOUD_MODE && localClearedRef.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      showToast("ব্রাউজারের জায়গা শেষ — এখনই সেটিংস থেকে ব্যাকআপ ডাউনলোড করুন।");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, loaded, storageBlocked]);

  useEffect(() => {
    if (!monthId && state.months.length) {
      const sorted = [...state.months].sort((a, b) => b.year - a.year || b.month - a.month);
      setMonthId(sorted[0].id);
    }
  }, [state.months, monthId]);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4200);
  };

  /** Apply a state change and record it in the audit log. */
  const commit = (
    updater: (s: AppState) => AppState,
    audit?: { summary: string; oldValue?: string; newValue?: string; actorName?: string }
  ) => {
    setState((s) => {
      const next = updater(structuredClone(s));
      // পূর্বের বকেয়ার শৃঙ্খল প্রতিবার মিলিয়ে নেওয়া হয় — মাঝে মাস
      // বাদ গেলে বা পুরনো মাস পরে যোগ হলেও হিসাব ভুল থাকবে না।
      reconcilePreviousDues(next);
      if (audit) {
        const entry: AuditEntry = {
          id: uid(), at: new Date().toISOString(),
          actor: audit.actorName || actorName,
          summary: audit.summary,
          oldValue: audit.oldValue || "", newValue: audit.newValue || "",
        };
        next.audit = [entry, ...next.audit].slice(0, 1000);
      }
      return next;
    });
  };


  // Auto মিল (মালিকের নির্দেশ 2026-12-30): Admin/Moderator খুললেই
  // আজ পর্যন্ত প্রতিদিনের দুপুর+রাত মিল হিসাবে জমে যাবে — বর্ডারকে
  // প্রতিদিন মিল দিতে হবে না, শুধু বন্ধ করলেই হবে। দিনে একবারই
  // চলে; জমা নিজেই idempotent, দুইবার চললেও দ্বিগুণ যোগ হবে না।
  useEffect(() => {
    if (!actor || !loaded) return;
    if (CLOUD_MODE && cloudStatus !== "ready") return;
    const today = todayISO();
    if (autoMealAccruedRef.current === today) return;
    const probe = structuredClone(stateRef.current);
    if (!accrueAutoMeals(probe, today)) {
      autoMealAccruedRef.current = today;
      return;
    }
    autoMealAccruedRef.current = today;
    commit((st) => { accrueAutoMeals(st, today); return st; }, {
      summary: `Auto মিল জমা হয়েছে — ${fmtDate(today)} পর্যন্ত দুপুর+রাত মিল হিসাবে যোগ`,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actor, loaded, cloudStatus, state]);

  // ---------- Cloud sync (Supabase) ----------
  const localHasData = () => {
    const l = localStateRef.current;
    return Boolean(l && (l.boarders.length || l.payments.length || l.notices.length ||
      l.settings.address || l.settings.phone || l.settings.pin));
  };

  const loadCloud = async () => {
    setCloudStatus("loading"); setCloudError("");
    try {
      const row = await fetchCloudState();
      cloudVersionRef.current = row.version;
      if (row.data) {
        const migrated = migrateState(row.data);
        if (!migrated) {
          setCloudStatus("error");
          setCloudError("অনলাইনের হিসাব পড়া যাচ্ছে না। কিছু বদলানো হয়নি — আবার চেষ্টা করুন বা ব্যাকআপ থেকে ফিরিয়ে আনুন।");
          return;
        }
        migrated.settings.pin = "";
        lastSavedRef.current = JSON.stringify(stateForCloud(migrated));
        reconcilePreviousDues(migrated);
        localClearedRef.current = false;
        saveAttemptsRef.current = { json: "", count: 0 };
        setSyncConflict("");
        setState(migrated);
        setCloudStatus("ready");
      } else {
        // Online হিসাব এখনো তোলা হয়নি — migration ধাপ দেখানো হবে,
        // খালি হিসাব দিয়ে কিছু overwrite করা হবে না।
        setCloudStatus("migration");
      }
    } catch {
      setCloudStatus("error");
      setCloudError("অনলাইন হিসাব লোড করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন। খালি হিসাব দেখানো হচ্ছে না, যাতে আসল হিসাব মুছে না যায়।");
    }
  };

  const finishMigration = async (useLocal: boolean) => {
    const source = useLocal && localStateRef.current
      ? structuredClone(localStateRef.current) : initialState();
    const localPin = source.settings.pin;
    source.settings.pin = "";
    source.settings.pinSet = Boolean(localPin || source.settings.pinSet);
    source.audit = [{
      id: uid(), at: new Date().toISOString(), actor: actorName === "—" ? "Admin" : actorName,
      summary: useLocal
        ? "এই ব্রাউজারের হিসাব অনলাইনে তোলা হয়েছে"
        : "অনলাইনে শূন্য থেকে হিসাব শুরু হয়েছে",
      oldValue: "", newValue: "",
    }, ...source.audit].slice(0, 1000);
    reconcilePreviousDues(source);
    setCloudStatus("loading");
    try {
      const res = await saveCloudState(source, cloudVersionRef.current);
      if (!res.ok) { setCloudStatus("conflict"); return; }
      cloudVersionRef.current = res.version;
      if (localPin) await setPortalPin(localPin);
      localClearedRef.current = false;
      setState(source);
      lastSavedRef.current = JSON.stringify(stateForCloud(source));
      setCloudStatus("ready");
      showToast("হিসাব অনলাইনে উঠে গেছে — এখন সব Admin/Moderator একই হিসাব দেখবেন।");
    } catch {
      setCloudStatus("migration");
      showToast("অনলাইনে তোলা যায়নি। আবার চেষ্টা করুন — এই ব্রাউজারের হিসাব আগের মতোই আছে।");
    }
  };

  // Public তথ্য (login ছাড়াই, সীমিত RPC দিয়ে)। বর্ডারদের নামের তালিকা
  // আর প্রকাশ হয় না — portal-এ username + common PIN দিয়ে ঢুকতে হয়।
  useEffect(() => {
    if (!CLOUD_MODE) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const load = (attempt: number) => {
      fetchPublicSettings()
        .then((v) => { if (alive && v) setPublicSettings(v); })
        .catch(() => {
          // ব্যর্থ হলেও portal/registration বন্ধ হবে না (PIN যাচাই
          // database-ই করে) — একটু পরে নিজে আবার চেষ্টা হবে।
          if (alive && attempt < 3) {
            timer = setTimeout(() => load(attempt + 1), 4000 * (attempt + 1));
          }
        });
    };
    load(0);
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, [view]);

  // Auth session → editor profile → হিসাব load
  useEffect(() => {
    if (!CLOUD_MODE) return;
    let alive = true;
    const handleSession = async (hasSession: boolean) => {
      if (!alive) return;
      if (!hasSession) {
        setEditorProfile(null); setActor(null); setCloudStatus("idle");
        setAuthChecked(true);
        return;
      }
      try {
        const profile = await fetchEditorProfile();
        if (!alive) return;
        setAuthChecked(true);
        if (!profile) {
          setEditorProfile(null); setActor(null);
          setCloudError("এই email Admin/Moderator তালিকায় নেই। কোনো Admin-কে বলুন আপনার email তালিকায় যোগ করতে।");
          return;
        }
        setEditorProfile(profile);
        setActor(profile.role);
        // Token refresh-এ আবার load নয় — সংরক্ষণ না হওয়া বদল হারিয়ে যেত।
        if (cloudLoadedForRef.current !== profile.email) {
          cloudLoadedForRef.current = profile.email;
          await loadCloud();
        }
      } catch {
        if (!alive) return;
        setAuthChecked(true);
        setCloudError("Login যাচাই করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।");
      }
    };
    // Reset/invite links land here with type=recovery|invite in the hash.
    // Expired/used links land with error params instead — still show the
    // set-password screen so the person can request a fresh link.
    if (/type=(recovery|invite)/.test(window.location.hash) ||
        /[#?&]error(_code|_description)?=/.test(window.location.hash + window.location.search)) {
      setPasswordRecovery(true);
    }
    supabase().auth.getSession().then(({ data }) => handleSession(Boolean(data.session)));
    const { data: sub } = supabase().auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") setPasswordRecovery(true);
      handleSession(Boolean(session));
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** নিজের (সংরক্ষণ না হওয়া) বদলসহ পুরো হিসাবের backup file
   *  download — একসঙ্গে বদল বা internet সমস্যায় বদল হারানো ঠেকাতে। */
  const downloadStateBackup = (st: AppState, label: string) => {
    const blob = new Blob([JSON.stringify(stateForCloud(st), null, 2)],
      { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `smart-bachelor-home-${label}-${todayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast("Backup file download হয়েছে — নিরাপদ জায়গায় রাখুন, দরকার হলে সেটিংস থেকে ফিরিয়ে আনা যাবে।");
  };

  /** একসঙ্গে বদল হলে: সর্বশেষ online হিসাব এনে আমার বদল তার ওপর
   *  মিলিয়ে (merge) আবার সংরক্ষণ। না পারলে বদল এই page-এই থাকবে,
   *  banner থেকে backup download / আবার চেষ্টা করা যাবে। */
  const mergeAndSave = async (local: AppState): Promise<boolean> => {
    try {
      const row = await fetchCloudState();
      if (!row.data) return false;
      const remote = migrateState(row.data);
      if (!remote) return false;
      remote.settings.pin = "";
      let base: AppState;
      try {
        base = migrateState(JSON.parse(lastSavedRef.current)) || remote;
      } catch { base = remote; }
      let { merged, bothChanged } = mergeStates(base, local, remote);
      // Merge চলার সময় ব্যবহারকারী আরও বদলে থাকলে সেই বদলও
      // মিলিয়ে নেওয়া হয় — মাঝপথের বদল হারাবে না।
      const current = stateRef.current;
      if (JSON.stringify(stateForCloud(current)) !==
          JSON.stringify(stateForCloud(local))) {
        const again = mergeStates(local, current, merged);
        merged = again.merged;
        bothChanged += again.bothChanged;
      }
      const res = await saveCloudState(merged, row.version);
      if (!res.ok) return false;
      cloudVersionRef.current = res.version;
      lastSavedRef.current = JSON.stringify(stateForCloud(merged));
      saveAttemptsRef.current = { json: "", count: 0 };
      setSyncConflict("");
      setSyncError("");
      setState(merged);
      setCloudStatus("ready");
      showToast(bothChanged > 0
        ? `অন্য Admin/Moderator-ও বদলেছিলেন — দুজনের বদল মিলিয়ে সংরক্ষণ হয়েছে। একই জায়গায় ${bnNum(bothChanged)}টি বদলে আপনারটাই রাখা হয়েছে, Admin Log দেখে নিন।`
        : "অন্য Admin/Moderator-ও বদলেছিলেন — দুজনের বদল মিলিয়ে সংরক্ষণ হয়েছে, কারো বদল হারায়নি।");
      return true;
    } catch {
      return false;
    }
  };

  // হিসাব বদলালে online-এ সংরক্ষণ (debounce + version check)।
  // Internet না থাকলে সর্বোচ্চ ৩ বার চেষ্টা, তারপর থেমে বার্তা —
  // অনন্ত retry loop নয় (রিচেক 2026-12-25)।
  useEffect(() => {
    if (!CLOUD_MODE || !actor || cloudStatus !== "ready") return;
    if (saveInFlightRef.current) return;
    const json = JSON.stringify(stateForCloud(state));
    if (json === lastSavedRef.current) return;
    if (saveAttemptsRef.current.json !== json) {
      saveAttemptsRef.current = { json, count: 0 };
    }
    if (saveAttemptsRef.current.count >= 3) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const attempt = saveAttemptsRef.current.count;
    saveTimerRef.current = setTimeout(async () => {
      if (saveInFlightRef.current) return;
      saveInFlightRef.current = true;
      setCloudStatus("saving");
      try {
        const res = await saveCloudState(state, cloudVersionRef.current);
        if (!res.ok) {
          // অন্যে আগে সংরক্ষণ করেছেন — আমার বদল মিলিয়ে আবার চেষ্টা
          const merged = await mergeAndSave(state);
          if (!merged) {
            setSyncConflict(
              "অন্য Admin/Moderator হিসাব বদলে ফেলেছেন, আর আপনার বদল এখনো মেলানো যায়নি। " +
              "আপনার বদল এই page-এই আছে — হারায়নি। নিচের বাটনে আবার মিলিয়ে সংরক্ষণ করুন, " +
              "অথবা backup download করে রাখুন। এই page বন্ধ করবেন না।");
            setCloudStatus("ready");
          }
          return;
        }
        cloudVersionRef.current = res.version;
        lastSavedRef.current = json;
        saveAttemptsRef.current = { json: "", count: 0 };
        setSyncError("");
        setSyncConflict("");
        setCloudStatus("ready");
      } catch {
        saveAttemptsRef.current = { json, count: attempt + 1 };
        if (attempt + 1 < 3) {
          setSyncError(
            `অনলাইনে সংরক্ষণ করা যায়নি (চেষ্টা ${bnNum(attempt + 1)}/${bnNum(3)})। ` +
            "ইন্টারনেট ঠিক হলে নিজে থেকে আবার চেষ্টা হবে — ততক্ষণ এই page বন্ধ করবেন না।");
          setCloudStatus("ready");
          setTimeout(() => setRetryNonce((n) => n + 1), attempt === 0 ? 3000 : 8000);
        } else {
          setSyncError(
            "অনলাইনে সংরক্ষণ করা যায়নি — ৩ বার চেষ্টা করা হয়েছে। আপনার বদল এই page-এই আছে। " +
            "ইন্টারনেট ঠিক করে “আবার সংরক্ষণ করুন” চাপুন, অথবা backup download করে রাখুন। এই page বন্ধ করবেন না।");
          setCloudStatus("ready");
        }
      } finally {
        saveInFlightRef.current = false;
      }
    }, attempt === 0 ? 800 : 200);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, actor, cloudStatus, retryNonce]);

  const cloudLogout = async () => {
    // সংরক্ষণ না হওয়া বদল থাকলে সতর্ক করে তবেই logout
    if (CLOUD_MODE && actor && (syncConflict || syncError) &&
        !confirm("আপনার কিছু বদল এখনো অনলাইনে সংরক্ষণ হয়নি। Logout করলে সেই বদল হারিয়ে যাবে। তবু logout করবেন?")) {
      return;
    }
    if (CLOUD_MODE) { try { await supabase().auth.signOut(); } catch { /* ignore */ } }
    if (CLOUD_MODE) {
      // অন্যের device-এ হিসাব রয়ে না যায় (রিচেক 2026-12-25):
      // browser-এর হিসাব মুছে ফেলা হয়; আসল হিসাব online-এই থাকে,
      // পরের login-এ সেখান থেকে আসবে। Local mode-এ তথ্য browser-এই
      // থাকে বলে সেখানে কিছু মোছা হয় না।
      localClearedRef.current = true;
      try {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(STORAGE_KEY + "-unreadable-copy");
      } catch { /* ignore */ }
      localStateRef.current = null;
      lastSavedRef.current = "";
      cloudVersionRef.current = 0;
      saveAttemptsRef.current = { json: "", count: 0 };
      setState(initialState());
      setMonthId("");
      setPortalBoarderId(null);
      setPortalCloudState(null);
      portalCredsRef.current = null;
    }
    setActor(null); setEditorProfile(null); setCloudStatus("idle");
    cloudLoadedForRef.current = ""; setSyncError(""); setSyncConflict("");
    // Logout-এ মনে রাখা page মুছে যাবে — পরের বার প্রথম page-ই খুলবে।
    clearSavedView();
    setTab("overview");
    setView("home");
  };

  const month: BillingMonth | undefined =
    state.months.find((m) => m.id === monthId) || state.months[0];
  const activeBoarders = state.boarders.filter((b) => b.status === "active");
  const boarderById = (id: string | null) => state.boarders.find((b) => b.id === id);
  /** Floor (countdown) → flat → room (A/B/C) → boarders, derived from
   *  each boarder's flat number + room name. */
  const arrangement = useMemo(() => arrangeBoarders(activeBoarders), [state.boarders]);
  const flatNumbers = useMemo(
    () => [...new Set(activeBoarders.map((b) => b.flatNumber).filter(Boolean))]
      .sort((a, b) => floorOf(b) - floorOf(a) || a.localeCompare(b, undefined, { numeric: true })),
    [state.boarders]);

  const paidOf = (entry: BillingEntry) =>
    state.payments
      .filter((p) => p.monthId === entry.monthId && p.boarderId === entry.boarderId)
      .reduce((sum, p) => sum + p.amount, 0);
  const diningOf = (entry: BillingEntry) => {
    const m = state.months.find((x) => x.id === entry.monthId);
    return diningCharge(entry.mealCount, m ? m.mealRate : 0, entry.diningEnabled);
  };
  const dueOf = (entry: BillingEntry) => {
    const m = state.months.find((x) => x.id === entry.monthId);
    return ledgerDue({
      previousDue: entry.previousDue, runningRent: entry.runningRent,
      wifiBill: entry.wifiBill, mealCount: entry.mealCount,
      mealRate: m ? m.mealRate : 0, diningEnabled: entry.diningEnabled,
      paid: paidOf(entry),
    });
  };

  /** Ensure every active boarder has a ledger entry for the given month. */
  const ensureEntries = (s: AppState, m: BillingMonth): AppState => {
    for (const b of s.boarders.filter((x) => x.status === "active")) {
      // যোগদানের আগের মাসে entry নয় — হাতে বিগত মাস যোগ করলে
      // তখনো যোগ না দেওয়া বর্ডার ওই মাসে ঢুকবেন না।
      const joinMatch = /^(\d{4})-(\d{2})/.exec(b.joinDate || "");
      if (joinMatch &&
          Number(joinMatch[1]) * 12 + Number(joinMatch[2]) > monthOrderOf(m)) {
        continue;
      }
      if (s.entries.some((e) => e.monthId === m.id && e.boarderId === b.id)) continue;
      // পূর্বের বকেয়া ঠিক আগের মাস থেকে নয়, সবচেয়ে কাছের আগের
      // entry থেকে — মাঝে মাস বাদ গেলেও শৃঙ্খল ভাঙবে না।
      const monthById = new Map(s.months.map((x) => [x.id, x]));
      const prevEntry = s.entries
        .filter((e) => e.boarderId === b.id &&
          monthById.has(e.monthId) &&
          monthOrderOf(monthById.get(e.monthId)!) < monthOrderOf(m))
        .sort((a, b2) =>
          monthOrderOf(monthById.get(b2.monthId)!) -
          monthOrderOf(monthById.get(a.monthId)!))[0];
      const previousDue = prevEntry ? entryDueInState(s, prevEntry) : 0;
      s.entries.push({
        id: uid(), monthId: m.id, boarderId: b.id,
        flatSnapshot: b.flatNumber, roomSnapshot: b.roomName,
        previousDue, runningRent: b.rent,
        wifiBill: b.wifi ? m.wifiAmount : 0,
        // মাস শুরুর আগেই পোর্টালে মিল জমা পড়ে থাকলে মোটটা বসবে
        mealCount: portalMealTotal(s, b.id, m.year, m.month),
        diningEnabled: b.dining,
        remarks: "",
        signature: "", signerRole: "", signedAt: "",
      });
      // মোটে ধরা দিনগুলো হিসাবে যোগ হয়ে গেল — পরে auto জমায়
      // আবার যোগ হবে না।
      for (const x of s.mealEntries || []) {
        if (x.boarderId === b.id && x.date <= todayISO() &&
            x.date.startsWith(`${m.year}-${String(m.month).padStart(2, "0")}-`)) {
          x.accrued = true;
        }
      }
    }
    // Auto মিল (দুপুর+রাত) আজ পর্যন্ত হিসাবে জমা — নতুন বর্ডার/
    // নতুন মাসের ক্ষেত্রেও সঙ্গে সঙ্গে মিলে যাবে।
    accrueAutoMeals(s, todayISO());
    return s;
  };

  /** আগে তৈরি মাসে গেলে নতুন বর্ডারদের entry তৈরি করে দেওয়া —
   *  মাস আগে বানানো থাকলে পরে যোগ হওয়া বর্ডার যেন বাদ না পড়েন।
   *  লক মাসে কিছু যোগ হয় না; entry সবার থাকলে state ছোঁয়া হয় না। */
  const ensureMonthEntries = (m: BillingMonth | undefined) => {
    if (!m || m.locked) return;
    const missing = state.boarders.some((b) => b.status === "active" &&
      !state.entries.some((e) => e.monthId === m.id && e.boarderId === b.id));
    if (missing) commit((s) => ensureEntries(s, m));
  };

  // ---------- Boarder actions (the one main add option) ----------
  const [boarderModal, setBoarderModal] = useState<Boarder | "new" | null>(null);
  const [detailBoarderId, setDetailBoarderId] = useState<string | null>(null);

  const saveBoarder = (b: Boarder) => {
    const existing = state.boarders.find((x) => x.id === b.id);
    // ভাড়া বদলালে শুধু চলতি/সর্বশেষ মাসের entry বদলাবে —
    // পুরনো মাসের হিসাব বদলাবে না, আগের মাস খোলা থাকলেও নয়
    // (রিচেক 2026-12-25, 2026-12-30)। সর্বশেষ মাস লক থাকলে
    // আগের খোলা মাসেও বদল যাবে না — নতুন ভাড়া পরের মাস
    // থেকে আসবে।
    const nowForRent = new Date();
    const curOrderForRent = nowForRent.getFullYear() * 12 + (nowForRent.getMonth() + 1);
    const latestMonth = [...state.months]
      .filter((m) => monthOrderOf(m) <= curOrderForRent)
      .sort((a, b) => monthOrderOf(b) - monthOrderOf(a))[0];
    const latestOpenMonth = latestMonth && !latestMonth.locked ? latestMonth : undefined;
    const rentChanged = Boolean(existing && existing.rent !== b.rent);
    // Auto মিল যোগ/ডাইনিং চালুর দিন থেকে জমবে — আগের দিনের
    // মিল হঠাৎ হিসাবে ঢুকবে না।
    if (!existing || (!existing.dining && b.dining)) {
      b.mealAutoFrom = todayISO();
    } else if (!b.mealAutoFrom) {
      b.mealAutoFrom = existing.mealAutoFrom;
    }
    commit((s) => {
      if (!existing) {
        s.boarderCounter += 1;
        b.code = `SBH-${String(s.boarderCounter).padStart(4, "0")}`;
        s.boarders.push(b);
      } else {
        s.boarders = s.boarders.map((x) => (x.id === b.id ? b : x));
      }
      if (latestOpenMonth && b.status === "active") {
        s = ensureEntries(s, latestOpenMonth);
        s.entries = s.entries.map((e) => {
          if (e.monthId !== latestOpenMonth.id || e.boarderId !== b.id) return e;
          if (!existing) return { ...e, runningRent: b.rent,
            wifiBill: b.wifi ? latestOpenMonth.wifiAmount : 0,
            diningEnabled: b.dining,
            flatSnapshot: b.flatNumber, roomSnapshot: b.roomName };
          // শুধু বদলানো field-ই entry-তে যাবে — হাতে বসানো
          // Wi-Fi অঙ্ক/ডাইনিং সিদ্ধান্ত মুছবে না (recheck 2026-12-28)
          return { ...e,
            runningRent: existing.rent !== b.rent ? b.rent : e.runningRent,
            wifiBill: existing.wifi !== b.wifi
              ? (b.wifi ? latestOpenMonth.wifiAmount : 0) : e.wifiBill,
            diningEnabled: existing.dining !== b.dining ? b.dining : e.diningEnabled,
            flatSnapshot: existing.flatNumber !== b.flatNumber ? b.flatNumber : e.flatSnapshot,
            roomSnapshot: existing.roomName !== b.roomName ? b.roomName : e.roomSnapshot };
        });
      }
      return s;
    }, {
      summary: existing ? `বর্ডার ${b.name} হালনাগাদ` : `নতুন বর্ডার ${b.name} যোগ`,
      oldValue: existing
        ? `ফ্ল্যাট ${existing.flatNumber} · রুম ${existing.roomName} · ভাড়া ${money(existing.rent)}` : "",
      newValue: `ফ্ল্যাট ${b.flatNumber} · রুম ${b.roomName} · ভাড়া ${money(b.rent)}`,
    });
    setBoarderModal(null);
    showToast(existing
      ? rentChanged && !latestOpenMonth
        ? "বর্ডারের তথ্য হালনাগাদ হয়েছে। সর্বশেষ মাস লক থাকায় নতুন ভাড়া পরের মাস থেকে আসবে — আগের মাসের হিসাব বদলায়নি।"
        : rentChanged && latestOpenMonth
          ? `বর্ডারের তথ্য হালনাগাদ হয়েছে। নতুন ভাড়া শুধু ${monthLabel(latestOpenMonth.year, latestOpenMonth.month)} মাসের হিসাবে বসেছে — পুরনো মাস বদলায়নি।`
          : "বর্ডারের তথ্য হালনাগাদ হয়েছে।"
      : `নতুন বর্ডার যোগ হয়েছে — ${floorLabel(floorOf(b.flatNumber))}, ফ্ল্যাট ${b.flatNumber}, রুম ${b.roomName}।`);
  };

  const checkoutBoarder = (b: Boarder) => {
    const monthById = new Map(state.months.map((m) => [m.id, m]));
    const myEntries = state.entries
      .filter((e) => e.boarderId === b.id && monthById.has(e.monthId))
      .sort((a, b2) =>
        monthOrderOf(monthById.get(b2.monthId)!) -
        monthOrderOf(monthById.get(a.monthId)!));
    const nowD = new Date();
    const curOrder = nowD.getFullYear() * 12 + (nowD.getMonth() + 1);
    const applicable = myEntries.find((e) =>
      monthOrderOf(monthById.get(e.monthId)!) <= curOrder) || myEntries[0];
    const latest = applicable ? dueOf(applicable) : 0;
    const warn = latest > 0
      ? `\nসতর্কতা: ${b.name}-এর বর্তমান বকেয়া ${money(latest)} বাকি আছে।`
      : latest < 0 ? `\n${b.name}-এর অগ্রিম ${money(latest)} ফেরত দেওয়ার কথা মনে রাখুন।` : "";
    if (!confirm(`${b.name} চেক-আউট করবেন? পুরোনো হিসাব থেকে যাবে।${warn}`)) return;
    commit((s) => {
      s.boarders = s.boarders.map((x) =>
        x.id === b.id ? { ...x, status: "left" as const, leaveDate: todayISO() } : x);
      // ভবিষ্যৎ মাসের entry সরিয়ে দেওয়া — বিদায়ী বর্ডার পরের
      // মাসের ledger/KPI-তে থাকবেন না (recheck 2026-12-28)
      const mById = new Map(s.months.map((m) => [m.id, m]));
      s.entries = s.entries.filter((e) => !(e.boarderId === b.id &&
        mById.has(e.monthId) && monthOrderOf(mById.get(e.monthId)!) > curOrder &&
        !mById.get(e.monthId)!.locked));
      return s;
    }, { summary: `বর্ডার ${b.name} চেক-আউট` });
    showToast("চেক-আউট সম্পন্ন হয়েছে।");
  };

  const deleteBoarder = (b: Boarder) => {
    const lockedMonths = state.months.filter((m) => m.locked &&
      state.entries.some((e) => e.boarderId === b.id && e.monthId === m.id));
    if (lockedMonths.length) {
      showToast(`লক করা মাসের হিসাব আছে (${lockedMonths.map((m) => monthLabel(m.year, m.month)).join(", ")}) — বর্ডার মোছা যাবে না। দরকার হলে আগে মাস আনলক করুন, অথবা চেক-আউট করুন।`);
      return;
    }
    const payCount = state.payments.filter((p) => p.boarderId === b.id).length;
    const ticketCount = state.tickets.filter((t) => t.boarderId === b.id).length;
    const moneyCount = (state.moneyRequests || []).filter((r) => r.boarderId === b.id).length;
    const mealCount = (state.mealEntries || []).filter((x) => x.boarderId === b.id).length;
    const extra = [
      payCount ? `${bnNum(payCount)}টি আদায়ের রেকর্ড` : "",
      ticketCount ? `${bnNum(ticketCount)}টি অভিযোগ` : "",
      moneyCount ? `${bnNum(moneyCount)}টি Send Money Request` : "",
      mealCount ? `${bnNum(mealCount)} দিনের মিলের রেকর্ড` : "",
    ].filter(Boolean).join(" ও ");
    if (!confirm(`${b.name}-এর সব তথ্য মুছে ফেলবেন?${extra ? ` তাঁর ${extra}ও মুছে যাবে — এটা ফেরানো যাবে না।` : ""}`)) return;
    commit((s) => {
      s.boarders = s.boarders.filter((x) => x.id !== b.id);
      s.entries = s.entries.filter((e) => e.boarderId !== b.id);
      s.payments = s.payments.filter((p) => p.boarderId !== b.id);
      // অভিযোগও সঙ্গে মুছবে — মালিকহীন (orphan) অভিযোগ থাকবে না।
      s.tickets = s.tickets.filter((t) => t.boarderId !== b.id);
      s.moneyRequests = (s.moneyRequests || []).filter((r) => r.boarderId !== b.id);
      s.mealEntries = (s.mealEntries || []).filter((x) => x.boarderId !== b.id);
      return s;
    }, {
      summary: `বর্ডার ${b.name} মুছে ফেলা হয়েছে${ticketCount ? ` (অভিযোগ ${bnNum(ticketCount)}টিসহ)` : ""}`,
    });
  };

  /** বকেয়া তাগাদা (মালিকের নির্দেশ 2026-12-26): সুন্দর photo card
   *  (PNG) তৈরি করে WhatsApp-এ পাঠানো। ফোনে share sheet দিয়ে
   *  সরাসরি ছবি যাবে; share না চললে ছবি download হয়ে বর্ডারের
   *  WhatsApp chat খুলবে তৈরি messageসহ, ছবিটা attach করে
   *  পাঠাতে হবে। পাঠানো হলে Admin Log-এ entry যাবে। */
  const sendDueReminder = async (b: Boarder, passedEntry: BillingEntry) => {
    // তাগাদা চলতি/সর্বশেষ অতীত মাসের বকেয়া ধরে যাবে — ভবিষ্যৎ
    // মাস বেছে থাকলেও ওই মাসের হিসাব ধরে তাগাদা যাবে না।
    const nowD = new Date();
    const curOrder = nowD.getFullYear() * 12 + (nowD.getMonth() + 1);
    const monthById = new Map(state.months.map((x) => [x.id, x]));
    const entry = state.entries
      .filter((e) => e.boarderId === b.id && monthById.has(e.monthId) &&
        monthOrderOf(monthById.get(e.monthId)!) <= curOrder)
      .sort((a, c) => monthOrderOf(monthById.get(c.monthId)!) -
        monthOrderOf(monthById.get(a.monthId)!))[0] || passedEntry;
    const m = state.months.find((x) => x.id === entry.monthId);
    if (m && monthOrderOf(m) > curOrder) {
      showToast("চলতি মাসের হিসাব এখনো শুরু হয়নি — ভবিষ্যৎ মাসের হিসাব ধরে তাগাদা পাঠানো যাবে না।");
      return;
    }
    const due = dueOf(entry);
    if (!m || due <= 0) { showToast("এই বর্ডারের এখন বকেয়া নেই।"); return; }
    const mLabel = monthLabel(m.year, m.month);
    const contact = state.settings.whatsapp || state.settings.phone;
    const message =
      `আসসালামু আলাইকুম ${b.name}, স্মার্ট ব্যাচেলর হোম থেকে জানাচ্ছি — ` +
      `${mLabel} মাসের হিসাবে আপনার বর্তমান বকেয়া ${money(due)}। ` +
      `অনুগ্রহ করে সুবিধামতো সময়ে পরিশোধ করে দিলে উপকৃত হবো। ধন্যবাদ।` +
      (contact ? `\nযোগাযোগ: ${contact}` : "");
    const fileName =
      `বকেয়া-তাগাদা-${b.code || b.name}-${m.year}-${String(m.month).padStart(2, "0")}.png`;
    // Share চলবে কিনা আগেই বোঝা — না চললে WhatsApp chat-এর
    // window-টা click-এর সঙ্গে সঙ্গেই খুলতে হয়, নইলে browser
    // popup আটকে দেয়। ছবি তৈরি হওয়ার পর ওই window-তেই chat যাবে।
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    const canShareFile = Boolean(typeof nav.share === "function" && nav.canShare &&
      nav.canShare({ files: [new File([""], "card.png", { type: "image/png" })] }));
    const hasNumber = digitsOf(b.mobile || "").length >= 11;
    const chatWindow = !canShareFile && hasNumber
      ? window.open("", "_blank") : null;
    try {
      const blob = await dueCardPngBlob({
        name: b.name,
        flatRoom: `ফ্ল্যাট ${entry.flatSnapshot || b.flatNumber} · রুম ${entry.roomSnapshot || b.roomName}` +
          (floorOf(b.flatNumber) > 0 ? ` · ${floorLabel(floorOf(b.flatNumber))}` : ""),
        monthLabel: mLabel,
        dueText: money(due),
        rows: [
          ["পূর্বের বকেয়া", entry.previousDue < 0
            ? `অগ্রিম ${money(entry.previousDue)}` : money(entry.previousDue)],
          ["রানিং মাস (ভাড়া)", money(entry.runningRent)],
          ["ওয়াইফাই বিল", money(entry.wifiBill)],
          [`ডাইনিং (${diningBreakdown(entry, m.mealRate)})`, money(diningOf(entry))],
          ["আদায় করেছেন", money(paidOf(entry))],
        ],
        requestText:
          "আসসালামু আলাইকুম, অনুগ্রহ করে বকেয়া টাকাটা সুবিধামতো সময়ে " +
          "পরিশোধ করে দিলে উপকৃত হবো। কোনো প্রশ্ন থাকলে জানাবেন। ধন্যবাদ।",
        contact: contact || undefined,
        address: state.settings.address || undefined,
        dateText: fmtDate(todayISO()),
      });
      const file = new File([blob], fileName, { type: "image/png" });
      let sent = false;
      if (canShareFile && nav.canShare!({ files: [file] })) {
        await nav.share({ title: "বকেয়া পরিশোধের অনুরোধ", text: message, files: [file] });
        sent = true;
        showToast(`${b.name}-কে তাগাদার কার্ড শেয়ার হয়েছে।`);
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        if (hasNumber) {
          const chatUrl = `${waLink(b.mobile)}?text=${encodeURIComponent(message)}`;
          if (chatWindow) chatWindow.location.href = chatUrl;
          else window.open(chatUrl, "_blank");
          sent = true;
          showToast("তাগাদার কার্ড download হয়েছে, WhatsApp chat খুলেছে — ছবিটা attach করে পাঠিয়ে দিন।");
        } else {
          showToast("তাগাদার কার্ড download হয়েছে। এই বর্ডারের WhatsApp নম্বর নেই — তথ্য বদলান থেকে নম্বর যোগ করলে সরাসরি তাঁর chat খুলবে।");
        }
      }
      if (sent) {
        commit((s) => s, {
          summary: `বকেয়া তাগাদা পাঠানো: ${b.name} (ফ্ল্যাট ${b.flatNumber} · রুম ${b.roomName}) — ${mLabel} মাসের বকেয়া ${money(due)}`,
        });
      }
    } catch (err) {
      chatWindow?.close();
      if ((err as Error).name === "AbortError") {
        showToast("তাগাদা পাঠানো বাতিল হয়েছে।");
      } else {
        showToast("তাগাদার কার্ড তৈরি করা যায়নি। আবার চেষ্টা করুন।");
      }
    }
  };

  // ---------- Billing actions ----------
  const [ledgerFloor, setLedgerFloor] = useState<string>("all");
  const [ledgerFlat, setLedgerFlat] = useState<string>("all");
  const [paymentFor, setPaymentFor] = useState<BillingEntry | null>(null);
  const [signatureFor, setSignatureFor] = useState<BillingEntry | null>(null);
  const [receipt, setReceipt] = useState<Payment | null>(null);

  const updateEntry = (entry: BillingEntry, patch: Partial<BillingEntry>, summary: string) => {
    if (!month || month.locked) { showToast("এই মাস লক করা আছে।"); return; }
    if (patch.previousDue !== undefined) {
      const monthById = new Map(state.months.map((m) => [m.id, m]));
      const hasPrior = state.entries.some((e) =>
        e.boarderId === entry.boarderId && e.id !== entry.id &&
        monthById.has(e.monthId) &&
        monthOrderOf(monthById.get(e.monthId)!) < monthOrderOf(month));
      if (hasPrior) {
        showToast("পূর্বের বকেয়া আগের মাসের হিসাব থেকে নিজে আসে — হাতে বদলানো যাবে না। আগের মাসের হিসাব ঠিক করলেই এটা মিলে যাবে।");
        return;
      }
    }
    commit((s) => {
      s.entries = s.entries.map((e) => (e.id === entry.id ? { ...e, ...patch } : e));
      return s;
    }, { summary });
  };

  const saveMonthSettings = (patch: Partial<BillingMonth>, confirmed = false) => {
    if (!month) return;
    if (month.locked && patch.locked === undefined) { showToast("এই মাস লক করা আছে।"); return; }
    const rateChanged =
      (patch.mealRate !== undefined && patch.mealRate !== month.mealRate) ||
      (patch.wifiAmount !== undefined && patch.wifiAmount !== month.wifiAmount);
    const hasEntries = state.entries.some((e) => e.monthId === month.id);
    // Confirmation happens inline in the ledger (a native confirm() that
    // gets dismissed used to abort the save silently — rates stayed ০).
    if (rateChanged && hasEntries && !confirmed) {
      showToast("মিল রেট/ওয়াইফাই বদলালে সবার হিসাব বদলাবে — নিচে নিশ্চিত করে সংরক্ষণ করুন।");
      return;
    }
    commit((s) => {
      s.months = s.months.map((m) => (m.id === month.id ? { ...m, ...patch } : m));
      if (patch.wifiAmount !== undefined && patch.wifiAmount !== month.wifiAmount) {
        const oldWifi = month.wifiAmount;
        s.entries = s.entries.map((e) => {
          if (e.monthId !== month.id) return e;
          const b = s.boarders.find((x) => x.id === e.boarderId);
          // শুধু সাধারণ অঙ্কে (আগের মাসিক অঙ্কে) থাকা সক্রিয়
          // বর্ডারের entry বদলাবে — হাতে বসানো আলাদা অঙ্ক,
          // বিদায়ী ও মুছে যাওয়া বর্ডারের entry ছোঁয়া হবে না।
          if (!b || b.status !== "active" || !b.wifi || e.wifiBill !== oldWifi) return e;
          return { ...e, wifiBill: patch.wifiAmount! };
        });
      }
      return s;
    }, {
      summary: `${monthLabel(month.year, month.month)} মাসিক সেটিংস: মিল রেট ${money(patch.mealRate ?? month.mealRate)} · ওয়াইফাই ${money(patch.wifiAmount ?? month.wifiAmount)}`,
      oldValue: `মিল রেট ${money(month.mealRate)} · ওয়াইফাই ${money(month.wifiAmount)}`,
      newValue: `মিল রেট ${money(patch.mealRate ?? month.mealRate)} · ওয়াইফাই ${money(patch.wifiAmount ?? month.wifiAmount)}`,
    });
    showToast(`সেটিংস সংরক্ষিত হয়েছে — মিল রেট ${money(patch.mealRate ?? month.mealRate)}, ওয়াইফাই ${money(patch.wifiAmount ?? month.wifiAmount)}। সবার হিসাবে এখনই যোগ হয়েছে।`);
  };

  /** মিল লিস্ট page থেকে ওই মাসের মিল রেট বসানো/বদলানো
   *  (মালিকের নির্দেশ 2026-12-30)। Admin/Moderator দুজনেই
   *  পারবেন — মাসিক হিসাবের রেট বদল যারা পারেন তারাই, এটা
   *  regular কাজ। রেট বদলালেই ডাইনিং চার্জ (মিল × রেট) সব
   *  জায়গায় নতুন রেটে হিসাব হবে, কারণ চার্জ সংরক্ষিত নয়,
   *  প্রতিবার গুণ করে বের হয়। লক মাসে বদলানো যাবে না। */
  const saveMealRateForMonth = (target: BillingMonth, rate: number) => {
    if (target.locked) {
      showToast(`${monthLabel(target.year, target.month)} মাস লক করা আছে — মিল রেট বদলানো যাবে না। আগে মাসিক হিসাব থেকে আনলক করুন।`);
      return;
    }
    const clean = Math.max(0, Math.round(rate) || 0);
    if (clean === target.mealRate) {
      showToast(`মিল রেট আগেই ${money(clean)} আছে।`);
      return;
    }
    commit((s) => {
      s.months = s.months.map((m) =>
        m.id === target.id ? { ...m, mealRate: clean } : m);
      return s;
    }, {
      summary: `${monthLabel(target.year, target.month)} মিল রেট বদল: ${money(target.mealRate)} → ${money(clean)}`,
      oldValue: `মিল রেট ${money(target.mealRate)}`,
      newValue: `মিল রেট ${money(clean)}`,
    });
    showToast(`${monthLabel(target.year, target.month)}-এর মিল রেট ${money(clean)} বসানো হয়েছে — ডাইনিং চার্জ এখন নতুন রেটে হিসাব হচ্ছে।`);
  };

  /** One-tap Wi-Fi/dining on/off for a boarder from the ledger row, so a
   *  ০ charge is never a mystery: the badge says it is off and turns it on. */
  const toggleBoarderService = (entry: BillingEntry, service: "wifi" | "dining") => {
    if (!month || month.locked) { showToast("এই মাস লক করা আছে।"); return; }
    const b = boarderById(entry.boarderId);
    if (!b) return;
    // ডাইনিং badge এই মাসের entry-র কথা বলে — চাপলে এই মাসই
    // চালু হবে, global অবস্থা উল্টে যাবে না। Global বন্ধ থাকলে
    // মাস চালুর সঙ্গে global-ও চালু হবে, নইলে auto মিল জমবে না।
    const turningOn = service === "wifi" ? !b.wifi : entry.diningEnabled === false;
    commit((s) => {
      s.boarders = s.boarders.map((x) =>
        x.id === b.id
          ? service === "dining"
            ? { ...x, dining: turningOn ? true : x.dining,
                ...(turningOn && !x.dining
                  ? { mealAutoFrom: todayISO() } : {}) }
            : { ...x, [service]: turningOn }
          : x);
      s.entries = s.entries.map((e) =>
        e.id === entry.id
          ? service === "wifi"
            ? { ...e, wifiBill: turningOn ? month.wifiAmount : 0 }
            : { ...e, diningEnabled: turningOn }
          : e);
      // ডাইনিং চালু হলে auto মিল আজ পর্যন্ত হিসাবে জমে যাবে।
      if (service === "dining" && turningOn) accrueAutoMeals(s, todayISO(), b.id);
      return s;
    }, {
      summary: `${b.name} — ${service === "wifi" ? "ওয়াইফাই" : "ডাইনিং"} ${turningOn ? "চালু" : "বন্ধ"} করা হয়েছে (${monthLabel(month.year, month.month)})`,
    });
    showToast(turningOn
      ? `${b.name}-এর ${service === "wifi" ? `ওয়াইফাই চালু হয়েছে — বিল ${money(month.wifiAmount)} যোগ হয়েছে` : "ডাইনিং চালু হয়েছে — মিল সংখ্যা × মিল রেট যোগ হবে"}।`
      : `${b.name}-এর ${service === "wifi" ? "ওয়াইফাই" : "ডাইনিং"} বন্ধ করা হয়েছে — এই মাসে চার্জ ৳০ থাকবে।`);
  };

  const rollover = () => {
    if (!month) return;
    const nextYear = month.month === 12 ? month.year + 1 : month.year;
    const nextMonthNum = month.month === 12 ? 1 : month.month + 1;
    const existing = state.months.find((m) => m.year === nextYear && m.month === nextMonthNum);
    if (existing) { ensureMonthEntries(existing); setMonthId(existing.id); showToast("ওই মাস আগেই তৈরি আছে।"); return; }
    if (!confirm(
      `${monthLabel(nextYear, nextMonthNum)} শুরু করবেন?\n` +
      `পূর্বের বকেয়া/অগ্রিম নিজে থেকে আসবে। মিল রেট (${money(month.mealRate)}) ও ওয়াইফাই (${money(month.wifiAmount)}) আগের মাসেরটাই বসবে — নতুন মাসে বদলে নিতে পারবেন।\n` +
      `${monthLabel(month.year, month.month)} auto লক হয়ে যাবে — ওই মাসের হিসাব আর বদলানো যাবে না; দরকার হলে পরে আনলক করা যাবে।`)) return;
    const nm: BillingMonth = {
      id: uid(), year: nextYear, month: nextMonthNum,
      mealRate: month.mealRate, wifiAmount: month.wifiAmount, dueDate: "", locked: false,
    };
    commit((s) => {
      s.months.push(nm);
      const withEntries = ensureEntries(s, nm);
      // নতুন মাস শুরু হলেই আগের মাস auto লক (মালিকের নির্দেশ 2026-12-30)
      withEntries.months = withEntries.months.map((m) =>
        m.id === month.id ? { ...m, locked: true } : m);
      return withEntries;
    }, { summary: `নতুন মাস শুরু: ${monthLabel(nextYear, nextMonthNum)}; ${monthLabel(month.year, month.month)} auto লক` });
    setMonthId(nm.id);
    showToast(`${monthLabel(nextYear, nextMonthNum)} শুরু হয়েছে, ${monthLabel(month.year, month.month)} লক হয়েছে। পূর্বের বকেয়া আনা হয়েছে।`);
  };

  const addMonthManual = (year: number, monthNum: number) => {
    const existing = state.months.find((m) => m.year === year && m.month === monthNum);
    if (existing) { ensureMonthEntries(existing); setMonthId(existing.id); return; }
    const latest = [...state.months].sort((a, b) => monthOrderOf(b) - monthOrderOf(a))[0];
    const nm: BillingMonth = {
      id: uid(), year, month: monthNum,
      mealRate: latest ? latest.mealRate : SAMPLE_MEAL_RATE,
      wifiAmount: latest ? latest.wifiAmount : SAMPLE_WIFI,
      dueDate: "", locked: false,
    };
    commit((s) => { s.months.push(nm); return ensureEntries(s, nm); },
      { summary: `মাস যোগ: ${monthLabel(year, monthNum)}` });
    setMonthId(nm.id);
  };

  const toggleLock = () => {
    if (!month) return;
    if (!confirm(month.locked
      ? `${monthLabel(month.year, month.month)} আনলক করবেন? তাহলে আবার হিসাব বদলানো যাবে।`
      : `${monthLabel(month.year, month.month)} লক করবেন? লক করলে এই মাসের হিসাব আর বদলানো যাবে না; দরকার হলে পরে আনলক করা যাবে।`)) return;
    commit((s) => {
      s.months = s.months.map((m) => (m.id === month.id ? { ...m, locked: !m.locked } : m));
      return s;
    }, { summary: `${monthLabel(month.year, month.month)} ${month.locked ? "আনলক" : "লক"} করা হয়েছে` });
  };

  const addPayment = (entry: BillingEntry, amount: number, method: Payment["method"], trxId: string, date: string) => {
    // আদায় entry-র মাসেই যাবে — বিস্তারিত page থেকে নিলে বেছে
    // রাখা মাস আলাদা হলেও হিসাব ভুল মাসে যাবে না।
    const payMonth = state.months.find((m) => m.id === entry.monthId) || month;
    if (!payMonth || payMonth.locked) { showToast("এই মাস লক করা আছে।"); return; }
    const normTrx = trxId.trim().toUpperCase().replace(/\s+/g, "");
    if (normTrx && state.payments.some((x) => (x.trxId || "").trim().toUpperCase().replace(/\s+/g, "") === normTrx)) {
      showToast("এই Transaction ID দিয়ে আগেই আদায় তোলা হয়েছে — একই ID দুইবার চলবে না।");
      return;
    }
    let created: Payment | null = null;
    commit((s) => {
      s.receiptCounter += 1;
      created = {
        id: uid(), monthId: payMonth.id, boarderId: entry.boarderId, date,
        amount, method, trxId, receivedBy: actorName,
        receiptNo: `SBH-${payMonth.year}${String(payMonth.month).padStart(2, "0")}-${String(s.receiptCounter).padStart(3, "0")}`,
      };
      s.payments.push(created);
      return s;
    }, {
      summary: `আদায়: ${boarderById(entry.boarderId)?.name || ""} ${money(amount)}`,
      newValue: methodLabel(method),
    });
    setPaymentFor(null);
    setTimeout(() => { if (created) setReceipt(created); }, 50);
    showToast("আদায় সংরক্ষিত হয়েছে। রশিদ তৈরি।");
  };

  const deletePayment = (p: Payment) => {
    const payMonth = state.months.find((m) => m.id === p.monthId);
    if (payMonth?.locked) {
      showToast(`${monthLabel(payMonth.year, payMonth.month)} মাস লক করা আছে — এই মাসের আদায় মোছা যাবে না। মোছা দরকার হলে আগে মাস আনলক করুন।`);
      return;
    }
    if (!confirm("এই আদায়ের রেকর্ড মুছে ফেলবেন?")) return;
    commit((s) => { s.payments = s.payments.filter((x) => x.id !== p.id); return s; },
      { summary: `আদায় মুছা: ${p.receiptNo} ${money(p.amount)}` });
    setReceipt(null);
  };

  // ---------- Send Money Request approve / বাতিল (2026-12-26) ----------
  // বর্ডার বিকাশ/নগদে টাকা পাঠিয়ে transaction ID দিয়ে request
  // পাঠান; Admin/Moderator ID মিলিয়ে approve করলে সর্বশেষ খোলা
  // মাসের হিসাবে আদায় যোগ হয় ও রশিদ তৈরি হয়। একই transaction ID
  // দুইবার approve করা যায় না।
  const approveMoneyRequest = (req: MoneyRequest) => {
    const b = boarderById(req.boarderId);
    if (!b) { showToast("এই বর্ডারকে পাওয়া যাচ্ছে না।"); return; }
    if (req.status !== "pending") { showToast("এই request-এর সিদ্ধান্ত আগেই হয়ে গেছে।"); return; }
    if (trxIdTaken(state, req.trxId, req.id)) {
      showToast(`Transaction ID ${req.trxId} আগেই কোনো আদায়/request-এ ব্যবহার হয়েছে — একই ID দুইবার approve করা যাবে না।`);
      return;
    }
    const targetMonth = currentOpenMonth(state.months);
    if (!targetMonth) {
      showToast("সব মাস লক করা আছে — approve করতে আগে চলতি মাস আনলক করুন বা নতুন মাস শুরু করুন।");
      return;
    }
    if (!confirm(
      `${b.name}-এর Send Money Request approve করবেন?\n\n` +
      `পরিমাণ: ${money(req.amount)} · মাধ্যম: ${methodLabel(req.method)}\n` +
      `Transaction ID: ${req.trxId}\nপাঠানো নম্বর: ${req.senderNumber}\n\n` +
      `নিজের বিকাশ/নগদে এই transaction ID মিলিয়ে নিশ্চিত হয়ে তবেই approve করুন। ` +
      `Approve হলে টাকাটা ${monthLabel(targetMonth.year, targetMonth.month)} মাসের হিসাবে আদায় হিসেবে যোগ হবে ও রশিদ তৈরি হবে।`
    )) return;
    let created: Payment | null = null;
    commit((st) => {
      // commit-এর ভিতরেও আবার যাচাই — এর মধ্যে অন্য কেউ একই ID
      // approve করে ফেললে দ্বিতীয়বার যোগ হবে না।
      const cur = (st.moneyRequests || []).find((r) => r.id === req.id);
      if (!cur || cur.status !== "pending" || trxIdTaken(st, req.trxId, req.id)) return st;
      const m = st.months.find((x) => x.id === targetMonth.id);
      if (!m || m.locked) return st;
      if (!st.entries.some((e) => e.monthId === m.id && e.boarderId === b.id)) {
        const monthById = new Map(st.months.map((x) => [x.id, x]));
        const prevEntry = st.entries
          .filter((e) => e.boarderId === b.id && monthById.has(e.monthId) &&
            monthOrderOf(monthById.get(e.monthId)!) < monthOrderOf(m))
          .sort((a, b2) => monthOrderOf(monthById.get(b2.monthId)!) -
            monthOrderOf(monthById.get(a.monthId)!))[0];
        st.entries.push({
          id: uid(), monthId: m.id, boarderId: b.id,
          flatSnapshot: b.flatNumber, roomSnapshot: b.roomName,
          previousDue: prevEntry ? entryDueInState(st, prevEntry) : 0,
          runningRent: b.rent, wifiBill: b.wifi ? m.wifiAmount : 0,
          mealCount: portalMealTotal(st, b.id, m.year, m.month),
          diningEnabled: b.dining,
          remarks: "", signature: "", signerRole: "", signedAt: "",
        });
        for (const x of st.mealEntries || []) {
          if (x.boarderId === b.id && x.date <= todayISO() &&
              x.date.startsWith(`${m.year}-${String(m.month).padStart(2, "0")}-`)) {
            x.accrued = true;
          }
        }
      }
      st.receiptCounter += 1;
      created = {
        id: uid(), monthId: m.id, boarderId: b.id, date: todayISO(),
        amount: req.amount, method: req.method, trxId: req.trxId,
        receivedBy: actorName,
        receiptNo: `SBH-${m.year}${String(m.month).padStart(2, "0")}-${String(st.receiptCounter).padStart(3, "0")}`,
      };
      st.payments.push(created);
      const now = new Date().toISOString();
      st.moneyRequests = (st.moneyRequests || []).map((r) =>
        r.id === req.id
          ? { ...r, status: "approved" as const, reviewedBy: actorName,
              reviewedAt: now, updatedAt: now,
              receiptNo: created!.receiptNo, monthId: m.id }
          : r);
      return st;
    }, {
      summary: `Send Money Request অনুমোদন: ${b.name} ${money(req.amount)} (${methodLabel(req.method)}, TrxID ${req.trxId})`,
      newValue: `${monthLabel(targetMonth.year, targetMonth.month)} মাসের হিসাবে আদায় যোগ`,
    });
    setTimeout(() => { if (created) setReceipt(created); }, 50);
    showToast(created
      ? `Approve হয়েছে — ${money(req.amount)} ${monthLabel(targetMonth.year, targetMonth.month)} মাসের হিসাবে যোগ হয়েছে, রশিদ তৈরি।`
      : "Approve করা যায়নি — request-টি এর মধ্যে বদলে গেছে কিনা দেখুন।");
  };

  const rejectMoneyRequest = (req: MoneyRequest) => {
    const b = boarderById(req.boarderId);
    if (req.status !== "pending") { showToast("এই request-এর সিদ্ধান্ত আগেই হয়ে গেছে।"); return; }
    if (!confirm(
      `${b?.name || "বর্ডার"}-এর Send Money Request বাতিল করবেন?\n\n` +
      `পরিমাণ: ${money(req.amount)} · মাধ্যম: ${methodLabel(req.method)} · Transaction ID: ${req.trxId}\n\n` +
      `বাতিল করলে হিসাবে কোনো টাকা যোগ হবে না, বর্ডার পোর্টালে “বাতিল” দেখতে পাবেন।`
    )) return;
    const now = new Date().toISOString();
    commit((st) => {
      st.moneyRequests = (st.moneyRequests || []).map((r) =>
        r.id === req.id && r.status === "pending"
          ? { ...r, status: "rejected" as const, reviewedBy: actorName,
              reviewedAt: now, updatedAt: now }
          : r);
      return st;
    }, {
      summary: `Send Money Request বাতিল: ${b?.name || ""} ${money(req.amount)} (${methodLabel(req.method)}, TrxID ${req.trxId})`,
    });
    showToast("Request বাতিল করা হয়েছে — হিসাবে কোনো টাকা যোগ হয়নি।");
  };

  // ---------- Registration request approve / বাতিল (2026-12-26) ----------
  // নতুন বর্ডার নিজে registration করে request পাঠান, তা চিঠি বক্সে
  // box-এ আসে। Approve করলে বর্ডার তালিকায় যোগ হয় (username
  // তৈরি হয়) আর WhatsApp-এ User ID + common PIN পাঠানোর ধাপ
  // আসে — PIN Admin নিজে বসিয়ে পাঠান, কোথাও সংরক্ষণ/log হয় না।
  const [welcomeTarget, setWelcomeTarget] =
    useState<{ boarder: Boarder; username: string } | null>(null);

  const approveRegistration = (req: RegistrationRequest) => {
    if (req.status !== "pending") { showToast("এই request-এর সিদ্ধান্ত আগেই হয়ে গেছে।"); return; }
    if (registrationDuplicate(state, req.nid, req.mobile, req.id)) {
      showToast("একই NID বা WhatsApp নম্বরে আগেই বর্ডার/request আছে — duplicate approve করা যাবে না। যাচাই করে এই request বাতিল করুন।");
      return;
    }
    if (!confirm(
      `${req.name}-এর registration approve করবেন?\n\n` +
      `ফ্ল্যাট ${req.flatNumber} · রুম ${req.roomName} · ভাড়া ${money(req.rent)}\n` +
      `WhatsApp: ${req.mobile}\n\n` +
      `Approve হলে তিনি বর্ডার তালিকায় যোগ হবেন, তাঁর User ID তৈরি হবে, ` +
      `তারপর WhatsApp-এ User ID ও login PIN পাঠানোর ধাপ আসবে।`
    )) return;
    const boarder: Boarder = {
      id: uid(),
      code: `SBH-${String(state.boarderCounter + 1).padStart(4, "0")}`,
      name: req.name, mobile: req.mobile, facebook: req.facebook,
      nid: req.nid, photo: req.photo, emergency: req.emergency,
      joinDate: req.joinDate, leaveDate: "",
      flatNumber: enDigits(req.flatNumber.trim()), roomName: req.roomName,
      rent: req.rent, wifi: req.wifi, dining: req.dining,
      deposit: req.deposit, status: "active", remarks: req.remarks,
      mealAutoFrom: todayISO(),
    };
    const latestOpenMonth = currentOpenMonth(state.months);
    let approved = false;
    commit((st) => {
      const cur = (st.registrationRequests || []).find((r) => r.id === req.id);
      if (!cur || cur.status !== "pending" ||
          registrationDuplicate(st, req.nid, req.mobile, req.id)) return st;
      st.boarderCounter += 1;
      boarder.code = `SBH-${String(st.boarderCounter).padStart(4, "0")}`;
      st.boarders.push(boarder);
      if (latestOpenMonth) {
        st = ensureEntries(st, latestOpenMonth);
        st.entries = st.entries.map((e) =>
          e.monthId === latestOpenMonth.id && e.boarderId === boarder.id
            ? { ...e, runningRent: boarder.rent,
                wifiBill: boarder.wifi ? latestOpenMonth.wifiAmount : 0,
                diningEnabled: boarder.dining,
                flatSnapshot: boarder.flatNumber, roomSnapshot: boarder.roomName }
            : e);
      }
      const now = new Date().toISOString();
      st.registrationRequests = (st.registrationRequests || []).map((r) =>
        r.id === req.id
          ? { ...r, status: "approved" as const, reviewedBy: actorName,
              reviewedAt: now, updatedAt: now, boarderId: boarder.id }
          : r);
      approved = true;
      return st;
    }, {
      summary: `Registration অনুমোদন: ${req.name} (ফ্ল্যাট ${req.flatNumber} · রুম ${req.roomName}) — বর্ডার তালিকায় যোগ`,
    });
    if (!approved) {
      showToast("Approve করা যায়নি — request-টি এর মধ্যে বদলে গেছে কিনা দেখুন।");
      return;
    }
    const username =
      boarderUsernames([...state.boarders, boarder]).get(boarder.id) || "";
    showToast(`${req.name} বর্ডার তালিকায় যোগ হয়েছেন — এখন WhatsApp-এ User ID ও PIN পাঠান।`);
    setWelcomeTarget({ boarder, username });
  };

  const rejectRegistration = (req: RegistrationRequest) => {
    if (req.status !== "pending") { showToast("এই request-এর সিদ্ধান্ত আগেই হয়ে গেছে।"); return; }
    if (!confirm(
      `${req.name}-এর registration request বাতিল করবেন?\n\n` +
      `বাতিল করলে তিনি বর্ডার তালিকায় যোগ হবেন না। পরে ঠিক তথ্য দিয়ে আবার registration করা যাবে।`
    )) return;
    const now = new Date().toISOString();
    commit((st) => {
      st.registrationRequests = (st.registrationRequests || []).map((r) =>
        r.id === req.id && r.status === "pending"
          ? { ...r, status: "rejected" as const, reviewedBy: actorName,
              reviewedAt: now, updatedAt: now }
          : r);
      return st;
    }, {
      summary: `Registration বাতিল: ${req.name} (ফ্ল্যাট ${req.flatNumber} · রুম ${req.roomName})`,
    });
    showToast("Registration request বাতিল করা হয়েছে — বর্ডার তালিকায় যোগ হয়নি।");
  };

  /** Approved বর্ডারকে আবার User ID পাঠানোর ধাপ (চিঠি বক্সের
   *  অনুমোদিত কার্ড থেকে) — username বর্তমান তালিকা থেকে হিসাব হয়। */
  const resendWelcome = (req: RegistrationRequest) => {
    const b = boarderById(req.boarderId);
    if (!b) { showToast("এই বর্ডারকে তালিকায় পাওয়া যাচ্ছে না।"); return; }
    setWelcomeTarget({
      boarder: b,
      username: boarderUsernames(state.boarders).get(b.id) || "",
    });
  };

  // ---------- নমুনা তথ্য (সব category বোঝার জন্য) ----------
  // মালিকের নির্দেশে (2026-12-25) Settings-এর নমুনা যোগ/মোছার UI আপাতত
  // সরানো — নমুনা বর্ডার edit করেই আসল তথ্য বসানো হবে। Code রাখা আছে,
  // দরকার হলে UI ফিরিয়ে আনা যাবে; তাই handler-গুলো এখন UI থেকে ডাকা হয় না।
  const addSample = () => {
    if (!month) return;
    if (hasSampleData(state)) {
      showToast("নমুনা তথ্য আগেই যোগ করা আছে। আবার যোগ করতে আগে মুছে ফেলুন।");
      return;
    }
    if (month.locked) {
      showToast("এই মাস লক করা আছে — আনলক করে তারপর নমুনা তথ্য যোগ করুন।");
      return;
    }
    if (!confirm(
      `নমুনা তথ্য যোগ করবেন?\n\n` +
      `• ${monthLabel(month.year, month.month)} মাসে ৮ জন নমুনা বর্ডার (নামে "নমুনা" লেখা), তাদের হিসাব, আদায়, একটা নোটিশ ও একটা অভিযোগ যোগ হবে — আসল তথ্যের পাশাপাশি, আসল তথ্য মুছবে না।\n` +
      `• এই মাসের মিল রেট ${money(SAMPLE_MEAL_RATE)} ও ওয়াইফাই বিল ${money(SAMPLE_WIFI)} বসবে` +
      (month.mealRate !== SAMPLE_MEAL_RATE || month.wifiAmount !== SAMPLE_WIFI
        ? ` (এখন মিল রেট ${money(month.mealRate)}, ওয়াইফাই ${money(month.wifiAmount)} — বদলে যাবে, সবার ডাইনিং/ওয়াইফাই হিসাবে প্রভাব পড়বে)।`
        : ` (এখনো তাই আছে)।`) +
      `\n• পরে বর্ডারের তথ্য edit করে আসল তথ্য বসানো যাবে।`
    )) return;
    commit((s) => { addSampleData(s, month, actorName); return s; },
      { summary: `নমুনা তথ্য যোগ করা হয়েছে (${monthLabel(month.year, month.month)}, মিল রেট ${money(SAMPLE_MEAL_RATE)} · ওয়াইফাই ${money(SAMPLE_WIFI)})` });
    showToast("নমুনা তথ্য যোগ হয়েছে — বর্ডার তালিকা, ফ্ল্যাট/রুম, মাসিক হিসাব, নোটিশ ও চিঠি বক্স ঘুরে দেখুন।");
  };

  const removeSample = () => {
    if (!hasSampleData(state)) { showToast("কোনো নমুনা তথ্য নেই।"); return; }
    if (!confirm(
      "নমুনা তথ্য মুছে ফেলবেন?\n\nশুধু নমুনা বর্ডার, তাদের হিসাব/আদায়, নমুনা নোটিশ ও অভিযোগ মুছবে — আসল তথ্য একদম অক্ষত থাকবে। মিল রেট/ওয়াইফাইয়ের মান থেকে যাবে, মাসিক সেটিংস থেকে বদলাতে পারবেন।"
    )) return;
    commit((s) => { removeSampleData(s); return s; },
      { summary: "নমুনা তথ্য মুছে ফেলা হয়েছে" });
    showToast("নমুনা তথ্য মুছে গেছে। আসল তথ্য আগের মতোই আছে।");
  };

  // ---------- Ledger rows / export / share ----------
  const ledgerRows = useMemo(() => {
    if (!month) return [] as BillingEntry[];
    return state.entries
      .filter((e) => e.monthId === month.id)
      .filter((e) => ledgerFlat === "all" || e.flatSnapshot === ledgerFlat)
      .filter((e) => ledgerFloor === "all" || floorOf(e.flatSnapshot) === Number(ledgerFloor))
      .sort((a, b) =>
        floorOf(b.flatSnapshot) - floorOf(a.flatSnapshot) ||
        a.flatSnapshot.localeCompare(b.flatSnapshot, undefined, { numeric: true }) ||
        a.roomSnapshot.localeCompare(b.roomSnapshot, undefined, { numeric: true }));
  }, [state.entries, month, ledgerFlat, ledgerFloor]);

  const totals = useMemo(() => ({
    previous: ledgerRows.reduce((s, e) => s + e.previousDue, 0),
    running: ledgerRows.reduce((s, e) => s + e.runningRent, 0),
    wifi: ledgerRows.reduce((s, e) => s + e.wifiBill, 0),
    meals: ledgerRows.reduce((s, e) => s + e.mealCount, 0),
    dining: ledgerRows.reduce((s, e) => s + diningOf(e), 0),
    paid: ledgerRows.reduce((s, e) => s + paidOf(e), 0),
    due: ledgerRows.reduce((s, e) => s + dueOf(e), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [ledgerRows, state.payments, state.months]);

  const allMonthRows = month ? state.entries.filter((e) => e.monthId === month.id) : [];

  /** নির্বাচিত মাসের সম্পূর্ণ হিসাবের শিট PDF — ফ্ল্যাট/তলা
   *  filter থাকলেও পুরো মাসটাই যাবে, শেষে মোট সারি। মাস বদলালে
   *  সেই মাসেরই। Excel নয়, ফোনে খোলে এমন ছবি (মালিকের নির্দেশ)। */
  const monthlySheet = (): SheetData | null => {
    if (!month) return null;
    const entries = [...allMonthRows].sort((a, b) =>
      a.flatSnapshot.localeCompare(b.flatSnapshot, undefined, { numeric: true }) ||
      a.roomSnapshot.localeCompare(b.roomSnapshot, undefined, { numeric: true }) ||
      (boarderById(a.boarderId)?.name || "").localeCompare(boarderById(b.boarderId)?.name || ""));
    let sumRent = 0, sumPrev = 0, sumWifi = 0, sumDining = 0, sumTotal = 0, sumPaid = 0, sumDue = 0;
    const rows = entries.map((e) => {
      const b = boarderById(e.boarderId);
      const dining = diningOf(e);
      const paid = paidOf(e);
      const due = dueOf(e);
      const total = e.previousDue + e.runningRent + e.wifiBill + dining;
      sumRent += e.runningRent; sumPrev += e.previousDue; sumWifi += e.wifiBill; sumDining += dining;
      sumTotal += total; sumPaid += paid; sumDue += due;
      return [
        { text: b?.name || "", tone: "strong" as const },
        { text: `ফ্ল্যাট ${e.flatSnapshot}`, sub: `রুম ${e.roomSnapshot}` },
        { text: money(e.runningRent),
          sub: e.previousDue < 0 ? `পূর্বের অগ্রিম ${money(e.previousDue)}`
            : e.previousDue > 0 ? `পূর্বের বকেয়া ${money(e.previousDue)}` : undefined },
        { text: money(e.wifiBill) },
        { text: money(dining), sub: diningBreakdown(e, month.mealRate) },
        { text: money(total), tone: "strong" as const },
        { text: money(paid), tone: "ok" as const },
        // শুধু অঙ্ক — লাল = বকেয়া, সবুজ = অগ্রিম (মালিকের নির্দেশ)।
        due > 0
          ? { text: money(due), tone: "due" as const }
          : due < 0
            ? { text: money(due), tone: "ok" as const }
            : { text: "পরিশোধিত", tone: "ok" as const },
      ];
    });
    return {
      title: `মাসিক হিসাব — ${monthLabel(month.year, month.month)}`,
      subtitle: `${bnNum(entries.length)} জন বর্ডার · ${fmtDate(todayISO())}`,
      columns: [
        { header: "নাম", width: 2.7 },
        { header: "ফ্ল্যাট/রুম", width: 1.5 },
        { header: "ভাড়া", width: 1.6, align: "right" },
        { header: "ওয়াইফাই", width: 1.3, align: "right" },
        { header: "ডাইনিং", width: 1.9, align: "right" },
        { header: "মোট", width: 1.6, align: "right" },
        { header: "আদায়", width: 1.6, align: "right" },
        { header: "বকেয়া · অগ্রিম", subHeader: "লাল বকেয়া · সবুজ অগ্রিম", width: 1.9, align: "right" },
      ],
      rows,
      totalRow: [
        { text: "মোট" }, { text: "" },
        // ভাড়ার মোটে পূর্বের বকেয়া/অগ্রিমসহ — তাহলে মোট column
        // (পূর্বের + ভাড়া + ওয়াইফাই + ডাইনিং) অঙ্কে মিলবে
        { text: money(sumRent + sumPrev),
          sub: sumPrev < 0 ? `ভাড়া ${money(sumRent)} · পূর্বের অগ্রিম ${money(sumPrev)}`
            : sumPrev > 0 ? `ভাড়া ${money(sumRent)} · পূর্বের বকেয়া ${money(sumPrev)}`
            : `ভাড়া ${money(sumRent)}` },
        { text: money(sumWifi) },
        { text: money(sumDining) }, { text: money(sumTotal) },
        { text: money(sumPaid) },
        sumDue > 0
          ? { text: money(sumDue), tone: "due" as const }
          : sumDue < 0
            ? { text: money(sumDue), tone: "ok" as const }
            : { text: "পরিশোধিত", tone: "ok" as const },
      ],
      emptyText: "এই মাসে কোনো হিসাব নেই।",
    };
  };

  const downloadMonthlyPdf = async () => {
    const sheet = monthlySheet();
    if (!sheet || !month) return;
    try {
      await downloadSheetPdf(
        `মাসিক-হিসাব-${MONTHS_BN[month.month - 1]}-${month.year}.pdf`, sheet);
      showToast(`${monthLabel(month.year, month.month)}-এর হিসাবের PDF ডাউনলোড হয়েছে।`);
    } catch { showToast("PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।"); }
  };

  const printLedger = () => {
    if (!month) return;
    const w = window.open("", "_blank");
    if (!w) { showToast("পপ-আপ ব্লক হয়েছে। ব্রাউজারে পপ-আপ অনুমতি দিন।"); return; }
    const rows = ledgerRows.map((e, i) => {
      const b = boarderById(e.boarderId);
      const due = dueOf(e);
      // Print-এও সব অঙ্ক বাংলা সংখ্যায় (মালিকের নির্দেশ 2026-12-25)।
      const amt = (n: number) => bnNum(Math.abs(n).toLocaleString("en-IN"));
      return `<tr><td>${bnNum(i + 1)}</td><td>${esc(b?.name || "")}<br><small>${esc(b?.code || "")}</small></td>
        <td>ফ্ল্যাট ${esc(e.flatSnapshot)}<br><small>রুম ${esc(e.roomSnapshot)}</small></td>
        <td>${e.previousDue < 0 ? `অগ্রিম ${amt(e.previousDue)}` : amt(e.previousDue)}</td><td>${amt(e.runningRent)}</td><td>${amt(e.wifiBill)}</td>
        <td>${bnNum(e.mealCount)}</td><td>${amt(diningOf(e))}</td><td>${amt(paidOf(e))}</td>
        <td>${due < 0 ? `অগ্রিম ${amt(due)}` : amt(due)}</td><td>${esc(e.remarks)}</td>
        <td>${e.signature ? `<span class="sig">${esc(e.signature)}</span><br><small>${esc(e.signerRole)} · ${fmtDate(e.signedAt.slice(0, 10))}</small>` : ""}</td></tr>`;
    }).join("");
    w.document.write(`<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8">
      <title>স্মার্ট ব্যাচেলর হোম — ${monthLabel(month.year, month.month)}</title>
      <style>
        @page { size: A4 landscape; margin: 10mm; }
        body { font-family: "Hind Siliguri","Noto Sans Bengali",sans-serif; color:#16283a; }
        h1 { font-size:20px; margin:0; } .sub { color:#475569; margin:2px 0 12px; }
        table { width:100%; border-collapse:collapse; font-size:12px; }
        th, td { border:1px solid #94a3b8; padding:5px 6px; text-align:left; vertical-align:top; }
        th { background:#0b3b4f; color:#fff; } tfoot td { font-weight:700; background:#e6f3f5; }
        .sig { font-family:"Segoe Script","Brush Script MT",cursive; font-style:italic; font-size:16px; }
      </style></head><body>
      <h1>স্মার্ট ব্যাচেলর হোম</h1>
      <p class="sub">মাসিক হিসাব — ${monthLabel(month.year, month.month)}${state.settings.address ? " · " + esc(state.settings.address) : ""}</p>
      <table><thead><tr><th>ক্রম</th><th>নাম</th><th>ফ্ল্যাট / রুম</th><th>পূর্বের বকেয়া / অগ্রিম</th>
      <th>রানিং মাস</th><th>ওয়াইফাই বিল</th><th>মিল সংখ্যা</th><th>ডাইনিং চার্জ</th>
      <th>আদায় পরিমাণ</th><th>বর্তমান বকেয়া / অগ্রিম</th><th>মন্তব্য</th><th>স্বাক্ষর</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><td colspan="3">মোট</td><td>${totals.previous < 0 ? `অগ্রিম ${bnNum(Math.abs(totals.previous).toLocaleString("en-IN"))}` : bnNum(Math.abs(totals.previous).toLocaleString("en-IN"))}</td><td>${bnNum(Math.abs(totals.running).toLocaleString("en-IN"))}</td>
      <td>${bnNum(Math.abs(totals.wifi).toLocaleString("en-IN"))}</td><td>${bnNum(totals.meals)}</td><td>${bnNum(Math.abs(totals.dining).toLocaleString("en-IN"))}</td>
      <td>${bnNum(Math.abs(totals.paid).toLocaleString("en-IN"))}</td><td>${totals.due < 0 ? `অগ্রিম ${bnNum(Math.abs(totals.due).toLocaleString("en-IN"))}` : bnNum(Math.abs(totals.due).toLocaleString("en-IN"))}</td><td colspan="2"></td></tr></tfoot></table>
      <script>window.onload=()=>window.print()<\/script></body></html>`);
    w.document.close();
  };

  /** মাসিক হিসাবের শিট PDF share — ফোনে WhatsApp-এ PDF file হিসেবেই
   *  যাবে; file share না চললে PDF download হয়ে যাবে। */
  const shareLedger = async () => {
    const sheet = monthlySheet();
    if (!sheet || !month) return;
    try {
      const result = await shareSheetPdf(
        `মাসিক-হিসাব-${MONTHS_BN[month.month - 1]}-${month.year}.pdf`,
        sheet,
        `স্মার্ট ব্যাচেলর হোম — মাসিক হিসাব ${monthLabel(month.year, month.month)}`,
      );
      if (result === "downloaded") {
        showToast("এখানে সরাসরি শেয়ার চলে না — হিসাবের PDF ডাউনলোড হয়েছে, সেটা পাঠিয়ে দিন।");
      }
    } catch { showToast("শেয়ার করা যায়নি। PDF ডাউনলোড করে পাঠান।"); }
  };

  const floors = useMemo(
    () => arrangement.map((f) => f.floor).filter((f) => f > 0),
    [arrangement]);


  // Admin tab তালিকা — laptop-এ ওপরের tab bar, Android-এ
  // three-bar drawer + নিচের bottom navigation, একই তালিকা থেকে
  // (মালিকের নির্দেশ 2026-12-26: Android-এ scroll কম, গোছালো)।
  const tabs: { id: Tab; label: string; icon: typeof Home }[] = [
    { id: "overview", label: "বর্ডার তালিকা", icon: Users },
    { id: "flats", label: "ফ্ল্যাট/রুম অনুযায়ী", icon: Building2 },
    { id: "ledger", label: "মাসিক হিসাব", icon: ClipboardList },
    { id: "meals", label: "মিল লিস্ট", icon: UtensilsCrossed },
    { id: "expenses", label: "খরচ", icon: ShoppingBasket },
    { id: "notices", label: "নোটিশ", icon: Bell },
    { id: "tickets", label: "চিঠি বক্স", icon: Mailbox },
    { id: "audit", label: "Admin Log", icon: ScrollText },
    { id: "settings", label: "সেটিংস", icon: SettingsIcon },
    { id: "guide", label: "গাইডলাইন", icon: BookOpen },
  ];
  // চিঠি বক্স badge: শুধু অপেক্ষমাণ ও এখনো না-দেখা চিঠি গুনবে
  // (মালিকের নির্দেশ 2026-12-30: seen করার পর badge-এ আর
  // দেখাবে না)। চিঠি বক্স খুললেই দেখা চিহ্ন বসে (নিচের effect),
  // উত্তর/approve/বাতিল হলেও pending থাকে না বলে সরে যায়।
  const tabBadge = (id: Tab): number => id === "tickets"
    ? state.tickets.filter((x) => x.status === "pending" && !x.seenAt).length +
      (state.moneyRequests || []).filter((x) => x.status === "pending" && !x.seenAt).length +
      (state.registrationRequests || []).filter((x) => x.status === "pending" && !x.seenAt).length
    : id === "overview" ? activeBoarders.length : 0;
  // চিঠি বক্স খুললে অপেক্ষমাণ চিঠিগুলো দেখা (seen) হয়ে যায় —
  // badge সঙ্গে সঙ্গে সরে যাবে, নতুন চিঠি এলে আবার badge আসবে।
  useEffect(() => {
    if (view !== "editor" || tab !== "tickets" || !actor) return;
    const unseen = state.tickets.some((x) => x.status === "pending" && !x.seenAt) ||
      (state.moneyRequests || []).some((x) => x.status === "pending" && !x.seenAt) ||
      (state.registrationRequests || []).some((x) => x.status === "pending" && !x.seenAt);
    if (!unseen) return;
    const now = new Date().toISOString();
    commit((st) => {
      st.tickets = st.tickets.map((x) =>
        x.status === "pending" && !x.seenAt ? { ...x, seenAt: now } : x);
      st.moneyRequests = (st.moneyRequests || []).map((x) =>
        x.status === "pending" && !x.seenAt ? { ...x, seenAt: now } : x);
      st.registrationRequests = (st.registrationRequests || []).map((x) =>
        x.status === "pending" && !x.seenAt ? { ...x, seenAt: now } : x);
      return st;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, tab, actor, state.tickets, state.moneyRequests, state.registrationRequests]);
  const saveStatus = !CLOUD_MODE ? null : {
    label: cloudStatus === "saving" ? "অনলাইনে সংরক্ষণ হচ্ছে…"
      : cloudStatus === "loading" ? "লোড হচ্ছে…"
      : cloudStatus === "error" ? "সংরক্ষণ হয়নি — সতর্কতা দেখুন"
      : cloudStatus === "conflict" ? "অন্যের বদলের সঙ্গে মেলাতে হবে"
      : "অনলাইনে সংরক্ষিত ✓",
    cls: cloudStatus === "saving" || cloudStatus === "loading"
      ? "bg-amber-50 text-amber-800 ring-amber-200"
      : cloudStatus === "error" || cloudStatus === "conflict"
        ? "bg-red-50 text-red-800 ring-red-200"
        : "bg-emerald-50 text-emerald-800 ring-emerald-200",
  };
  const goTabMobile = (id: Tab) => {
    setView("editor"); setTab(id); setMenuOpen(false);
    window.scrollTo({ top: 0 });
  };
  const goViewMobile = (v: View) => {
    setView(v); setMenuOpen(false);
    window.scrollTo({ top: 0 });
  };
  const drawerItemCls = (active: boolean) =>
    `flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 py-2 text-left text-[15px] font-bold transition active:scale-[0.99] ${
      active
        ? "bg-gradient-to-r from-teal-700 to-emerald-600 text-white shadow-lg shadow-emerald-700/25"
        : "text-slate-700 hover:bg-teal-50"}`;
  const publicMenu: { view: View; label: string; icon: typeof Home }[] = [
    { view: "home", label: "প্রথম পেজ", icon: Home },
    { view: "portal", label: "বর্ডার পোর্টাল", icon: UserRound },
    { view: "editor", label: "অ্যাডমিন লগইন", icon: KeyRound },
    { view: "guide", label: "গাইডলাইন বুক", icon: BookOpen },
  ];

  const header = (
    <>
    <header className="no-print sticky top-0 z-40 overflow-hidden bg-gradient-to-r from-[#07263d] via-[#0a4152] to-[#0c6e5f] text-white shadow-[0_10px_36px_-12px_rgba(4,40,50,0.65)]">
      <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-40" />
      <span aria-hidden className="pointer-events-none absolute -right-16 -top-24 h-56 w-56 rounded-full bg-emerald-400/25 blur-3xl" />
      <span aria-hidden className="pointer-events-none absolute -left-10 -bottom-24 h-48 w-48 rounded-full bg-amber-400/20 blur-3xl" />
      <div className="relative mx-auto flex h-[60px] max-w-6xl items-center justify-between gap-3 px-3 md:h-[68px] md:px-4">
        <button onClick={() => { setView("home"); setMenuOpen(false); }} className="flex min-w-0 items-center gap-2.5 text-left md:gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-lg shadow-orange-500/40 ring-2 ring-white/30 md:h-11 md:w-11 md:rounded-2xl [&_svg]:h-5 [&_svg]:w-5 md:[&_svg]:h-6 md:[&_svg]:w-6">
            <Building2 size={24} />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[16px] font-bold leading-tight tracking-tight md:text-xl">স্মার্ট ব্যাচেলর হোম</span>
            <span className="hidden text-xs font-medium text-teal-100/90 md:block">পরিচালিত ব্যাচেলর আবাসন · থাকা · ডাইনিং · ওয়াইফাই</span>
          </span>
        </button>
        {/* Three-bar (hamburger) — শুধু Android/mobile-এ */}
        <button type="button" onClick={() => setMenuOpen(true)}
          aria-label="মেনু খুলুন" aria-expanded={menuOpen}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25 transition hover:bg-white/25 active:scale-95 md:hidden">
          <Menu size={24} />
        </button>
      </div>
    </header>
    {/* Mobile drawer menu — সব tab/section এক জায়গায় */}
    {menuOpen && (
      <div className="no-print fixed inset-0 z-[55] md:hidden" role="dialog" aria-modal="true" aria-label="মেনু">
        <button type="button" aria-label="মেনু বন্ধ করুন" onClick={() => setMenuOpen(false)}
          className="animate-fade absolute inset-0 h-full w-full bg-[#06202e]/60 backdrop-blur-[2px]" />
        <div className="animate-drawer absolute inset-y-0 right-0 flex w-[85%] max-w-[330px] flex-col bg-[#fbfdfd] shadow-2xl">
          <div className="relative overflow-hidden bg-gradient-to-br from-[#07263d] via-[#0a4a56] to-[#0e7c6b] px-4 py-4 text-white">
            <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-40" />
            <div className="relative flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-lg ring-2 ring-white/30">
                  <Building2 size={21} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-bold leading-tight">স্মার্ট ব্যাচেলর হোম</span>
                  <span className="block truncate text-xs font-medium text-teal-100/90">
                    {actor
                      ? `${actorName}${actorName !== actor ? ` (${actor})` : ""}${editorProfile ? ` · ${editorProfile.email}` : ""}`
                      : "পরিচালিত ব্যাচেলর আবাসন"}
                  </span>
                </span>
              </div>
              <button type="button" onClick={() => setMenuOpen(false)} aria-label="মেনু বন্ধ করুন"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 transition hover:bg-white/30 active:scale-95">
                <X size={20} />
              </button>
            </div>
            {actor && saveStatus && (
              <span className={`relative mt-3 inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${saveStatus.cls}`}>
                {saveStatus.label}
              </span>
            )}
          </div>
          <nav className="min-h-0 flex-1 overflow-y-auto p-3" aria-label="মেনু">
            {actor ? (
              <>
                <p className="px-2 pb-1.5 pt-1 text-xs font-bold uppercase tracking-wide text-slate-400">অ্যাডমিন মেনু</p>
                <div className="space-y-1">
                  {tabs.map((t) => {
                    const badge = tabBadge(t.id);
                    const active = view === "editor" && tab === t.id;
                    return (
                      <button key={t.id} type="button" onClick={() => goTabMobile(t.id)}
                        className={drawerItemCls(active)} aria-current={active ? "page" : undefined}>
                        <t.icon size={19} className="shrink-0" />
                        <span className="min-w-0 flex-1 truncate">{t.label}</span>
                        {badge > 0 && (
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold leading-4 ${active ? "bg-white/25 text-white" : t.id === "tickets" ? "bg-red-100 text-red-700" : "bg-teal-100 text-teal-800"}`}>
                            {bnNum(badge)}
                          </span>
                        )}
                        <ChevronRight size={16} className={active ? "text-white/70" : "text-slate-300"} />
                      </button>
                    );
                  })}
                </div>
                <p className="px-2 pb-1.5 pt-4 text-xs font-bold uppercase tracking-wide text-slate-400">অন্যান্য</p>
                <div className="space-y-1">
                  <button type="button" onClick={() => goViewMobile("home")}
                    className={drawerItemCls(view === "home")}>
                    <Home size={19} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate">প্রথম পেজ</span>
                    <ChevronRight size={16} className="text-slate-300" />
                  </button>
                  <button type="button" onClick={() => goViewMobile("portal")}
                    className={drawerItemCls(view === "portal")}>
                    <UserRound size={19} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate">বর্ডার পোর্টাল</span>
                    <ChevronRight size={16} className="text-slate-300" />
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-1">
                {publicMenu.map((m) => (
                  <button key={m.view} type="button" onClick={() => goViewMobile(m.view)}
                    className={drawerItemCls(view === m.view)}
                    aria-current={view === m.view ? "page" : undefined}>
                    <m.icon size={19} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{m.label}</span>
                    <ChevronRight size={16} className={view === m.view ? "text-white/70" : "text-slate-300"} />
                  </button>
                ))}
              </div>
            )}
          </nav>
          {actor && (
            <div className="border-t border-slate-100 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button type="button"
                onClick={() => { setMenuOpen(false); cloudLogout(); }}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 font-bold text-red-700 transition active:scale-[0.99]">
                <LogOut size={18} /> লগআউট
              </button>
            </div>
          )}
        </div>
      </div>
    )}
    </>
  );

  const storageBanner = storageBlocked ? (
    <div className="no-print bg-red-700 px-4 py-3 text-center text-sm font-medium text-white">
      এই ব্রাউজারে আগের তথ্য পড়া যাচ্ছে না, তাই নতুন তথ্য সংরক্ষণ বন্ধ রাখা হয়েছে যাতে পুরোনো তথ্য মুছে না যায়।
      ব্যাকআপ ফাইল থাকলে অ্যাডমিন লগইন → সেটিংস থেকে ফিরিয়ে আনুন।{" "}
      <button className="font-bold underline" onClick={() => {
        if (confirm("শূন্য থেকে নতুন করে শুরু করবেন? পুরোনো তথ্যের একটি কপি ব্রাউজারে রাখা আছে।")) {
          setStorageBlocked(false);
          showToast("নতুন করে শুরু করা হয়েছে।");
        }
      }}>শূন্য থেকে শুরু করুন</button>
    </div>
  ) : null;

  const toastEl = toast ? (
    <div role="status" aria-live="polite" className="animate-toast no-print fixed bottom-24 left-1/2 md:bottom-4 z-[60] flex w-auto max-w-[92%] -translate-x-1/2 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0a2e4a] to-[#0e7c6b] px-4 py-2.5 text-center text-sm font-bold text-white shadow-2xl ring-1 ring-white/25 sm:max-w-md">
      <CheckCircle2 size={17} className="shrink-0 text-emerald-300" /> {toast}
    </div>
  ) : null;

  // Refresh-এর পর মনে রাখা page ফিরে আসার আগের মুহূর্তে প্রথম
  // page ঝলক দেখাবে না — সরাসরি আগের page-ই খুলবে।
  if (!viewRestored) {
    return (
      <div className="min-h-screen">
        {header}{storageBanner}
        <main className="mx-auto max-w-md px-3 py-10 text-center font-bold text-slate-600">
          লোড হচ্ছে…
        </main>
      </div>
    );
  }

  // ---------- Password reset / invite link: set a new password ----------
  if (CLOUD_MODE && passwordRecovery) {
    return (
      <div className="min-h-screen">
        {header}{storageBanner}
        <main className="mx-auto max-w-md px-3 py-3 sm:px-4 sm:py-6">
          <SetPasswordForm
            showToast={showToast}
            onDone={() => {
              setPasswordRecovery(false);
              window.history.replaceState(null, "", window.location.pathname);
              setView("editor");
            }}
          />
        </main>
        {toastEl}
      </div>
    );
  }

  // ---------- Public landing ----------
  if (view === "home") {
    const facilities = [
      { icon: BedDouble, title: "আরামে থাকা", text: "পরিপাটি রুমে গুছিয়ে থাকুন।", tile: "from-teal-500 to-emerald-600", glow: "bg-emerald-400/25" },
      { icon: UtensilsCrossed, title: "ডাইনিং ব্যবস্থা", text: "যত মিল, তত হিসাব — স্বচ্ছ।", tile: "from-amber-500 to-orange-600", glow: "bg-orange-400/25" },
      { icon: Wifi, title: "ওয়াইফাই সংযোগ", text: "পড়াশোনা ও কাজের জন্য ইন্টারনেট।", tile: "from-sky-500 to-blue-600", glow: "bg-sky-400/25" },
      { icon: ShieldCheck, title: "যত্ন ও পরিচ্ছন্নতা", text: "পরিচ্ছন্ন, যত্নে পরিচালিত আবাসন।", tile: "from-violet-500 to-purple-600", glow: "bg-violet-400/25" },
    ];
    const pubSettings = CLOUD_MODE && publicSettings && !actor
      ? { ...state.settings, ...publicSettings }
      : state.settings;
    // খালি সিট auto: মোট সিট − সক্রিয় বর্ডার। Cloud-এ login ছাড়া
    // public_settings RPC থেকে শুধু সংখ্যা দুটো আসে, নাম আসে না।
    const totalSeats = Math.max(0, Math.floor(Number(pubSettings.totalSeats) || 0));
    const activeBoarders = CLOUD_MODE && publicSettings && !actor
      ? Math.max(0, Math.floor(Number(publicSettings.activeBoarders) || 0))
      : state.boarders.filter((b) => b.status === "active").length;
    const vacantSeats = Math.max(0, totalSeats - activeBoarders);
    return (
      <div className="min-h-screen">
        {header}{storageBanner}
        <main className="mx-auto max-w-6xl px-3 pb-10 sm:px-4 sm:pb-16">
          {/* Hero */}
          <section className="animate-rise relative mt-3 overflow-hidden rounded-[24px] bg-gradient-to-br from-[#07263d] via-[#0a4a56] to-[#0e7c6b] px-4 py-6 text-center text-white shadow-[0_28px_60px_-24px_rgba(6,60,60,0.65)] sm:mt-5 sm:rounded-[30px] sm:px-10 sm:py-10">
            <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-50" />
            <span aria-hidden className="animate-float pointer-events-none absolute -left-14 -top-14 h-52 w-52 rounded-full bg-teal-300/25 blur-3xl" />
            <span aria-hidden className="animate-float pointer-events-none absolute -bottom-20 -right-10 h-64 w-64 rounded-full bg-amber-400/30 blur-3xl" />
            <span aria-hidden className="pointer-events-none absolute right-[12%] top-8 hidden text-white/20 lg:block"><Home size={120} strokeWidth={0.7} /></span>
            <div className="relative">
              <span className="glass inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold text-teal-50 sm:px-3.5 sm:py-1.5 sm:text-[13px]">
                <Sparkles size={15} className="text-amber-300" /> পরিচালিত ব্যাচেলর আবাসন
              </span>
              <h1 className="mx-auto mt-3 max-w-2xl text-[27px] font-bold leading-[1.18] tracking-tight sm:mt-4 sm:text-4xl sm:leading-[1.15]">
                স্মার্ট ব্যাচেলর হোমে <span className="bg-gradient-to-r from-amber-300 to-orange-300 bg-clip-text text-transparent">স্বাগতম</span>
              </h1>
              <p className="mx-auto mt-2.5 max-w-2xl text-[15px] leading-relaxed text-teal-50/95 sm:mt-4 sm:text-[17px]">
                থাকা, ডাইনিং আর ওয়াইফাই — সব এক ঠিকানায়।
              </p>
              <div className="mt-5 grid grid-cols-2 gap-2.5 sm:mt-8 sm:flex sm:flex-wrap sm:justify-center sm:gap-3">
                <button className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3 py-2 text-[15px] font-bold text-white shadow-lg shadow-orange-600/35 transition hover:brightness-110 active:scale-[0.98] sm:px-5" onClick={() => setView("portal")}>
                  <UserRound size={19} /> বর্ডার পোর্টাল <ArrowRight size={17} />
                </button>
                <button className="glass inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[15px] font-bold text-white transition hover:bg-white/25 active:scale-[0.98] sm:px-5" onClick={() => setView("editor")}>
                  <KeyRound size={19} /> অ্যাডমিন লগইন
                </button>
                <button className="glass inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[15px] font-bold text-white transition hover:bg-white/25 active:scale-[0.98] sm:px-5" onClick={() => setView("guide")}>
                  <BookOpen size={19} /> গাইডলাইন বুক
                </button>
              </div>
            </div>
          </section>

          {/* Facilities */}
          <section className="stagger mt-3.5 grid grid-cols-2 gap-2.5 sm:mt-6 sm:gap-4 lg:grid-cols-4">
            {facilities.map((f) => (
              <div key={f.title} className="card-lift relative overflow-hidden rounded-2xl border border-white/70 bg-white/95 p-3.5 shadow-[0_12px_32px_-20px_rgba(8,47,73,0.35)] ring-1 ring-slate-900/[0.04] sm:p-5">
                <span aria-hidden className={`pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full ${f.glow} blur-2xl`} />
                <span className={`relative mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${f.tile} text-white shadow-lg sm:mb-4 sm:h-14 sm:w-14 sm:rounded-2xl [&_svg]:h-[21px] [&_svg]:w-[21px] sm:[&_svg]:h-[27px] sm:[&_svg]:w-[27px]`}>
                  <f.icon size={27} />
                </span>
                <h2 className="relative text-[15px] font-bold text-slate-900 sm:text-lg">{f.title}</h2>
                <p className="relative mt-1 text-[13px] leading-snug text-slate-600 sm:mt-1.5 sm:text-base sm:leading-relaxed">{f.text}</p>
              </div>
            ))}
          </section>

          {/* Vacancy + contact */}
          <section className="mt-3.5 grid gap-2.5 sm:mt-6 sm:gap-4 lg:grid-cols-2">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500 p-4 text-white shadow-[0_20px_48px_-20px_rgba(234,88,12,0.65)] sm:p-7">
              <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-40" />
              <span aria-hidden className="pointer-events-none absolute -bottom-14 -right-8 text-white/15"><BedDouble size={150} strokeWidth={0.8} /></span>
              <div className="relative">
                <h2 className="flex items-center gap-2.5 text-xl font-bold">
                  <span className="glass flex h-10 w-10 items-center justify-center rounded-xl"><BedDouble size={20} /></span>
                  খালি সিট
                </h2>
                {totalSeats > 0 ? (
                  vacantSeats > 0 ? (
                    <p className="mt-3 text-[16px] leading-relaxed text-white/95">
                      খালি সিট: <span className="text-2xl font-bold">{bnNum(vacantSeats)}টি</span>
                    </p>
                  ) : (
                    <p className="mt-3 text-[16px] leading-relaxed text-white/95">
                      এখন কোনো সিট খালি নেই।
                    </p>
                  )
                ) : (
                  <p className="mt-3 text-[16px] leading-relaxed text-white/95">
                    খালি সিট আছে কিনা জানতে যোগাযোগ করুন।
                  </p>
                )}
                {(pubSettings.phone || pubSettings.whatsapp) && (
                  <div className="mt-5 flex flex-wrap gap-2.5">
                    {pubSettings.phone && (
                      <a href={`tel:${pubSettings.phone}`} className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-[15px] font-bold text-orange-600 shadow-md transition hover:bg-orange-50 active:scale-[0.98]">
                        <Phone size={17} /> কল করুন
                      </a>
                    )}
                    {pubSettings.whatsapp && (
                      <a href={waLink(pubSettings.whatsapp)} target="_blank" rel="noreferrer" className="glass inline-flex min-h-[42px] items-center gap-1.5 rounded-lg px-4 py-2 text-[15px] font-bold text-white transition hover:bg-white/25 active:scale-[0.98]">
                        <MessageCircle size={17} /> WhatsApp
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className={`${cardCls} card-lift`}>
              <h2 className="mb-4 flex items-center gap-2.5 text-xl font-bold text-slate-900">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-600 to-emerald-600 text-white shadow-md shadow-emerald-600/30">
                  <MapPin size={20} />
                </span>
                যোগাযোগ
              </h2>
              <div className="space-y-3">
                {pubSettings.address && (
                  <p className="flex items-start gap-3 rounded-2xl bg-teal-50/80 px-4 py-3 font-medium text-slate-800">
                    <MapPin size={19} className="mt-0.5 shrink-0 text-teal-700" /> {pubSettings.address}
                  </p>
                )}
                {pubSettings.phone && (
                  <a href={`tel:${pubSettings.phone}`} className="flex items-center gap-3 rounded-2xl bg-sky-50 px-4 py-3 font-bold text-sky-900 transition hover:bg-sky-100">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow"><Phone size={17} /></span>
                    {pubSettings.phone}
                    <ChevronRight size={17} className="ml-auto text-sky-400" />
                  </a>
                )}
                {pubSettings.whatsapp && (
                  <a href={waLink(pubSettings.whatsapp)} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl bg-emerald-50 px-4 py-3 font-bold text-emerald-900 transition hover:bg-emerald-100">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-green-600 text-white shadow"><MessageCircle size={17} /></span>
                    WhatsApp: {pubSettings.whatsapp}
                    <ChevronRight size={17} className="ml-auto text-emerald-400" />
                  </a>
                )}
                {!pubSettings.address && !pubSettings.phone && !pubSettings.whatsapp && (
                  <p className="rounded-2xl bg-slate-50 px-4 py-3 text-slate-600">যোগাযোগের তথ্য শীঘ্রই যোগ করা হবে।</p>
                )}
              </div>
            </div>
          </section>
        </main>
        <footer className="no-print bg-gradient-to-r from-[#07263d] via-[#0a4152] to-[#0c6e5f] py-5 pb-24 text-center text-white sm:py-6 sm:pb-6">
          <p className="flex items-center justify-center gap-2 text-lg font-bold">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 shadow"><Building2 size={17} /></span>
            স্মার্ট ব্যাচেলর হোম
          </p>
        </footer>
        {(pubSettings.phone || pubSettings.whatsapp) && (
          <div className="no-print fixed inset-x-0 bottom-0 z-40 flex gap-2.5 border-t border-white/60 bg-white/90 p-3 shadow-[0_-10px_30px_-14px_rgba(8,47,73,0.4)] backdrop-blur sm:hidden">
            {pubSettings.phone && (
              <a href={`tel:${pubSettings.phone}`}
                 className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-600 text-[15px] font-bold text-white shadow-lg shadow-emerald-700/30">
                <Phone size={18} /> কল করুন
              </a>
            )}
            {pubSettings.whatsapp && (
              <a href={waLink(pubSettings.whatsapp)} target="_blank" rel="noreferrer"
                 className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 text-[15px] font-bold text-white shadow-lg shadow-emerald-600/30">
                <MessageCircle size={18} /> WhatsApp
              </a>
            )}
          </div>
        )}
        {toastEl}
      </div>
    );
  }

  // ---------- বর্ডার registration (public, login ছাড়া) ----------
  if (view === "register") {
    const submitRegistration = async (b: Boarder): Promise<boolean> => {
      const payload = {
        name: b.name, mobile: b.mobile, facebook: b.facebook, nid: b.nid,
        photo: b.photo, emergency: b.emergency, joinDate: b.joinDate,
        flatNumber: b.flatNumber, roomName: b.roomName, rent: b.rent,
        wifi: b.wifi, dining: b.dining, deposit: b.deposit,
        remarks: b.remarks,
      };
      if (CLOUD_MODE) {
        try {
          const res = await submitRegistrationRequest(payload);
          if (res === "duplicate") {
            showToast("এই NID বা WhatsApp নম্বরে আগেই বর্ডার/registration আছে — আবার registration করা যাবে না। তথ্য ভুল হলে অফিসে যোগাযোগ করুন।");
            return false;
          }
          if (res !== "ok") {
            showToast("Registration পাঠানো যায়নি — সব ঘর ঠিকমতো পূরণ করে আবার চেষ্টা করুন।");
            return false;
          }
        } catch {
          showToast("সার্ভারে যোগাযোগ করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।");
          return false;
        }
        setRegDoneName(b.name);
        return true;
      }
      if (registrationDuplicate(state, b.nid, b.mobile)) {
        showToast("এই NID বা WhatsApp নম্বরে আগেই বর্ডার/registration আছে — আবার registration করা যাবে না। তথ্য ভুল হলে অফিসে যোগাযোগ করুন।");
        return false;
      }
      const now = new Date().toISOString();
      const req: RegistrationRequest = {
        id: uid(), ...payload, status: "pending",
        createdAt: now, updatedAt: now,
        reviewedBy: "", reviewedAt: "", boarderId: "",
      };
      commit((st) => {
        st.registrationRequests = [req, ...(st.registrationRequests || [])];
        return st;
      }, {
        summary: `নতুন registration request: ${b.name} (ফ্ল্যাট ${b.flatNumber} · রুম ${b.roomName})`,
        actorName: b.name,
      });
      setRegDoneName(b.name);
      return true;
    };
    return (
      <div className="min-h-screen">
        {header}{storageBanner}
        <main className="mx-auto max-w-3xl px-3 py-4 pb-10 sm:px-4 sm:py-6 sm:pb-16">
          <button className="no-print mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 active:scale-[0.98]" onClick={() => setView("portal")}>
            <ArrowLeft size={17} /> বর্ডার পোর্টালে ফিরুন
          </button>
          {regDoneName ? (
            <div className={`${cardCls} animate-rise py-6 text-center sm:py-8`}>
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-[18px] bg-gradient-to-br from-emerald-500 to-green-600 text-white shadow-xl shadow-emerald-600/30 sm:h-[72px] sm:w-[72px] sm:rounded-[22px]">
                <CheckCircle2 size={34} />
              </span>
              <h1 className="mt-3 text-lg font-bold text-slate-900 sm:mt-4 sm:text-xl">
                ধন্যবাদ, {regDoneName} — registration request পৌঁছেছে
              </h1>
              <p className="mx-auto mt-1.5 max-w-md leading-relaxed text-slate-600">
                অফিস থেকে যাচাই করে approve করা হলে আপনার WhatsApp নম্বরে
                বর্ডার পোর্টালের <b>User ID</b> আর <b>login PIN</b> পাঠানো হবে।
                ততক্ষণ অপেক্ষা করুন — একই তথ্য দিয়ে আবার registration করবেন না।
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button className={btnAccent} onClick={() => setView("portal")}>
                  <UserRound size={17} /> বর্ডার পোর্টাল
                </button>
                <button className={btnGhost} onClick={() => setView("home")}>
                  <Home size={17} /> প্রথম পেজ
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-4">
                <PageTitle icon={ClipboardList} title="স্মার্ট হোমে যোগ দিন" chip="from-teal-600 to-emerald-600"
                  sub="তথ্য দিয়ে যোগ দিন — approve হলে WhatsApp-এ User ID ও PIN যাবে।" />
              </div>
              <BoarderForm
                initial={null}
                state={{ ...initialState(), boarders: [] }}
                inline
                title="স্মার্ট হোমে যোগ দিন"
                submitLabel="স্মার্ট হোমে যোগ দিন"
                note="তথ্যগুলো শুধু অফিসের কাছেই যাবে। সব ঘরে আসল তথ্য দিন — কোনো ঘর skip করা যাবে না, শুধু ছবি ঐচ্ছিক। Approve হলে আপনার WhatsApp নম্বরে বর্ডার পোর্টালের User ID ও login PIN পাঠানো হবে — তাই WhatsApp নম্বরটা ঠিকমতো বসান।"
                strictRegistration
                onClose={() => setView("portal")}
                onSave={submitRegistration}
              />
              <p className="mt-4 text-center text-[15px] text-slate-600">
                আগেই বর্ডার হয়ে থাকলে{" "}
                <button type="button" className="font-bold text-teal-800 underline" onClick={() => setView("portal")}>
                  বর্ডার পোর্টালে login করুন
                </button>
              </p>
            </>
          )}
        </main>
        {toastEl}
      </div>
    );
  }

  // ---------- Guideline book (before login) ----------
  if (view === "guide") {
    return (
      <div className="min-h-screen">
        {header}{storageBanner}
        <main className="mx-auto max-w-3xl px-3 py-4 pb-10 sm:px-4 sm:py-6 sm:pb-16">
          <button className="no-print mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 active:scale-[0.98]" onClick={() => setView("home")}>
            <ArrowLeft size={17} /> প্রথম পেজে ফিরুন
          </button>
          <GuidelineBook onPortal={() => setView("portal")} onEditor={() => setView("editor")} />
        </main>
        {toastEl}
      </div>
    );
  }

  // ---------- Boarder portal ----------
  if (view === "portal") {
    const cloudPortalLogin = async (username: string, pin: string): Promise<boolean> => {
      try {
        const data = await portalLogin(username, pin);
        if (!data) return false;
        const migrated = migrateState(data);
        if (!migrated || !migrated.boarders.length) return false;
        portalCredsRef.current = { username, pin };
        setPortalCloudState(migrated);
        setPortalBoarderId(migrated.boarders[0].id);
        return true;
      } catch {
        showToast("সার্ভারে যোগাযোগ করা যায়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।");
        return false;
      }
    };
    const portalState = CLOUD_MODE && portalCloudState ? portalCloudState : state;
    // Portal-এর paidOf/diningOf/dueOf portalState দিয়েই হিসাব করবে
    const pPaidOf = (entry: BillingEntry) => portalState.payments
      .filter((x) => x.monthId === entry.monthId && x.boarderId === entry.boarderId)
      .reduce((sum, x) => sum + x.amount, 0);
    const pDiningOf = (entry: BillingEntry) => {
      const m = portalState.months.find((x) => x.id === entry.monthId);
      return diningCharge(entry.mealCount, m ? m.mealRate : 0, entry.diningEnabled);
    };
    const pDueOf = (entry: BillingEntry) => {
      const m = portalState.months.find((x) => x.id === entry.monthId);
      return ledgerDue({
        previousDue: entry.previousDue, runningRent: entry.runningRent,
        wifiBill: entry.wifiBill, mealCount: entry.mealCount,
        mealRate: m ? m.mealRate : 0, diningEnabled: entry.diningEnabled,
        paid: pPaidOf(entry),
      });
    };
    return (
      <div className="min-h-screen">
        {header}{storageBanner}
        <main className="mx-auto max-w-4xl px-3 py-3 pb-8 sm:px-4 sm:py-5 sm:pb-10">
          {!portalBoarderId && (
            <button className="no-print mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 active:scale-[0.98]" onClick={() => setView("home")}>
              <ArrowLeft size={17} /> প্রথম পেজে ফিরুন
            </button>
          )}
          <PortalView
            state={portalState} boarderId={portalBoarderId}
            cloudMode={CLOUD_MODE}
            pinSet={CLOUD_MODE ? (portalCloudState ? true : publicSettings ? publicSettings.pinSet : null) : Boolean(state.settings.pin)}
            onCloudLogin={cloudPortalLogin}
            onLogin={(id: string) => {
              setPortalBoarderId(id);
              // Refresh-এ পোর্টালেই থাকবে (PIN মনে রাখা হয় না,
              // আবার login করতে হবে — নিরাপত্তার জন্য)।
              try { localStorage.setItem(VIEW_KEY, JSON.stringify({ view: "portal", tab })); } catch { /* ignore */ }
            }}
            onLogout={() => {
              setPortalBoarderId(null); setPortalCloudState(null);
              portalCredsRef.current = null;
              clearSavedView();
            }}
            paidOf={pPaidOf} diningOf={pDiningOf} dueOf={pDueOf}
            onTicket={async (category: string, description: string) => {
              if (CLOUD_MODE) {
                const creds = portalCredsRef.current;
                if (!creds) return false;
                try {
                  const ok = await portalSubmitTicket(creds.username, creds.pin, category, description);
                  if (!ok) { showToast("অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।"); return false; }
                  showToast("আপনার অনুরোধ পাঠানো হয়েছে।");
                  await cloudPortalLogin(creds.username, creds.pin);
                  return true;
                } catch {
                  showToast("সার্ভারে যোগাযোগ করা যায়নি। আবার চেষ্টা করুন।");
                  return false;
                }
              }
              const b = boarderById(portalBoarderId);
              if (!b) return false;
              const t: Ticket = {
                id: uid(), boarderId: b.id,
                locationSnapshot: `ফ্ল্যাট ${b.flatNumber} · রুম ${b.roomName}`,
                category, description, status: "pending", editorNote: "",
                createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
              };
              commit((st) => { st.tickets.unshift(t); return st; },
                { summary: `অভিযোগ/অনুরোধ: ${b.name} (${category})`, actorName: b.name });
              showToast("আপনার অনুরোধ পাঠানো হয়েছে।");
              return true;
            }}
            onMoneyRequest={async (amount: number, method: "bkash" | "nagad", trxId: string, senderNumber: string, note: string) => {
              if (CLOUD_MODE) {
                const creds = portalCredsRef.current;
                if (!creds) return false;
                try {
                  const res = await portalSubmitMoneyRequest(
                    creds.username, creds.pin, amount, method, trxId, senderNumber, note);
                  if (res === "duplicate") {
                    showToast("এই transaction ID দিয়ে আগেই request/আদায় হয়েছে — একই ID দুইবার পাঠানো যাবে না। ID ঠিক আছে কিনা দেখুন।");
                    return false;
                  }
                  if (res !== "ok") {
                    showToast("Request পাঠানো যায়নি — পরিমাণ, transaction ID আর পাঠানো নম্বর ঠিকমতো বসিয়ে আবার চেষ্টা করুন।");
                    return false;
                  }
                  showToast("Send Money Request পাঠানো হয়েছে — Admin যাচাই করে approve করলেই হিসাবে যোগ হবে।");
                  await cloudPortalLogin(creds.username, creds.pin);
                  return true;
                } catch {
                  showToast("সার্ভারে যোগাযোগ করা যায়নি। আবার চেষ্টা করুন।");
                  return false;
                }
              }
              const b = boarderById(portalBoarderId);
              if (!b) return false;
              if (trxIdTaken(state, trxId)) {
                showToast("এই transaction ID দিয়ে আগেই request/আদায় হয়েছে — একই ID দুইবার পাঠানো যাবে না। ID ঠিক আছে কিনা দেখুন।");
                return false;
              }
              const now = new Date().toISOString();
              const req: MoneyRequest = {
                id: uid(), boarderId: b.id,
                locationSnapshot: `ফ্ল্যাট ${b.flatNumber} · রুম ${b.roomName}`,
                amount, method, trxId, senderNumber, note,
                status: "pending", createdAt: now, updatedAt: now,
                reviewedBy: "", reviewedAt: "", receiptNo: "", monthId: "",
              };
              commit((st) => {
                st.moneyRequests = [req, ...(st.moneyRequests || [])];
                return st;
              }, {
                summary: `Send Money Request: ${b.name} ${money(amount)} (${methodLabel(method)}, TrxID ${trxId})`,
                actorName: b.name,
              });
              showToast("Send Money Request পাঠানো হয়েছে — Admin যাচাই করে approve করলেই হিসাবে যোগ হবে।");
              return true;
            }}
            onMeal={async (date: string, lunch: boolean, dinner: boolean) => {
              const count = (lunch ? 1 : 0) + (dinner ? 1 : 0);
              const offText = !lunch && !dinner ? "দুপুর+রাত দুটোই বন্ধ"
                : !lunch ? "দুপুর বন্ধ, রাত চালু"
                : !dinner ? "রাত বন্ধ, দুপুর চালু" : "দুপুর+রাত দুটোই চালু";
              if (CLOUD_MODE) {
                const creds = portalCredsRef.current;
                if (!creds) return false;
                try {
                  const res = await portalSubmitMeal(creds.username, creds.pin, date, lunch, dinner);
                  if (res === "locked") {
                    showToast("এই মাসের হিসাব লক করা আছে — মিল বন্ধ/চালু করা যাবে না। দরকার হলে অফিসে জানান।");
                    return false;
                  }
                  if (res === "dining_off") {
                    showToast("আপনার ডাইনিং বন্ধ আছে — মিল বন্ধ/চালু করা যাবে না। অফিসে যোগাযোগ করুন।");
                    return false;
                  }
                  if (res !== "ok") {
                    showToast("মিলের অবস্থা জমা দেওয়া যায়নি — আবার চেষ্টা করুন। বিগত তারিখের মিল বদলানো যায় না।");
                    return false;
                  }
                  showToast(`${fmtDate(date)} — ${offText} (${bnNum(count)} মিল) জমা হয়েছে।`);
                  await cloudPortalLogin(creds.username, creds.pin);
                  return true;
                } catch {
                  showToast("সার্ভারে যোগাযোগ করা যায়নি। আবার চেষ্টা করুন।");
                  return false;
                }
              }
              const b = boarderById(portalBoarderId);
              if (!b) return false;
              if (!b.dining) {
                showToast("আপনার ডাইনিং বন্ধ আছে — মিল বন্ধ/চালু করা যাবে না। অফিসে যোগাযোগ করুন।");
                return false;
              }
              if (date < todayISO()) {
                showToast("বিগত তারিখের মিল বদলানো যায় না — ভুল থাকলে অফিসে জানান।");
                return false;
              }
              const [y, mo] = date.split("-").map(Number);
              const targetMonth = state.months.find((m) => m.year === y && m.month === mo);
              const targetEntry = targetMonth
                ? state.entries.find((e) => e.monthId === targetMonth.id && e.boarderId === b.id)
                : undefined;
              if (targetEntry && targetEntry.diningEnabled === false) {
                showToast("এই মাসে আপনার ডাইনিং বন্ধ আছে — মিল বন্ধ/চালু করা যাবে না। অফিসে যোগাযোগ করুন।");
                return false;
              }
              if (targetMonth?.locked) {
                showToast("এই মাসের হিসাব লক করা আছে — মিল বন্ধ/চালু করা যাবে না। দরকার হলে অফিসে জানান।");
                return false;
              }
              const now = new Date().toISOString();
              commit((st) => {
                // আগে আজ পর্যন্ত auto মিল জমা, তারপর বন্ধ/চালুর
                // বদলটুকু (delta) — Admin হাতে বসানো মিল সংখ্যা
                // (অতিরিক্ত/guest মিলসহ) মুছবে না।
                accrueAutoMeals(st, todayISO(), b.id);
                const existing = (st.mealEntries || []).find(
                  (x) => x.boarderId === b.id && x.date === date);
                const isToday = date === todayISO();
                const delta = isToday && existing?.accrued
                  ? count - existing.count : 0;
                if (existing) {
                  st.mealEntries = st.mealEntries.map((x) =>
                    x.id === existing.id
                      ? { ...x, lunch, dinner, count, updatedAt: now } : x);
                } else {
                  st.mealEntries = [{
                    id: uid(), boarderId: b.id, date, count, lunch, dinner,
                    accrued: false, createdAt: now, updatedAt: now,
                  }, ...(st.mealEntries || [])];
                }
                if (targetMonth && delta !== 0) {
                  st.entries = st.entries.map((e) =>
                    e.monthId === targetMonth.id && e.boarderId === b.id
                      ? { ...e, mealCount: Math.max(0, e.mealCount + delta) }
                      : e);
                }
                return st;
              }, {
                summary: `পোর্টাল থেকে মিল: ${b.name} — ${fmtDate(date)} ${offText} (${bnNum(count)} মিল)`,
                actorName: b.name,
              });
              showToast(`${fmtDate(date)} — ${offText} (${bnNum(count)} মিল) জমা হয়েছে।`);
              return true;
            }}
            showToast={showToast}
            onRegister={() => { setRegDoneName(null); setView("register"); }}
          />
        </main>
        {toastEl}
      </div>
    );
  }

  // ---------- Editor ----------
  if (CLOUD_MODE && !actor) {
    return (
      <div className="min-h-screen">
        {header}{storageBanner}
        <main className="mx-auto max-w-md px-3 py-3 sm:px-4 sm:py-6">
          <button className="no-print mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 active:scale-[0.98]" onClick={() => setView("home")}>
            <ArrowLeft size={17} /> প্রথম পেজে ফিরুন
          </button>
          <EditorLoginForm
            authChecked={authChecked}
            cloudError={cloudError}
            showToast={showToast}
          />
        </main>
        {toastEl}
      </div>
    );
  }
  if (!actor) {
    const actorStyles: Record<Actor, { tile: string; ring: string; note: string }> = {
      "Admin": { tile: "from-amber-500 to-orange-600", ring: "hover:border-amber-400 hover:bg-amber-50/70", note: "হিসাবের সব কাজ + Admin/Moderator নিয়োগ ও বাদ" },
      "Moderator": { tile: "from-teal-500 to-emerald-600", ring: "hover:border-teal-400 hover:bg-teal-50/70", note: "হিসাবের সব কাজ" },
    };
    return (
      <div className="min-h-screen">
        {header}{storageBanner}
        <main className="mx-auto max-w-md px-3 py-3 sm:px-4 sm:py-6">
          <button className="no-print mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 active:scale-[0.98]" onClick={() => setView("home")}>
            <ArrowLeft size={17} /> প্রথম পেজে ফিরুন
          </button>
          <div className="animate-rise overflow-hidden rounded-[28px] border border-white/70 bg-white/95 shadow-[0_24px_56px_-22px_rgba(8,47,73,0.45)] ring-1 ring-slate-900/[0.04]">
            <div className="relative overflow-hidden bg-gradient-to-br from-[#07263d] via-[#0a4a56] to-[#0e7c6b] px-5 py-4 text-white sm:px-6">
              <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-50" />
              <span aria-hidden className="pointer-events-none absolute -right-10 -top-14 h-40 w-40 rounded-full bg-amber-400/30 blur-3xl" />
              <div className="relative flex items-center gap-3.5">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-xl shadow-orange-600/40 ring-2 ring-white/30">
                  <KeyRound size={24} />
                </span>
                <div className="min-w-0">
                  <h1 className="text-xl font-bold leading-tight">অ্যাডমিন লগইন</h1>
                  <p className="mt-0.5 text-[13px] leading-snug text-teal-50/95">
                    আপনার ভূমিকা বেছে নিন।
                  </p>
                </div>
              </div>
              <p className="relative mt-3 rounded-xl bg-white/10 px-3.5 py-2 text-[13px] font-medium leading-relaxed text-teal-50 ring-1 ring-white/20">
                এখানে পাসওয়ার্ড নেই। মাঝে মাঝে ব্যাকআপ নিয়ে রাখুন।
              </p>
            </div>
            <div className="stagger space-y-2.5 p-5">
              {ACTORS.map((a) => (
                <button key={a}
                  className={`group flex w-full items-center gap-3.5 rounded-2xl border-2 border-slate-100 bg-slate-50/60 px-4 py-3.5 text-left transition active:scale-[0.99] ${actorStyles[a].ring}`}
                  onClick={() => setActor(a)}>
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${actorStyles[a].tile} text-white shadow-lg`}>
                    {a === "Admin" ? <Crown size={23} /> : <ShieldCheck size={23} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-bold text-slate-900">{a}</span>
                    <span className="block truncate text-[13px] font-medium text-slate-500">{actorStyles[a].note}</span>
                  </span>
                  <ChevronRight size={19} className="shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-teal-700" />
                </button>
              ))}
            </div>
          </div>
        </main>
        {toastEl}
      </div>
    );
  }

  if (CLOUD_MODE && cloudStatus !== "ready" && cloudStatus !== "saving") {
    return (
      <div className="min-h-screen">
        {header}{storageBanner}
        <main className="mx-auto max-w-xl px-3 py-6 sm:px-4 sm:py-14">
          <div className={`${cardCls} animate-rise text-center`}>
            <span className="mx-auto flex h-[72px] w-[72px] items-center justify-center rounded-[22px] bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-xl shadow-emerald-600/30">
              <ShieldCheck size={34} />
            </span>
            {cloudStatus === "loading" || cloudStatus === "idle" ? (
              <>
                <h1 className="mt-4 text-xl font-bold text-slate-900">অনলাইন হিসাব লোড হচ্ছে…</h1>
                <p className="mx-auto mt-1.5 max-w-md leading-relaxed text-slate-600">
                  একটু অপেক্ষা করুন। হিসাব না আসা পর্যন্ত খালি পেজ দেখানো হচ্ছে না,
                  যাতে আসল হিসাব মুছে না যায়।
                </p>
              </>
            ) : cloudStatus === "migration" ? (
              <>
                <h1 className="mt-4 text-xl font-bold text-slate-900">হিসাব অনলাইনে তুলুন</h1>
                <p className="mx-auto mt-1.5 max-w-md leading-relaxed text-slate-600">
                  অনলাইনে এখনো কোনো হিসাব নেই। {localHasData()
                    ? "এই ব্রাউজারে আগের হিসাব আছে — সেটাই অনলাইনে তুললে সব Admin/Moderator একই হিসাব দেখবেন।"
                    : "শূন্য থেকে অনলাইনে হিসাব শুরু করুন।"}
                </p>
                <div className="mt-5 flex flex-col gap-2.5">
                  {localHasData() && (
                    <button className={`${btnPrimary} min-h-[44px] w-full text-[15px]`}
                      onClick={() => {
                        if (confirm("এই ব্রাউজারের হিসাব অনলাইনে তোলা হবে। এগিয়ে যাবেন?")) {
                          finishMigration(true);
                        }
                      }}>
                      এই ব্রাউজারের হিসাব অনলাইনে তুলুন
                    </button>
                  )}
                  <button className={`${localHasData() ? btnGhost : btnPrimary} min-h-[44px] w-full text-[15px]`}
                    onClick={() => {
                      if (!localHasData() || confirm("শূন্য থেকে শুরু করলে এই ব্রাউজারের হিসাব অনলাইনে যাবে না। নিশ্চিত?")) {
                        finishMigration(false);
                      }
                    }}>
                    শূন্য থেকে অনলাইনে শুরু করুন
                  </button>
                </div>
              </>
            ) : cloudStatus === "conflict" ? (
              <>
                <h1 className="mt-4 text-xl font-bold text-slate-900">অন্য Admin/Moderator হিসাব বদলে ফেলেছেন</h1>
                <p className="mx-auto mt-1.5 max-w-md leading-relaxed text-slate-600">
                  আপনার শেষ বদলটা সংরক্ষণ হয়নি, যাতে অন্যের হিসাব মুছে না যায়।
                  নতুন হিসাব নিয়ে আবার বদলটা করুন।
                </p>
                <button className={`${btnPrimary} mt-5 min-h-[44px] w-full text-[15px]`}
                  onClick={() => loadCloud()}>
                  নতুন হিসাব লোড করুন
                </button>
                <button className={`${btnGhost} mt-3 w-full`}
                  onClick={() => downloadStateBackup(state, "unsaved-backup")}>
                  <Download size={16} /> আমার বদলের backup download করুন
                </button>
              </>
            ) : (
              <>
                <h1 className="mt-4 text-xl font-bold text-slate-900">অনলাইন হিসাব পাওয়া যায়নি</h1>
                <p className="mx-auto mt-1.5 max-w-md leading-relaxed text-slate-600">{cloudError}</p>
                <button className={`${btnPrimary} mt-5 min-h-[44px] w-full text-[15px]`}
                  onClick={() => loadCloud()}>
                  আবার চেষ্টা করুন
                </button>
              </>
            )}
            <button className={`${btnGhost} mt-3 w-full`} onClick={cloudLogout}>
              <LogOut size={16} /> লগআউট
            </button>
          </div>
        </main>
        {toastEl}
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {header}{storageBanner}
      <div className="no-print sticky top-[68px] z-30 hidden border-b border-white/60 bg-white/85 shadow-[0_10px_30px_-18px_rgba(8,47,73,0.45)] backdrop-blur-md md:block">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 pt-3">
          <p className="flex items-center gap-2 text-sm text-slate-600">
            <span className={`flex h-8 w-8 items-center justify-center rounded-xl text-white shadow ${actor === "Admin" ? "bg-gradient-to-br from-amber-500 to-orange-600" : "bg-gradient-to-br from-teal-500 to-emerald-600"}`}>
              {actor === "Admin" ? <Crown size={16} /> : <ShieldCheck size={16} />}
            </span>
            <span>লগইন করেছেন: <b className="text-slate-900">{actorName}</b>{actorName !== actor && <span className="text-slate-500"> ({actor})</span>}
              {CLOUD_MODE && editorProfile && <span className="text-slate-500"> · {editorProfile.email}</span>}
              {saveStatus && (
                <span className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${saveStatus.cls}`}>
                  {saveStatus.label}
                </span>
              )}
            </span>
          </p>
          <button className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-bold text-slate-600 shadow-sm transition hover:border-red-200 hover:text-red-700 active:scale-[0.97]"
            onClick={cloudLogout}>
            <LogOut size={15} /> লগআউট
          </button>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1.5 overflow-x-auto px-4 py-3" aria-label="অ্যাডমিন মেনু">
          {tabs.map((t) => {
            const badge = tabBadge(t.id);
            return (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`relative inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold transition active:scale-[0.97] ${
                  tab === t.id
                    ? "bg-gradient-to-r from-teal-700 to-emerald-600 text-white shadow-lg shadow-emerald-700/30"
                    : "text-slate-600 hover:bg-teal-50 hover:text-teal-900"}`}>
                <t.icon size={16} /> {t.label}
                {badge > 0 && (
                  <span className={`rounded-full px-1.5 py-px text-[11px] font-bold leading-4 ${tab === t.id ? "bg-white/25 text-white" : t.id === "tickets" ? "bg-red-100 text-red-700" : "bg-teal-100 text-teal-800"}`}>
                    {bnNum(badge)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Android: বর্তমান page + সংরক্ষণের অবস্থা এক লাইনে */}
      <div className="no-print sticky top-[60px] z-30 border-b border-white/60 bg-white/85 shadow-[0_10px_30px_-18px_rgba(8,47,73,0.45)] backdrop-blur-md md:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2">
          <p className="flex min-w-0 items-center gap-2 text-sm font-bold text-slate-800">
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white shadow ${actor === "Admin" ? "bg-gradient-to-br from-amber-500 to-orange-600" : "bg-gradient-to-br from-teal-500 to-emerald-600"}`}>
              {actor === "Admin" ? <Crown size={14} /> : <ShieldCheck size={14} />}
            </span>
            <span className="truncate">{tabs.find((t) => t.id === tab)?.label}</span>
            <span className="shrink-0 font-medium text-slate-500">· {actorName}</span>
          </p>
          {saveStatus && (
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${saveStatus.cls}`}>
              {cloudStatus === "saving" ? "সংরক্ষণ হচ্ছে…"
                : cloudStatus === "loading" ? "লোড হচ্ছে…"
                : cloudStatus === "error" ? "সংরক্ষণ হয়নি"
                : cloudStatus === "conflict" ? "মেলাতে হবে"
                : "সংরক্ষিত ✓"}
            </span>
          )}
        </div>
      </div>

      {/* Android bottom navigation: দৈনন্দিন কাজ আঙুলের কাছে,
          বাকি সব three-bar মেনুতে */}
      <nav aria-label="প্রধান মেনু"
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 shadow-[0_-10px_30px_-14px_rgba(8,47,73,0.4)] backdrop-blur-md md:hidden">
        <div className="mx-auto grid max-w-6xl grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]">
          {([
            { id: "overview" as Tab, label: "বর্ডার", icon: Users },
            { id: "ledger" as Tab, label: "হিসাব", icon: ClipboardList },
            { id: "meals" as Tab, label: "মিল", icon: UtensilsCrossed },
            { id: "tickets" as Tab, label: "চিঠি বক্স", icon: Mailbox },
          ]).map((t) => {
            const badge = t.id === "tickets" ? tabBadge("tickets") : 0;
            const active = tab === t.id;
            return (
              <button key={t.id} type="button" onClick={() => goTabMobile(t.id)}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-[60px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-bold transition active:scale-95 ${
                  active ? "text-teal-800" : "text-slate-500"}`}>
                <span className={`relative flex h-8 w-14 items-center justify-center rounded-full transition ${
                  active ? "bg-teal-100 text-teal-800" : ""}`}>
                  <t.icon size={21} />
                  {badge > 0 && (
                    <span className="absolute -right-0.5 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white">
                      {bnNum(badge)}
                    </span>
                  )}
                </span>
                {t.label}
              </button>
            );
          })}
          <button type="button" onClick={() => setMenuOpen(true)}
            aria-label="সব মেনু খুলুন"
            className={`relative flex min-h-[60px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-bold transition active:scale-95 ${
              ["flats", "expenses", "notices", "audit", "settings", "guide"].includes(tab)
                ? "text-teal-800" : "text-slate-500"}`}>
            <span className={`flex h-8 w-14 items-center justify-center rounded-full transition ${
              ["flats", "expenses", "notices", "audit", "settings", "guide"].includes(tab)
                ? "bg-teal-100 text-teal-800" : ""}`}>
              <Menu size={21} />
            </span>
            মেনু
          </button>
        </div>
      </nav>

      <main className="mx-auto max-w-6xl px-3 py-3.5 pb-28 md:px-4 md:py-5 md:pb-12">
        {CLOUD_MODE && syncError && (
          <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-red-50 px-4 py-3 font-medium text-red-800 ring-1 ring-red-200">
            <span className="min-w-0 flex-1">{syncError}</span>
            <span className="flex flex-wrap gap-2">
              <button className={btnPrimary} onClick={() => {
                saveAttemptsRef.current = { json: "", count: 0 };
                setSyncError("");
                setRetryNonce((n) => n + 1);
              }}>আবার সংরক্ষণ করুন</button>
              <button className={btnGhost}
                onClick={() => downloadStateBackup(state, "unsaved-backup")}>
                <Download size={16} /> আমার বদলের backup
              </button>
            </span>
          </div>
        )}
        {CLOUD_MODE && syncConflict && (
          <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 px-4 py-3 font-medium text-amber-900 ring-1 ring-amber-300">
            <span className="min-w-0 flex-1">{syncConflict}</span>
            <span className="flex flex-wrap gap-2">
              <button className={btnPrimary} onClick={async () => {
                const ok = await mergeAndSave(state);
                if (!ok) showToast("এখনো মেলানো যায়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন, অথবা backup download করে রাখুন।");
              }}>মিলিয়ে সংরক্ষণ করুন</button>
              <button className={btnGhost}
                onClick={() => downloadStateBackup(state, "unsaved-backup")}>
                <Download size={16} /> আমার বদলের backup
              </button>
              <button className={btnGhost} onClick={() => {
                if (confirm("সর্বশেষ online হিসাব লোড করলে আপনার সংরক্ষণ না হওয়া বদল হারিয়ে যাবে। আগে backup download করেছেন তো? এগিয়ে যাবেন?")) {
                  setSyncConflict("");
                  loadCloud();
                }
              }}>সর্বশেষ হিসাব লোড করুন</button>
            </span>
          </div>
        )}
        {(() => {
          const mismatches = chainMismatches(state);
          if (!mismatches.length) return null;
          const first = mismatches[0];
          const bName = boarderById(first.boarderId)?.name || "";
          const m = state.months.find((x) => x.id === first.monthId);
          return (
            <div className="no-print mb-5 rounded-2xl bg-amber-50 px-4 py-3 font-medium text-amber-900 ring-1 ring-amber-300">
              <span className="font-bold">সতর্কতা:</span>{" "}
              {bnNum(mismatches.length)}টি লক করা মাসে পূর্বের বকেয়া আগের মাসের হিসাবের সঙ্গে মিলছে না
              {m ? ` (যেমন ${bName}, ${monthLabel(m.year, m.month)}: থাকার কথা ${money(first.expected)}, আছে ${money(first.actual)})` : ""}।
              লক মাসের হিসাব নিজে থেকে বদলানো হয়নি — ঠিক করতে ওই মাস আনলক করুন, শৃঙ্খল নিজে মিলে যাবে, তারপর আবার লক করুন।
            </div>
          );
        })()}
        {(() => {
          const nowD = new Date();
          const cy = nowD.getFullYear(), cm = nowD.getMonth() + 1;
          if (state.months.some((m) => m.year === cy && m.month === cm)) return null;
          return (
            <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 px-4 py-3 font-medium text-amber-900 ring-1 ring-amber-300">
              <span className="min-w-0 flex-1">
                <span className="font-bold">সতর্কতা:</span> চলতি মাস {monthLabel(cy, cm)}-এর হিসাব এখনো শুরু হয়নি — আদায় বসালে তা আগের মাসে যেতে পারে।
              </span>
              <button className={btnPrimary} onClick={() => addMonthManual(cy, cm)}>
                {monthLabel(cy, cm)} শুরু করুন
              </button>
            </div>
          );
        })()}
        {tab === "overview" && (
          <MainBoarderList
            state={state} actor={actor} month={month}
            paidOf={paidOf} diningOf={diningOf} dueOf={dueOf}
            onAddBoarder={() => setBoarderModal("new")}
            onOpenBoarder={(b: Boarder) => setDetailBoarderId(b.id)}
            onDueReminder={sendDueReminder}
            onEnsureMonth={(id: string) => ensureMonthEntries(state.months.find((m) => m.id === id))}
            goTab={(t: Tab) => setTab(t)} showToast={showToast}
          />
        )}
        {tab === "flats" && (
          <FlatsView
            state={state} arrangement={arrangement} showToast={showToast}
            onEnsureMonth={(id: string) => ensureMonthEntries(state.months.find((m) => m.id === id))}
            paidOf={paidOf} dueOf={dueOf}
            onAddBoarder={() => setBoarderModal("new")}
            onEditBoarder={(b: Boarder) => setBoarderModal(b)}
            goLedgerFlat={(flat: string, monthId?: string) => { setLedgerFlat(flat); setLedgerFloor("all"); if (monthId) { ensureMonthEntries(state.months.find((m) => m.id === monthId)); setMonthId(monthId); } setTab("ledger"); }}
          />
        )}
        {tab === "ledger" && !month && (
          <EmptyState icon={ClipboardList} title="কোনো মাসের হিসাব নেই"
            text="এখনো কোনো মাস শুরু হয়নি। চলতি মাসের হিসাব শুরু করুন।">
            <button className={btnPrimary} onClick={() => {
              const d = new Date(); addMonthManual(d.getFullYear(), d.getMonth() + 1);
            }}>চলতি মাস শুরু করুন</button>
          </EmptyState>
        )}
        {tab === "ledger" && month && (
          <LedgerView
            state={state} actor={actor} month={month} rows={ledgerRows} totals={totals}
            floors={floors} flatNumbers={flatNumbers}
            ledgerFloor={ledgerFloor} setLedgerFloor={setLedgerFloor}
            ledgerFlat={ledgerFlat} setLedgerFlat={setLedgerFlat}
            setMonthId={(id: string) => { ensureMonthEntries(state.months.find((m) => m.id === id)); setMonthId(id); }} boarderById={boarderById}
            paidOf={paidOf} diningOf={diningOf} dueOf={dueOf}
            onUpdateEntry={updateEntry}
            onSaveSettings={saveMonthSettings} onToggleService={toggleBoarderService}
            onRollover={rollover} onAddMonth={addMonthManual} onToggleLock={toggleLock}
            onPayment={(e: BillingEntry) => setPaymentFor(e)}
            onSignature={(e: BillingEntry) => setSignatureFor(e)}
            onPrint={printLedger} onPdf={downloadMonthlyPdf} onShare={shareLedger}
            paymentsOf={(e: BillingEntry) => state.payments.filter((p) => p.monthId === e.monthId && p.boarderId === e.boarderId)}
            onReceipt={(p: Payment) => setReceipt(p)}
            showToast={showToast}
          />
        )}
        {tab === "meals" && (
          <MealListView state={state} showToast={showToast}
            onSaveMealRate={saveMealRateForMonth}
            onStartMonth={addMonthManual} />
        )}
        {tab === "expenses" && (
          <ExpensesView state={state} actorName={actorName} showToast={showToast}
            onSave={(expense: Expense, isNew: boolean, oldExpense?: Expense) => {
              const lockedFor = (d: string) => state.months.find((m) => m.locked &&
                m.year === Number(d.slice(0, 4)) && m.month === Number(d.slice(5, 7)));
              const lm = lockedFor(expense.date) || (oldExpense ? lockedFor(oldExpense.date) : undefined);
              if (lm) { showToast(`${monthLabel(lm.year, lm.month)} মাস লক করা আছে — ওই মাসের খরচ বদলানো যাবে না।`); return false; }
              commit((s) => {
                s.expenses = isNew
                  ? [expense, ...(s.expenses || [])]
                  : (s.expenses || []).map((x) => x.id === expense.id ? expense : x);
                return s;
              }, {
                summary: isNew
                  ? `খরচ যোগ: ${expense.category} ${money(expense.amount)}${expense.description ? ` (${expense.description})` : ""}`
                  : `খরচ বদল: ${expense.category} ${money(expense.amount)}${expense.description ? ` (${expense.description})` : ""}`,
                oldValue: oldExpense ? `${oldExpense.category} ${money(oldExpense.amount)}` : "",
                newValue: `${expense.category} ${money(expense.amount)}`,
              });
              showToast(isNew ? "খরচ যোগ হয়েছে।" : "খরচ হালনাগাদ হয়েছে।");
              return true;
            }}
            onDelete={(expense: Expense) => {
              const lm = state.months.find((m) => m.locked &&
                m.year === Number(expense.date.slice(0, 4)) && m.month === Number(expense.date.slice(5, 7)));
              if (lm) { showToast(`${monthLabel(lm.year, lm.month)} মাস লক করা আছে — ওই মাসের খরচ মোছা যাবে না।`); return; }
              commit((s) => {
                s.expenses = (s.expenses || []).filter((x) => x.id !== expense.id);
                return s;
              }, {
                summary: `খরচ মোছা: ${expense.category} ${money(expense.amount)}${expense.description ? ` (${expense.description})` : ""}`,
                oldValue: `${expense.category} ${money(expense.amount)}`, newValue: "",
              });
              showToast("খরচ মুছে ফেলা হয়েছে।");
            }}
          />
        )}
        {tab === "notices" && (
          <NoticesView state={state} actor={actor} showToast={showToast}
            onAdd={(title: string, body: string) => {
              commit((s) => {
                s.notices.unshift({ id: uid(), title, body, createdAt: new Date().toISOString(), createdBy: actorName });
                return s;
              }, { summary: `নোটিশ প্রকাশ: ${title}` });
              showToast("নোটিশ প্রকাশ হয়েছে।");
            }}
            onDelete={(id: string) => {
              const n = state.notices.find((x) => x.id === id);
              if (!confirm(`নোটিশ "${n?.title || ""}" মুছে ফেলবেন? ফেরানো যাবে না।`)) return;
              commit((s) => { s.notices = s.notices.filter((x) => x.id !== id); return s; },
                { summary: `নোটিশ মুছা: ${n?.title || ""}` });
            }}
          />
        )}
        {tab === "tickets" && (
          <TicketsView state={state} boarderById={boarderById} showToast={showToast}
            onApproveMoney={approveMoneyRequest} onRejectMoney={rejectMoneyRequest}
            onApproveRegistration={approveRegistration} onRejectRegistration={rejectRegistration}
            onResendWelcome={resendWelcome}
            onUpdate={(t: Ticket, status: Ticket["status"], note: string) => {
              commit((s) => {
                s.tickets = s.tickets.map((x) => x.id === t.id
                  ? { ...x, status, editorNote: note, updatedAt: new Date().toISOString(),
                      // আবার অপেক্ষমাণ করলে না-দেখা হয়ে badge ফিরবে
                      seenAt: status === "pending" && x.status !== "pending"
                        ? undefined : x.seenAt } : x);
                return s;
              }, { summary: `অভিযোগের অবস্থা: ${boarderById(t.boarderId)?.name || ""} → ${status === "pending" ? "অপেক্ষমাণ" : status === "ongoing" ? "চলমান" : "সমাধান হয়েছে"}` });
              showToast("অবস্থা হালনাগাদ হয়েছে।");
            }}
          />
        )}
        {tab === "audit" && (() => {
          const auditRows = auditMonth === "all"
            ? state.audit
            : state.audit.filter((a) => calMonthKey(a.at) === auditMonth);
          return (
          <div className="animate-rise space-y-3 sm:space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <PageTitle icon={ScrollText} title="Admin Log" chip="from-violet-500 to-purple-600"
                sub="কে কখন কী বদলালেন।" />
              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
              <MonthSelect value={auditMonth} onChange={setAuditMonth}
                options={calendarMonthOptions(state.audit.map((a) => a.at))} />
              <button className={btnGhost} onClick={async () => {
                try {
                  await downloadSheetPdf(`admin-log-${auditMonth === "all" ? "সব-মাস" : auditMonth}.pdf`, {
                    title: "Admin Log",
                    subtitle: `${auditMonth === "all" ? "সব মাস" : calMonthLabel(auditMonth)} · মোট ${bnNum(auditRows.length)}টি · ${fmtDate(todayISO())}`,
                    columns: [
                      { header: "সময়", width: 2 },
                      { header: "কে", width: 1.5 },
                      { header: "কী বদলালেন", width: 5.3 },
                    ],
                    rows: auditRows.map((a) => [
                      { text: fmtDateTime(a.at), tone: "muted" as const },
                      { text: a.actor },
                      { text: a.summary,
                        sub: (a.oldValue || a.newValue)
                          ? `${a.oldValue || "—"} → ${a.newValue || "—"}` : undefined },
                    ]),
                    emptyText: auditMonth === "all" ? "এখনো কোনো পরিবর্তন হয়নি।" : `${calMonthLabel(auditMonth)}-এ কোনো পরিবর্তন হয়নি।`,
                  });
                  showToast("Admin Log-এর PDF ডাউনলোড হয়েছে।");
                } catch { showToast("PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।"); }
              }}>
                <FileText size={17} /> PDF ডাউনলোড
              </button>
              </div>
            </div>
            {auditRows.length === 0 ? (
              <EmptyState icon={ScrollText}
                title={auditMonth === "all" ? "এখনো কোনো পরিবর্তন হয়নি" : `${calMonthLabel(auditMonth)}-এ কোনো পরিবর্তন হয়নি`}
                text={auditMonth === "all"
                  ? "বর্ডার যোগ, আদায় বা সেটিংস বদলালেই এখানে রেকর্ড জমা হবে।"
                  : "অন্য মাস বেছে দেখুন, বা “সব মাস” বেছে পুরো log দেখুন।"} />
            ) : (
              <div className={cardCls}>
                <ul className="relative space-y-1">
                  {auditRows.map((a) => (
                    <li key={a.id} className="flex gap-3.5 rounded-2xl px-3 py-3 transition hover:bg-violet-50/60">
                      <Avatar name={a.actor} size="sm" />
                      <div className="min-w-0">
                        <p className="font-bold leading-snug text-slate-900">{a.summary}</p>
                        <p className="mt-0.5 text-sm text-slate-500">
                          <span className="font-semibold text-violet-700">{a.actor}</span> · {fmtDateTime(a.at)}
                          {(a.oldValue || a.newValue) && <> · {a.oldValue || "—"} → {a.newValue || "—"}</>}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          );
        })()}
        {tab === "guide" && <AdminGuideline />}
        {tab === "settings" && (
          <SettingsView
            state={state} actor={actor} showToast={showToast} cloudMode={CLOUD_MODE}
            myEmail={editorProfile?.email || ""}
            onAddSample={addSample} onRemoveSample={removeSample}
            onAudit={(summary: string, oldValue = "", newValue = "") =>
              commit((s) => s, { summary, oldValue, newValue })}
            onSave={async (patch: Partial<AppState["settings"]>, summary: string) => {
              if (CLOUD_MODE && patch.pin) {
                try {
                  await setPortalPin(patch.pin);
                } catch {
                  showToast("PIN সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।");
                  return false;
                }
                commit((s) => {
                  s.settings = { ...s.settings, pin: "", pinSet: true };
                  return s;
                }, { summary });
                showToast("বর্ডার পোর্টালের PIN সেট হয়েছে।");
                return true;
              }
              commit((s) => { s.settings = { ...s.settings, ...patch }; return s; }, { summary });
              showToast("সেটিংস সংরক্ষিত হয়েছে।");
              return true;
            }}
            onBackupDone={() => {
              const at = new Date().toISOString();
              try { localStorage.setItem(BACKUP_AT_KEY, at); } catch { /* ignore */ }
            }}
            onImport={(imported: AppState) => {
              if (CLOUD_MODE) {
                // Cloud-এ PIN database-এ থাকে — backup ফাইলের PIN
                // ঢুকবে না, বর্তমান pinSet অবস্থাই থাকবে।
                imported.settings = {
                  ...imported.settings, pin: "",
                  pinSet: Boolean(state.settings.pinSet || state.settings.pin),
                };
              }
              const withAudit: AppState = {
                ...imported,
                audit: [{
                  id: uid(), at: new Date().toISOString(), actor: actorName,
                  summary: "ব্যাকআপ থেকে তথ্য ফিরিয়ে আনা হয়েছে", oldValue: "", newValue: "",
                }, ...(imported.audit || [])].slice(0, 1000),
              };
              reconcilePreviousDues(withAudit);
              setStorageBlocked(false);
              localClearedRef.current = false;
              setState(withAudit);
              showToast(CLOUD_MODE
                ? "ব্যাকআপ থেকে তথ্য ফিরিয়ে আনা হয়েছে। বর্ডার পোর্টালের PIN আগেরটাই আছে — বদলাতে হলে সেটিংস থেকে বদলান।"
                : "ব্যাকআপ থেকে তথ্য ফিরিয়ে আনা হয়েছে।");
            }}
          />
        )}
      </main>

      {detailBoarderId && boarderById(detailBoarderId) && (
        <BoarderDetail
          boarder={boarderById(detailBoarderId)} state={state} actor={actor} month={month}
          paidOf={paidOf} diningOf={diningOf} dueOf={dueOf}
          onClose={() => setDetailBoarderId(null)}
          onEdit={(b: Boarder) => { setDetailBoarderId(null); setBoarderModal(b); }}
          onCheckout={(b: Boarder) => { checkoutBoarder(b); setDetailBoarderId(null); }}
          onDelete={(b: Boarder) => { deleteBoarder(b); setDetailBoarderId(null); }}
          onPayment={(e: BillingEntry) => { setDetailBoarderId(null); setPaymentFor(e); }}
          onDueReminder={sendDueReminder}
          onReceipt={(p: Payment) => setReceipt(p)}
          showToast={showToast}
        />
      )}
      {boarderModal && (
        <BoarderForm
          initial={boarderModal === "new" ? null : boarderModal}
          state={state}
          onClose={() => setBoarderModal(null)}
          onSave={saveBoarder}
        />
      )}
      {welcomeTarget && (
        <WelcomeWhatsAppModal
          boarder={welcomeTarget.boarder} username={welcomeTarget.username}
          knownPin={CLOUD_MODE ? "" : state.settings.pin}
          showToast={showToast}
          onClose={() => setWelcomeTarget(null)}
          onSent={() => commit((s) => s, {
            // PIN কখনো log-এ যাবে না — শুধু পাঠানোর কথাটা থাকবে।
            summary: `WhatsApp-এ User ID পাঠানো: ${welcomeTarget.boarder.name} (${welcomeTarget.username})`,
          })}
        />
      )}
      {paymentFor && month && (
        <PaymentForm
          entry={paymentFor} boarder={boarderById(paymentFor.boarderId)}
          due={dueOf(paymentFor)} onClose={() => setPaymentFor(null)}
          onSave={(amount, method, trxId, date) => addPayment(paymentFor, amount, method, trxId, date)}
        />
      )}
      {signatureFor && (
        <SignatureForm
          entry={signatureFor} actor={actor} actorName={actorName}
          defaultSignature={editorProfile ? actorName : ""}
          boarder={boarderById(signatureFor.boarderId)}
          onClose={() => setSignatureFor(null)}
          onSave={(signature) => {
            updateEntry(signatureFor, {
              signature, signerRole: signature ? actorName : "",
              signedAt: signature ? new Date().toISOString() : "",
            }, signature
              ? `স্বাক্ষর টাইপ করা হয়েছে: ${boarderById(signatureFor.boarderId)?.name || ""}`
              : `স্বাক্ষর মুছে ফেলা হয়েছে: ${boarderById(signatureFor.boarderId)?.name || ""}`);
            setSignatureFor(null);
            showToast(signature ? "স্বাক্ষর সংরক্ষিত হয়েছে।" : "স্বাক্ষর মুছে ফেলা হয়েছে।");
          }}
        />
      )}
      {receipt && (
        <ReceiptView
          payment={receipt} state={state} actor={actor}
          boarder={boarderById(receipt.boarderId)}
          month={state.months.find((m) => m.id === receipt.monthId)}
          onClose={() => setReceipt(null)}
          onDelete={() => deletePayment(receipt)}
          showToast={showToast}
        />
      )}
      {toastEl}
    </div>
  );
}

// ================= Sub-views =================

/** Admin main page: serial boarder list — flat number → room (A/B/C) → name,
 *  with ক্রমিক নং and this month's account summary. Click a boarder for detail. */
function MainBoarderList({ state, actor, month: globalMonth, paidOf, diningOf, dueOf, onAddBoarder, onOpenBoarder, onDueReminder, onEnsureMonth, goTab, showToast }: any) {
  // মাস সিলেক্টর: default সর্বশেষ মাস; বিগত মাস বাছলে আদায়/বকেয়া
  // ওই মাসের হিসাব অনুযায়ী দেখাবে (screen ও PDF দুটোতেই)।
  // মাসিক হিসাব page-এর মাস থেকে আলাদা — এখানে মাস বদলালে
  // হিসাব সম্পাদনার মাস বদলায় না, শুধু দেখা বদলায়।
  const [selMonthId, setSelMonthId] = useState("");
  // সিলেক্টরে বিগত ১২ ও সামনের ২৪ মাস সবসময় থাকে;
  // তথ্যে না থাকা মাস বাছলে
  // value আসে "cal:YYYY-MM" — তখন হিসাবের মাস নেই, খালি বার্তা
  // দেখাবে, কিন্তু তালিকা/PDF ভাঙবে না।
  const selCalKey = selMonthId.startsWith("cal:") ? selMonthId.slice(4) : "";
  const month: BillingMonth | undefined = selCalKey
    ? undefined
    : state.months.find((m: BillingMonth) => m.id === selMonthId) ||
      sortedBillingMonths(state.months)[0] || globalMonth;
  const selMonthKey = month ? monthKeyOf(month.year, month.month)
    : selCalKey || todayISO().slice(0, 7);
  const selMonthLabel = calMonthLabel(selMonthKey);
  const selHasEntries = !!month &&
    state.entries.some((e: BillingEntry) => e.monthId === month.id);
  const [search, setSearch] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  // KPI কার্ডে চাপ দিলে সংশ্লিষ্ট লিস্ট (মালিকের নির্দেশ 2026-12-26):
  // বকেয়া লিস্ট / আদায় লিস্ট / খালি সিটের তথ্য modal-এ খুলবে।
  const [kpiList, setKpiList] = useState<null | "due" | "paid" | "vacant">(null);
  const setupSteps = [
    { label: "সেটিংসে ঠিকানা, ফোন ও WhatsApp বসান", done: !!(state.settings.phone || state.settings.whatsapp), go: () => goTab("settings") },
    { label: "বর্ডার পোর্টালের PIN সেট করুন", done: !!(state.settings.pin || state.settings.pinSet), go: () => goTab("settings") },
    { label: "বর্ডার যোগ করুন — ফ্ল্যাট নম্বর, রুম (A/B/C) ও তাঁর নিজের ভাড়াসহ", done: state.boarders.length > 0, go: onAddBoarder },
    { label: "মাসিক হিসাবে মিল রেট ও ওয়াইফাই বিল বসান", done: !!(globalMonth && (globalMonth.mealRate > 0 || globalMonth.wifiAmount > 0)), go: () => goTab("ledger") },
  ];
  const setupDone = setupSteps.every((x) => x.done);

  const entryOf = (boarderId: string): BillingEntry | undefined =>
    month ? state.entries.find((e: BillingEntry) => e.monthId === month.id && e.boarderId === boarderId) : undefined;

  const usernames = boarderUsernames(state.boarders);
  const q = search.trim().toLowerCase();
  // মূল তালিকায় শুধু সক্রিয় বর্ডার; চেক-আউট করা বর্ডাররা নিচে
  // আলাদা "বিদায়ী বর্ডার" section-এ নিজস্ব ক্রমিক নিয়ে থাকবেন
  // (মালিকের নির্দেশ 2026-12-25)। খোঁজা দুই section-এই চলবে।
  const monthById = new Map<string, BillingMonth>(
    state.months.map((m: BillingMonth) => [m.id, m]));
  /** বর্ডারের সবচেয়ে নতুন মাসের entry — বিদায়ী বর্ডারের
   *  সর্বশেষ বকেয়া/অগ্রিম দেখাতে। */
  const latestEntryOf = (boarderId: string): BillingEntry | undefined =>
    state.entries
      .filter((e: BillingEntry) => e.boarderId === boarderId && monthById.has(e.monthId))
      .sort((a: BillingEntry, b: BillingEntry) =>
        monthOrderOf(monthById.get(b.monthId)!) - monthOrderOf(monthById.get(a.monthId)!))[0];
  const qDigits = enDigits(q);
  const matchesSearch = (b: Boarder) => !q ||
    b.name.toLowerCase().includes(q) || enDigits(b.code.toLowerCase()).includes(qDigits) ||
    normalizeUsername(usernames.get(b.id) || "").includes(normalizeUsername(search)) ||
    enDigits(b.mobile).includes(qDigits) || enDigits(b.nid || "").includes(qDigits) ||
    (b.facebook || "").toLowerCase().includes(q) ||
    enDigits(b.flatNumber).includes(qDigits) || b.roomName.toLowerCase() === q;
  const sortedBoarders = [...state.boarders].sort(compareBoarderSerial);
  const activeList = sortedBoarders.filter((b: Boarder) => {
    if (b.status !== "active" || !matchesSearch(b)) return false;
    const e = entryOf(b.id);
    return !dueOnly || (!!e && dueOf(e) > 0);
  });
  const leftList = sortedBoarders.filter((b: Boarder) => {
    if (b.status !== "left" || !matchesSearch(b)) return false;
    const e = latestEntryOf(b.id);
    return !dueOnly || (!!e && dueOf(e) > 0);
  });
  const leftCount = state.boarders.filter((b: Boarder) => b.status === "left").length;
  const activeCount = state.boarders.filter((b: Boarder) => b.status === "active").length;
  const totalDue = month && selHasEntries
    ? state.entries.filter((e: BillingEntry) => e.monthId === month.id)
        .reduce((sum: number, e: BillingEntry) => sum + Math.max(dueOf(e), 0), 0)
    : 0;

  const totalPaidMonth = month && selHasEntries
    ? state.payments.filter((p: Payment) => p.monthId === month.id)
        .reduce((sum: number, p: Payment) => sum + p.amount, 0)
    : 0;
  const dueCount = month && selHasEntries
    ? state.entries.filter((e: BillingEntry) => e.monthId === month.id && dueOf(e) > 0).length
    : 0;
  const flatCount = new Set(state.boarders.filter((b: Boarder) => b.status === "active")
    .map((b: Boarder) => b.flatNumber).filter(Boolean)).size;
  // খালি সিট auto: মোট সিট (সেটিংসে একবার বসানো) − সক্রিয় বর্ডার।
  const totalSeats = Math.max(0, Math.floor(Number(state.settings.totalSeats) || 0));
  const vacantSeats = Math.max(0, totalSeats - activeCount);
  const seatsOver = selHasEntries && totalSeats > 0 && activeCount > totalSeats;
  // যে মাসে কোনো হিসাব শুরু হয়নি (সামনের/খালি মাস), ওপরের KPI
  // সংখ্যাগুলো ০ দেখাবে — বর্তমানের বর্ডার/ফ্ল্যাট সংখ্যা ওই মাসের
  // বলে চালানো যাবে না (মালিকের নির্দেশ 2026-12-25)।
  const kpiActiveCount = selHasEntries ? activeCount : 0;
  const kpiFlatCount = selHasEntries ? flatCount : 0;
  const kpiVacantSeats = selHasEntries ? vacantSeats : 0;

  // KPI কার্ডের লিস্টগুলো (মালিকের নির্দেশ 2026-12-26) — বেছে
  // নেওয়া মাসের হিসাব ধরেই। বকেয়া লিস্ট বড় থেকে ছোট সাজানো।
  const boarderById = new Map<string, Boarder>(
    state.boarders.map((b: Boarder) => [b.id, b]));
  const dueList: { entry: BillingEntry; boarder: Boarder; due: number }[] = month && selHasEntries
    ? state.entries
        .filter((e: BillingEntry) => e.monthId === month.id && dueOf(e) > 0)
        .map((e: BillingEntry) => ({ entry: e, boarder: boarderById.get(e.boarderId), due: dueOf(e) }))
        .filter((x: { entry: BillingEntry; boarder: Boarder | undefined; due: number }): x is { entry: BillingEntry; boarder: Boarder; due: number } => !!x.boarder)
        .sort((a: { due: number }, b: { due: number }) => b.due - a.due)
    : [];
  const paidList: { payment: Payment; boarder: Boarder | undefined }[] = month && selHasEntries
    ? state.payments
        .filter((pay: Payment) => pay.monthId === month.id)
        .map((pay: Payment) => ({ payment: pay, boarder: boarderById.get(pay.boarderId) }))
        .sort((a: { payment: Payment }, b: { payment: Payment }) => b.payment.date.localeCompare(a.payment.date) ||
          b.payment.amount - a.payment.amount)
    : [];
  // খালি সিট: মোট সিট শুধু সংখ্যায় বসানো থাকে, রুম অনুযায়ী সিটের
  // তথ্য input নেই — তাই কোন রুম খালি তা জানা যায় না। যা জানা
  // যায় তা-ই দেখানো হবে: মোট/খালি সংখ্যা আর ফ্ল্যাট অনুযায়ী
  // এখন কারা কোন রুমে আছেন (invented তথ্য নয়)।
  const flatOccupancy = (() => {
    const byFlat = new Map<string, Map<string, number>>();
    for (const b of state.boarders) {
      if (b.status !== "active") continue;
      if (!byFlat.has(b.flatNumber)) byFlat.set(b.flatNumber, new Map());
      const rooms = byFlat.get(b.flatNumber)!;
      rooms.set(b.roomName, (rooms.get(b.roomName) || 0) + 1);
    }
    return [...byFlat.entries()]
      .sort((a, b) => floorOf(b[0]) - floorOf(a[0]) ||
        b[0].localeCompare(a[0], undefined, { numeric: true }))
      .map(([flat, rooms]) => ({
        flat,
        rooms: [...rooms.entries()].sort((a, b) => a[0].localeCompare(b[0])),
        count: [...rooms.values()].reduce((sum, n) => sum + n, 0),
      }));
  })();
  /** মোট বর্ডার কার্ড: বর্ডার লিস্টেই (প্রথম পেজ) নিয়ে যাবে —
   *  খোঁজা/বকেয়া ছাঁকনি মুছে তালিকার কাছে scroll করে দেবে। */
  const openBoarderList = () => {
    setSearch("");
    setDueOnly(false);
    document.getElementById("boarder-list-section")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /** সব বর্ডারের তালিকার শিট PDF — মালিকের সাজ (2026-12-25):
   *  ক্রমিক, নাম (নিচে username), ফ্ল্যাট/রুম, আদায় (বেছে নেওয়া
   *  মাসে কত দিয়েছেন), বকেয়া/অগ্রিম (ওই মাসের statement)।
   *  ভাড়া, মোবাইল ও অবস্থা column নেই — জায়গা নষ্ট নয়, statement-টাই মূল।
   *  বকেয়া/অগ্রিমে শব্দ নয়, শুধু অঙ্ক: লাল = বকেয়া, সবুজ = অগ্রিম,
   *  পরিশোধিত হলে "পরিশোধিত" লেখা (মালিকের নির্দেশ 2026-12-25)।
   *  মাস সিলেক্টরে যে মাস বাছা আছে, PDF-ও সেই মাসেরই হবে। */
  const downloadBoardersPdf = async () => {
    const sorted = sortedBoarders.filter((b: Boarder) => b.status === "active");
    const leftSorted = sortedBoarders.filter((b: Boarder) => b.status === "left");
    const selEntryOf = (boarderId: string): BillingEntry | undefined =>
      month ? state.entries.find(
        (e: BillingEntry) => e.monthId === month.id && e.boarderId === boarderId
      ) : undefined;
    // আদায়: বেছে নেওয়া মাসে কত দিয়েছেন, নিচে ছোট করে মাসের নাম।
    const paidCell = (b: Boarder) => {
      const e = selEntryOf(b.id);
      if (!e || !month) return { text: "—", tone: "muted" as const };
      return { text: money(paidOf(e)), sub: selMonthLabel,
        tone: "ok" as const };
    };
    // বকেয়া/অগ্রিম: ওই মাসের statement — বকেয়া লাল, অগ্রিম/পরিশোধিত সবুজ।
    // বিদায়ী বর্ডারের ক্ষেত্রে সর্বশেষ মাসের statement।
    const dueCell = (b: Boarder, latest = false) => {
      const e = latest ? latestEntryOf(b.id) : selEntryOf(b.id);
      if (!e) return { text: "—", tone: "muted" as const };
      const due = dueOf(e);
      return due > 0
        ? { text: money(due), tone: "due" as const }
        : due < 0
          ? { text: money(due), tone: "ok" as const }
          : { text: "পরিশোধিত", tone: "ok" as const };
    };
    // মোট সারি: মোট আদায়, আর মোট বকেয়া ও অগ্রিম আলাদা করে।
    let sumPaid = 0, sumDue = 0, sumAdvance = 0;
    for (const b of sorted) {
      const e = selEntryOf(b.id);
      if (!e) continue;
      sumPaid += paidOf(e);
      const due = dueOf(e);
      if (due > 0) sumDue += due;
      else if (due < 0) sumAdvance += -due;
    }
    try {
      await downloadSheetPdf(
        `বর্ডার-তালিকা-${selMonthKey}.pdf`, {
        title: "বর্ডার তালিকা",
        subtitle: `সক্রিয় ${bnNum(kpiActiveCount)} জন` +
          (leftSorted.length ? ` · বিদায়ী ${bnNum(leftSorted.length)} জন` : "") +
          ` · হিসাব: ${selMonthLabel}` +
          (selHasEntries ? "" : ` · ${selMonthLabel}-এর কোনো হিসাব নেই`) +
          ` · ${fmtDate(todayISO())}`,
        columns: [
          { header: "ক্রমিক", width: 0.8, align: "center" },
          { header: "নাম", width: 3 },
          { header: "ফ্ল্যাট/রুম", width: 1.7 },
          { header: "আদায়", subHeader: `${selMonthLabel}-এ দিয়েছেন`, width: 1.9, align: "right" },
          { header: "বকেয়া · অগ্রিম", subHeader: "লাল বকেয়া · সবুজ অগ্রিম", width: 2.2, align: "right" },
        ],
        // মূল তালিকা সক্রিয়দের, তারপর তাঁদের মোট সারি, শেষে
        // আলাদা শিরোনামে "বিদায়ী বর্ডার" section নিজস্ব ক্রমিকসহ
        // (মালিকের নির্দেশ 2026-12-25)। মোট সারি সক্রিয়দেরই।
        rows: [
          ...sorted.map((b: Boarder, i: number) => [
            { text: bnNum(i + 1), tone: "muted" as const },
            { text: b.name, sub: usernames.get(b.id) || undefined, tone: "strong" as const },
            { text: `ফ্ল্যাট ${b.flatNumber}`, sub: `রুম ${b.roomName}` },
            paidCell(b),
            dueCell(b),
          ]),
          ...(sorted.length ? [[
            // মোট সারি: ক্রমিকের নিচে "মোট", তারপর মোট বর্ডার কয়জন,
            // মোট আদায়, আর লাল অঙ্কে মোট বকেয়া (নিচে সবুজে মোট অগ্রিম)।
            { text: "মোট", total: true },
            { text: `মোট বর্ডার: ${bnNum(selHasEntries ? sorted.length : 0)} জন`,
              sub: `সক্রিয় ${bnNum(kpiActiveCount)} জন` },
            { text: "" },
            { text: money(sumPaid), tone: "ok" as const },
            !selHasEntries
              ? { text: money(0), tone: "muted" as const }
              : sumDue > 0
              ? { text: money(sumDue),
                  sub: sumAdvance > 0 ? money(sumAdvance) : undefined,
                  tone: "due" as const, subTone: "ok" as const }
              : sumAdvance > 0
                ? { text: money(sumAdvance), tone: "ok" as const }
                : { text: "পরিশোধিত", tone: "ok" as const },
          ]] : []),
          ...(leftSorted.length ? [
            [{ text: "বিদায়ী বর্ডার", sub: `${bnNum(leftSorted.length)} জন`, section: true }],
            ...leftSorted.map((b: Boarder, i: number) => [
              { text: bnNum(i + 1), tone: "muted" as const },
              { text: b.name, sub: usernames.get(b.id) || undefined, tone: "strong" as const },
              { text: `ফ্ল্যাট ${b.flatNumber}`, sub: `রুম ${b.roomName}` },
              b.leaveDate
                ? { text: fmtDate(b.leaveDate), sub: "চলে গেছেন", tone: "muted" as const }
                : { text: "—", tone: "muted" as const },
              dueCell(b, true),
            ]),
          ] : []),
        ],
        emptyText: "এখনো কোনো বর্ডার নেই।",
      });
      showToast("বর্ডার তালিকার PDF ডাউনলোড হয়েছে।");
    } catch { showToast("PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।"); }
  };

  /** মাস-শেষ এক PDF summary (মালিকের বাছাই 2026-12-28): বেছে
   *  নেওয়া মাসের আয়, খরচ, বাকি, বকেয়া/অগ্রিম, বর্ডার/ফ্ল্যাট/
   *  খালি সিট, আদায়ের মাধ্যম ভাগ, খরচের খাত ভাগ আর বকেয়াদার
   *  তালিকা এক ফাইলে — client-কে মাস শেষে পাঠানোর জন্য।
   *  সূত্র বিদ্যমান হিসাবেরই: আয় = ওই মাসের মোট আদায় (খরচ
   *  page-এর মতো), বাকি = আয় − খরচ, বকেয়া/অগ্রিম মাসিক
   *  হিসাবের statement থেকে (লাল বকেয়া, সবুজ অগ্রিম)।
   *  যে মাসে হিসাব শুরু হয়নি, বর্ডার/ফ্ল্যাট/খালি সিট/বকেয়া/
   *  আদায় ০ (KPI-র নিয়ম) আর "হিসাব নেই" লেখা থাকবে; ওই
   *  মাসে খরচ তোলা থাকলে সেটা খরচ page-এর মতোই দেখাবে। */
  const downloadMonthSummaryPdf = async () => {
    const monthEntries = month && selHasEntries
      ? state.entries.filter((e: BillingEntry) => e.monthId === month.id)
      : [];
    const monthPayments = month && selHasEntries
      ? state.payments.filter((p: Payment) => p.monthId === month.id)
      : [];
    const monthExpenses = (state.expenses || [])
      .filter((x: Expense) => calMonthKey(x.date) === selMonthKey);
    const income = totalPaidMonth;
    const expenseTotal = monthExpenses.reduce(
      (sum: number, x: Expense) => sum + x.amount, 0);
    const balance = income - expenseTotal;
    const advanceList = monthEntries.filter((e: BillingEntry) => dueOf(e) < 0);
    const advanceTotal = advanceList.reduce(
      (sum: number, e: BillingEntry) => sum + -dueOf(e), 0);
    const methodRows = (["cash", "bkash", "nagad"] as const).map((m) => {
      const list = monthPayments.filter((p: Payment) => p.method === m);
      return {
        label: methodLabel(m),
        count: list.length,
        total: list.reduce((sum: number, p: Payment) => sum + p.amount, 0),
      };
    });
    const categoryMap = new Map<string, number>();
    for (const x of monthExpenses) {
      categoryMap.set(x.category, (categoryMap.get(x.category) || 0) + x.amount);
    }
    const categoryRows = [...categoryMap.entries()]
      .map(([category, total]) => ({ category, total }))
      .sort((a, b) => b.total - a.total);
    const signed = (n: number) => `${n < 0 ? "−" : ""}${money(n)}`;
    try {
      await downloadSheetPdf(`মাস-শেষ-সারাংশ-${selMonthKey}.pdf`, {
        title: `মাস-শেষ সারাংশ — ${selMonthLabel}`,
        subtitle: (selHasEntries ? "" : `${selMonthLabel}-এর কোনো হিসাব নেই · `) +
          fmtDate(todayISO()),
        columns: [
          { header: "বিবরণ", width: 3.4 },
          { header: "পরিমাণ", subHeader: "লাল বকেয়া · সবুজ অগ্রিম", width: 1.8, align: "right" },
        ],
        rows: [
          [{ text: "মাসের সারাংশ", sub: selMonthLabel, section: true }],
          ...(!selHasEntries ? [[
            { text: `${selMonthLabel}-এর কোনো হিসাব নেই`,
              sub: "ওই মাসের হিসাব শুরু হলে সংখ্যাগুলো এখানে আসবে", tone: "muted" as const },
            { text: money(0), tone: "muted" as const },
          ]] : []),
          [
            { text: "আয় (মোট আদায়)", sub: `${bnNum(monthPayments.length)}টি আদায়`, tone: "strong" as const },
            { text: money(income), tone: "ok" as const },
          ],
          [
            { text: "মোট খরচ", sub: `${bnNum(monthExpenses.length)}টি খরচ`, tone: "strong" as const },
            { text: money(expenseTotal), tone: "due" as const },
          ],
          [
            { text: "বাকি (আয় − খরচ)",
              sub: balance < 0 ? "খরচ আয়ের চেয়ে বেশি" : "আয় থেকে খরচ বাদে বাকি",
              tone: "strong" as const },
            { text: signed(balance), tone: balance < 0 ? "due" as const : "ok" as const },
          ],
          [
            { text: "মোট বকেয়া",
              sub: dueCount > 0 ? `${bnNum(dueCount)} জনের বকেয়া আছে` : "কারো বকেয়া নেই",
              tone: "strong" as const },
            { text: money(totalDue), tone: totalDue > 0 ? "due" as const : "ok" as const },
          ],
          [
            { text: "মোট অগ্রিম",
              sub: advanceList.length
                ? `${bnNum(advanceList.length)} জনের অগ্রিম আছে` : "কারো অগ্রিম নেই",
              tone: "strong" as const },
            { text: money(advanceTotal), tone: "ok" as const },
          ],
          [
            { text: "মোট বর্ডার", tone: "strong" as const },
            { text: `${bnNum(kpiActiveCount)} জন` },
          ],
          [
            { text: "ফ্ল্যাট", tone: "strong" as const },
            { text: `${bnNum(kpiFlatCount)}টি` },
          ],
          [
            { text: "খালি সিট",
              sub: selHasEntries && totalSeats <= 0
                ? "সেটিংসে মোট সিট বসান"
                : selHasEntries
                  ? `মোট ${bnNum(totalSeats)}টি সিট · সক্রিয় বর্ডার ${bnNum(kpiActiveCount)} জন`
                  : undefined,
              tone: "strong" as const },
            selHasEntries && totalSeats <= 0
              ? { text: "—", tone: "muted" as const }
              : { text: `${bnNum(kpiVacantSeats)}টি` },
          ],
          [{ text: "আদায়ের মাধ্যম", sub: selMonthLabel, section: true }],
          ...methodRows.map((m) => [
            { text: m.label, sub: `${bnNum(m.count)}টি আদায়` },
            { text: money(m.total), tone: "ok" as const },
          ]),
          [{ text: "খরচের খাত", sub: selMonthLabel, section: true }],
          ...(categoryRows.length
            ? categoryRows.map((c) => [
                { text: c.category },
                { text: money(c.total), tone: "due" as const },
              ])
            : [[
                { text: "কোনো খরচ তোলা হয়নি", tone: "muted" as const },
                { text: money(0), tone: "muted" as const },
              ]]),
          [{ text: "বকেয়াদার তালিকা",
            sub: dueList.length ? `${bnNum(dueList.length)} জন · বড় থেকে ছোট` : selMonthLabel,
            section: true }],
          ...(dueList.length
            ? dueList.map((x) => [
                { text: x.boarder.name,
                  sub: `ফ্ল্যাট ${x.entry.flatSnapshot} · রুম ${x.entry.roomSnapshot}`,
                  tone: "strong" as const },
                { text: money(x.due), tone: "due" as const },
              ])
            : [[
                { text: selHasEntries ? "কারো বকেয়া নেই" : "হিসাব নেই", tone: "muted" as const },
                { text: money(0), tone: "ok" as const },
              ]]),
        ],
        emptyText: `${selMonthLabel}-এর কোনো হিসাব নেই।`,
      });
      showToast(`${selMonthLabel}-এর মাস-শেষ সারাংশের PDF ডাউনলোড হয়েছে।`);
    } catch { showToast("PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।"); }
  };

  /** এক বর্ডারের mobile কার্ড — সক্রিয় ও বিদায়ী দুই section-এই একই সাজ;
   *  বিদায়ীদের ক্ষেত্রে হিসাবের ঘরে সর্বশেষ মাসের statement আর
   *  চলে যাওয়ার তারিখ দেখায়। */
  const boarderCard = (b: Boarder, i: number, left = false) => {
    const e = left ? latestEntryOf(b.id) : entryOf(b.id);
    const eMonth = e ? monthById.get(e.monthId) : undefined;
    return (
      <div key={b.id} role="button" tabIndex={0} onClick={() => onOpenBoarder(b)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpenBoarder(b); } }}
        className={`card-lift w-full cursor-pointer rounded-2xl border border-white/70 bg-white/95 p-2.5 text-left shadow-[0_12px_36px_-20px_rgba(8,47,73,0.4)] ring-1 ring-slate-900/[0.04] transition active:scale-[0.99] ${left ? "opacity-80" : ""}`}>
        <div className="flex items-start gap-2.5">
          <span className="relative shrink-0">
            <Avatar name={b.name} photo={b.photo} />
            <span className={`absolute -bottom-1.5 -right-1.5 flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[12px] font-bold text-white ring-2 ring-white ${left ? "bg-slate-500" : "bg-gradient-to-br from-[#0a2e4a] to-[#0e7c6b]"}`}>
              {bnNum(i + 1)}
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <b className="text-base text-slate-900">{b.name}</b>
            <span className="ml-1.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-600">{b.code}</span>
            {left && <span className="ml-1.5 rounded-md bg-slate-200 px-1.5 py-0.5 text-xs font-bold text-slate-600">বিদায়ী</span>}
            <span className="mt-1 flex flex-wrap gap-1">
              <span className="rounded-full bg-teal-700 px-2 py-px text-xs font-bold text-white">ফ্ল্যাট {b.flatNumber}</span>
              <span className="rounded-full bg-amber-100 px-2 py-px text-xs font-bold text-amber-900 ring-1 ring-amber-200">রুম {b.roomName}</span>
              {floorOf(b.flatNumber) > 0 && (
                <span className="rounded-full bg-sky-50 px-2 py-px text-xs font-bold text-sky-800 ring-1 ring-sky-100">{floorLabel(floorOf(b.flatNumber))}</span>
              )}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm font-medium text-slate-500">
              <WhatsAppButton num={b.mobile} name={b.name} small showEmpty />
              <FacebookButton link={b.facebook} name={b.name} small showEmpty />
              <span className="text-[13px] font-semibold text-teal-800">Username: {usernames.get(b.id)}</span>
              {(!b.mobile.replace(/\D/g, "") || !fbLink(b.facebook)) && (
                <span className="text-[13px] font-semibold text-slate-400">
                  {[!b.mobile.replace(/\D/g, "") && "WhatsApp নেই", !fbLink(b.facebook) && "Facebook নেই"].filter(Boolean).join(" · ")}
                </span>
              )}
            </span>
            {left && b.leaveDate && (
              <span className="mt-0.5 block text-[13px] font-semibold text-slate-500">চলে গেছেন: {fmtDate(b.leaveDate)}</span>
            )}
          </span>
          {dueBadge(e)}
        </div>
        <span className="mt-2 grid grid-cols-4 gap-1 rounded-xl bg-slate-50 px-1.5 py-1.5 text-center">
          {[
            ["ভাড়া", money(e ? e.runningRent : b.rent)],
            ["বকেয়া", e ? money(Math.max(0, dueOf(e))) : "—", e && dueOf(e) < 0 ? `অগ্রিম ${money(dueOf(e))}` : ""],
            ["ডাইনিং", e ? money(diningOf(e)) : "—", e ? diningBreakdown(e, eMonth?.mealRate || 0) : ""],
            ["আদায়", e ? money(paidOf(e)) : "—"],
          ].map(([k, v, sub]) => (
            <span key={k} className="min-w-0">
              <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-400">{k}</span>
              {/* টাকার পুরো অঙ্ক দেখা যাবে — truncate নয়, দরকারে
                  পরের লাইনে ভেঙে যাবে। */}
              <span className="block break-words text-[13px] font-bold leading-tight text-slate-800">{v}</span>
              {sub ? <span className="block break-words text-[10px] font-semibold leading-tight text-slate-500">{sub}</span> : null}
            </span>
          ))}
        </span>
        {e && dueOf(e) > 0 && (
          <span className="mt-2 flex">
            <DueReminderButton small onSend={() => onDueReminder(b, e)} />
          </span>
        )}
      </div>
    );
  };

  /** Desktop serial table — সক্রিয় ও বিদায়ী section-এ একই সাজ,
   *  ক্রমিক প্রত্যেক section-এ ১ থেকে। */
  const boarderTable = (rows: Boarder[], left = false) => (
    <div className={`hidden md:block ${tableWrapCls}`}>
      <table className="w-full min-w-[980px] border-collapse text-[15px]">
        <thead>
          <tr className={theadCls}>
            {["ক্রমিক নং", "নাম", "ফ্ল্যাট নম্বর", "রুম", "রানিং মাস (ভাড়া)", "ওয়াইফাই বিল", "ডাইনিং চার্জ", "আদায়", left ? "সর্বশেষ বকেয়া" : "বর্তমান বকেয়া"].map((h) => (
              <th key={h} className="whitespace-nowrap px-3.5 py-3.5 font-bold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((b: Boarder, i: number) => {
            const e = left ? latestEntryOf(b.id) : entryOf(b.id);
            const eMonth = e ? monthById.get(e.monthId) : undefined;
            return (
              <tr key={b.id} onClick={() => onOpenBoarder(b)}
                className={`cursor-pointer border-t border-slate-100 align-middle transition hover:bg-teal-50/70 ${i % 2 === 1 ? "bg-slate-50/60" : ""} ${left ? "opacity-80" : ""}`}>
                <td className="px-3.5 py-3">
                  <span className={`flex h-9 w-9 items-center justify-center rounded-full font-bold text-white shadow-md ${left ? "bg-slate-500 shadow-slate-500/20" : "bg-gradient-to-br from-[#0a2e4a] to-[#0e7c6b] shadow-teal-900/20"}`}>
                    {bnNum(i + 1)}
                  </span>
                </td>
                <td className="px-3.5 py-3">
                  <span className="flex items-center gap-3">
                    <Avatar name={b.name} photo={b.photo} size="sm" />
                    <span className="min-w-0">
                      <b className="text-slate-900">{b.name}</b>
                      <span className="ml-1.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-600">{b.code}</span>
                      {left && <span className="ml-1.5 rounded-md bg-slate-200 px-1.5 py-0.5 text-xs font-bold text-slate-600">বিদায়ী</span>}
                      <span className="flex items-center gap-2 text-sm font-medium text-slate-500">
                        <WhatsAppButton num={b.mobile} name={b.name} small showEmpty />
                        <FacebookButton link={b.facebook} name={b.name} small showEmpty />
                        {(!b.mobile.replace(/\D/g, "") || !fbLink(b.facebook)) && (
                          <span className="text-[13px] font-semibold text-slate-400">
                            {[!b.mobile.replace(/\D/g, "") && "WhatsApp নেই", !fbLink(b.facebook) && "Facebook নেই"].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </span>
                      <span className="block text-[13px] font-semibold text-teal-800">Username: {usernames.get(b.id)}</span>
                      {left && b.leaveDate && (
                        <span className="block text-[13px] font-semibold text-slate-500">চলে গেছেন: {fmtDate(b.leaveDate)}</span>
                      )}
                    </span>
                  </span>
                </td>
                <td className="px-3.5 py-3">
                  <span className="rounded-lg bg-teal-700 px-2.5 py-1 font-bold text-white">{b.flatNumber}</span>
                  {floorOf(b.flatNumber) > 0 && <span className="block pt-1 text-xs font-semibold text-slate-500">{floorLabel(floorOf(b.flatNumber))}</span>}
                </td>
                <td className="px-3.5 py-3">
                  <span className="rounded-lg bg-amber-100 px-2.5 py-1 font-bold text-amber-900 ring-1 ring-amber-200">{b.roomName}</span>
                </td>
                <td className="px-3 py-3">{money(e ? e.runningRent : b.rent)}</td>
                <td className="px-3 py-3">{e ? money(e.wifiBill) : "—"}</td>
                <td className="px-3 py-3">{e ? <>{money(diningOf(e))}<span className="block text-xs font-medium text-slate-500">{diningBreakdown(e, eMonth?.mealRate || 0)}</span></> : "—"}</td>
                <td className="px-3 py-3">{e ? money(paidOf(e)) : "—"}</td>
                <td className="px-3 py-3">
                  {dueBadge(e)}
                  {e && dueOf(e) > 0 && (
                    <span className="mt-2 flex">
                      <DueReminderButton small onSend={() => onDueReminder(b, e)} />
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const dueBadge = (e?: BillingEntry) => {
    if (!e) return <span className="text-slate-400">—</span>;
    const due = dueOf(e);
    return (
      <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold ring-1 ${
        due > 0 ? "bg-red-50 text-red-700 ring-red-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200"}`}>
        {due > 0 && <AlertTriangle size={13} />}
        {due < 0 ? `অগ্রিম ${money(due)}` : due === 0 ? "পরিশোধিত" : money(due)}
      </span>
    );
  };

  return (
    <div className="animate-rise space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={Users} title="বর্ডার তালিকা"
          sub={<>{selMonthLabel}-এর হিসাব</>} />
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <MonthSelect value={selMonthId || month?.id || `cal:${selMonthKey}`}
            onChange={(v: string) => { setSelMonthId(v); if (!v.startsWith("cal:")) onEnsureMonth?.(v); }}
            options={billingViewMonthOptions(state.months)} />
          <button className={btnGhost} onClick={downloadBoardersPdf}>
            <FileText size={17} /> PDF ডাউনলোড
          </button>
          {/* মাস-শেষ summary: মাস সিলেক্টরের পাশেই, কারণ বেছে
              নেওয়া মাসেরই সারাংশ নামবে (মালিকের বাছাই 2026-12-28)। */}
          <button className={btnPrimary} onClick={downloadMonthSummaryPdf}>
            <FileText size={17} /> মাস-শেষ Summary PDF
          </button>
          <button className={`${btnAccent} col-span-2 px-4 sm:col-span-1`} onClick={onAddBoarder}>
            <Plus size={20} /> বর্ডার যোগ করুন
          </button>
        </div>
      </div>

      {/* Android-এ ২ column: কার্ড বড়, টাকার পুরো অঙ্ক দেখা যাবে
          (আগে ৩ column-এ "৳১,২…" কেটে যেত — মালিকের screenshot
          2026-12-26)। শেষ কার্ডটা পুরো চওড়া। প্রতিটা কার্ডে
          চাপ দিলে সংশ্লিষ্ট লিস্ট/পেজ খুলবে। */}
      <div className="stagger grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-5">
        <StatCard icon={Users} label="মোট বর্ডার" value={`${bnNum(kpiActiveCount)} জন`}
          sub={selHasEntries ? `${bnNum(kpiFlatCount)}টি ফ্ল্যাটে আছেন` : `${selMonthLabel}-এ হিসাব নেই`}
          onClick={openBoarderList}
          tile="from-teal-500 to-emerald-600 shadow-emerald-600/35" glow="bg-emerald-300/30" />
        <StatCard icon={AlertTriangle} label="মোট বকেয়া" value={money(totalDue)}
          sub={dueCount > 0 ? `${bnNum(dueCount)} জনের বকেয়া আছে` : "কারো বকেয়া নেই"}
          onClick={() => setKpiList("due")}
          tile="from-rose-500 to-red-600 shadow-red-500/35" glow="bg-rose-300/30" />
        <StatCard icon={HandCoins} label="মাসের আদায়" value={money(totalPaidMonth)}
          sub={selMonthLabel}
          onClick={() => setKpiList("paid")}
          tile="from-amber-500 to-orange-600 shadow-orange-500/35" glow="bg-orange-300/30" />
        <StatCard icon={Building2} label="ফ্ল্যাট" value={`${bnNum(kpiFlatCount)}টি`}
          sub={!selHasEntries && state.boarders.length > 0
            ? `${selMonthLabel}-এ হিসাব নেই`
            : kpiFlatCount > 0 ? `${bnNum(kpiActiveCount)} জন বর্ডার আছেন` : "বর্ডার যোগ করলেই সাজিয়ে যাবে"}
          onClick={() => goTab("flats")}
          tile="from-sky-500 to-blue-600 shadow-blue-500/35" glow="bg-sky-300/30" />
        <StatCard icon={BedDouble} label="খালি সিট" className="col-span-2 lg:col-span-1"
          onClick={() => setKpiList("vacant")}
          value={!selHasEntries && state.boarders.length > 0
            ? `${bnNum(kpiVacantSeats)}টি`
            : totalSeats > 0 ? `${bnNum(kpiVacantSeats)}টি` : "—"}
          sub={!selHasEntries && state.boarders.length > 0
            ? `${selMonthLabel}-এ হিসাব নেই`
            : totalSeats > 0
              ? `মোট ${bnNum(totalSeats)}টি সিট · সক্রিয় বর্ডার ${bnNum(kpiActiveCount)} জন`
              : "সেটিংসে মোট সিট বসান"}
          tile="from-violet-500 to-purple-600 shadow-purple-500/35" glow="bg-violet-300/30" />
      </div>

      {!selHasEntries && state.boarders.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-3xl border border-sky-200 bg-sky-50 p-4 font-medium text-sky-900 sm:p-5">
          <CalendarDays size={20} className="mt-0.5 shrink-0 text-sky-600" />
          <span>{selMonthLabel}-এ কোনো হিসাব নেই। অন্য মাস বেছে নিন, অথবা “মাসিক হিসাব” page থেকে ওই মাসের হিসাব শুরু করুন।</span>
        </div>
      )}

      {seatsOver && (
        <div className="flex items-start gap-2.5 rounded-3xl border border-red-200 bg-red-50 p-4 font-medium text-red-900 sm:p-5">
          <AlertTriangle size={20} className="mt-0.5 shrink-0 text-red-600" />
          <span>মোট সিটের ({bnNum(totalSeats)}টি) চেয়ে সক্রিয় বর্ডার বেশি ({bnNum(activeCount)} জন) — সেটিংসে মোট সিট সংখ্যা ঠিক করুন।</span>
        </div>
      )}

      {!setupDone && (() => {
        const doneCount = setupSteps.filter((x) => x.done).length;
        const stepIcons = [Phone, KeyRound, UserRound, ClipboardList];
        const stepTiles = [
          "from-sky-500 to-blue-600", "from-violet-500 to-purple-600",
          "from-amber-500 to-orange-600", "from-teal-500 to-emerald-600",
        ];
        return (
          <div className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#07263d] via-[#0a4a56] to-[#0e7c6b] p-4 text-white shadow-[0_24px_52px_-22px_rgba(6,60,60,0.65)] sm:rounded-[28px] sm:p-7">
            <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-40" />
            <span aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-amber-400/25 blur-3xl" />
            <div className="relative">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="flex items-center gap-2 text-xl font-bold sm:text-2xl">
                    <Sparkles size={22} className="text-amber-300" /> প্রথম সেটআপ — ধাপে ধাপে
                  </h2>
                  <p className="mt-1 text-teal-50/90">এই ক্রমে বসালে সব ঠিকমতো কাজ করবে।</p>
                </div>
                <span className="glass rounded-full px-3.5 py-1.5 text-sm font-bold">
                  {bnNum(doneCount)}/{bnNum(setupSteps.length)} ধাপ শেষ
                </span>
              </div>
              <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-white/20">
                <div className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400 transition-all duration-700"
                  style={{ width: `${(doneCount / setupSteps.length) * 100}%` }} />
              </div>
              <ol className="stagger mt-4 grid gap-2.5 sm:mt-5 sm:grid-cols-2 sm:gap-3 xl:grid-cols-4">
                {setupSteps.map((step, i) => {
                  const StepIcon = stepIcons[i];
                  return (
                    <li key={step.label}
                      className={`relative rounded-3xl p-4 ring-1 transition ${
                        step.done
                          ? "bg-emerald-400/15 ring-emerald-300/40"
                          : "bg-white/[0.97] text-slate-900 shadow-lg ring-white/60"}`}>
                      <div className="flex items-center justify-between">
                        <span className={`flex h-11 w-11 items-center justify-center rounded-2xl text-white shadow-lg ${
                          step.done ? "bg-gradient-to-br from-emerald-400 to-green-600" : `bg-gradient-to-br ${stepTiles[i]}`}`}>
                          {step.done ? <Check size={21} /> : <StepIcon size={21} />}
                        </span>
                        <span className={`text-sm font-bold ${step.done ? "text-emerald-200" : "text-slate-400"}`}>
                          ধাপ {bnNum(i + 1)}
                        </span>
                      </div>
                      <p className={`mt-2.5 font-bold leading-snug sm:mt-3 sm:min-h-[48px] ${step.done ? "text-emerald-50 line-through decoration-emerald-300/70" : "text-slate-900"}`}>
                        {step.label}
                      </p>
                      {step.done ? (
                        <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-400/25 px-2.5 py-1 text-[13px] font-bold text-emerald-100">
                          <BadgeCheck size={14} /> হয়ে গেছে
                        </span>
                      ) : (
                        <button className="mt-2 inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-600 px-4 py-2 font-bold text-white shadow-md shadow-emerald-700/25 transition hover:brightness-110 active:scale-[0.98]"
                          onClick={step.go}>
                          করুন <ArrowRight size={15} />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        );
      })()}

      {state.boarders.length > 0 && (
        <div id="boarder-list-section" className="flex scroll-mt-24 flex-wrap items-center gap-1.5 rounded-2xl border border-white/70 bg-white/95 p-2 shadow-[0_12px_36px_-20px_rgba(8,47,73,0.35)] ring-1 ring-slate-900/[0.04] sm:gap-2 sm:p-2.5">
          <div className="relative min-w-0 flex-1 basis-full sm:basis-auto">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="w-full min-h-[38px] rounded-lg border border-slate-200 bg-slate-50/80 py-1.5 pl-9 pr-3 text-sm font-medium text-slate-900 outline-none transition placeholder:font-normal placeholder:text-slate-400 focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/15"
              value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="নাম, username, আইডি, মোবাইল বা ফ্ল্যাট নম্বর দিয়ে খুঁজুন" aria-label="বর্ডার খুঁজুন" />
          </div>
          <button onClick={() => setDueOnly(!dueOnly)} aria-pressed={dueOnly}
            className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2.5 py-1 text-sm font-bold transition active:scale-[0.97] ${
              dueOnly ? "bg-gradient-to-r from-rose-500 to-red-600 text-white shadow-lg shadow-red-500/30"
                      : "border border-slate-200 bg-white text-slate-700 shadow-sm hover:border-red-300 hover:text-red-700"}`}>
            <AlertTriangle size={14} /> শুধু বকেয়া
          </button>
          <span className="rounded-full bg-teal-50 px-2.5 py-1 text-[13px] font-bold text-teal-900">
            সক্রিয় {bnNum(activeList.length)} জন{leftCount > 0 && ` · বিদায়ী ${bnNum(leftList.length)} জন`}
          </span>
        </div>
      )}

      {state.boarders.length === 0 ? (
        <EmptyState icon={Users} title="এখনো কোনো বর্ডার যোগ করা হয়নি"
          text="“বর্ডার যোগ করুন” চাপলেই শুরু।">
          <button className={`${btnAccent} mt-5 px-5`} onClick={onAddBoarder}>
            <Plus size={19} /> বর্ডার যোগ করুন
          </button>
        </EmptyState>
      ) : activeList.length === 0 && leftList.length === 0 ? (
        <EmptyState icon={Search} title="খোঁজার সঙ্গে মিলে এমন কেউ নেই"
          text="নাম, মোবাইল বা ফ্ল্যাট নম্বর বদলে আবার খুঁজে দেখুন।" />
      ) : (
        <>
          {/* মূল তালিকা: শুধু সক্রিয় বর্ডার, ক্রমিক ১ থেকে */}
          {activeList.length > 0 ? (
            <>
              <div className="space-y-2 md:hidden">
                {activeList.map((b: Boarder, i: number) => boarderCard(b, i))}
              </div>
              {boarderTable(activeList)}
            </>
          ) : (
            <p className="rounded-3xl border border-slate-200 bg-white/80 p-4 font-medium text-slate-600">
              {q || dueOnly ? "খোঁজার সঙ্গে মিলে এমন সক্রিয় বর্ডার নেই।" : "এখন কোনো সক্রিয় বর্ডার নেই।"}
            </p>
          )}

          {/* বিদায়ী বর্ডার: আলাদা section, নিজস্ব ক্রমিক ১ থেকে */}
          {leftCount > 0 && (
            <section className="space-y-3 pt-2">
              <h2 className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-slate-600 to-slate-500 px-4 py-2 text-lg font-bold text-white shadow-lg shadow-slate-500/25">
                  <Users size={18} className="text-slate-200" />
                  বিদায়ী বর্ডার
                </span>
                <span className="rounded-full bg-white px-3 py-1.5 text-sm font-bold text-slate-600 shadow-sm ring-1 ring-slate-900/[0.05]">
                  {bnNum(leftList.length)} জন
                </span>
                <span aria-hidden className="h-px flex-1 bg-gradient-to-r from-slate-400/50 to-transparent" />
              </h2>
              {leftList.length > 0 ? (
                <>
                  <div className="space-y-2 md:hidden">
                    {leftList.map((b: Boarder, i: number) => boarderCard(b, i, true))}
                  </div>
                  {boarderTable(leftList, true)}
                </>
              ) : (
                <p className="rounded-3xl border border-slate-200 bg-white/80 p-4 font-medium text-slate-600">
                  খোঁজার সঙ্গে মিলে এমন বিদায়ী বর্ডার নেই।
                </p>
              )}
            </section>
          )}
        </>
      )}
      <p className="text-sm text-slate-500">
        হিসাবের ঘরগুলো {selMonthLabel}-এর; বিদায়ী বর্ডারদের ঘরে তাঁদের সর্বশেষ মাসের হিসাব।
        বর্ডারে চাপ দিলে তাঁর সব মাসের সম্পূর্ণ হিসাব ও আদায়ের ইতিহাস খুলবে।
      </p>

      {/* KPI কার্ডের লিস্ট (মালিকের নির্দেশ 2026-12-26) */}
      {kpiList === "due" && (
        <Modal title={`বকেয়া লিস্ট — ${selMonthLabel}`} onClose={() => setKpiList(null)}>
          {dueList.length === 0 ? (
            <p className="rounded-2xl bg-emerald-50 p-4 font-bold text-emerald-800">
              {selHasEntries ? "এই মাসে কারো বকেয়া নেই।" : `${selMonthLabel}-এ কোনো হিসাব নেই।`}
            </p>
          ) : (
            <>
              <p className="mb-3 flex items-baseline justify-between gap-3 rounded-2xl bg-red-50 px-4 py-3">
                <span className="font-bold text-red-800">মোট বকেয়া · {bnNum(dueList.length)} জন</span>
                <b className="whitespace-nowrap text-xl text-red-700">{money(totalDue)}</b>
              </p>
              <div className="space-y-2">
                {dueList.map(({ entry, boarder, due }, i) => (
                  <button key={entry.id} type="button"
                    onClick={() => { setKpiList(null); onOpenBoarder(boarder); }}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-slate-100 bg-white p-3 text-left shadow-sm ring-1 ring-slate-900/[0.04] transition hover:ring-red-300 active:scale-[0.99]">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-rose-500 to-red-600 text-sm font-bold text-white">
                      {bnNum(i + 1)}
                    </span>
                    <Avatar name={boarder!.name} photo={boarder!.photo} size="sm" />
                    <span className="min-w-0 flex-1">
                      <b className="block text-slate-900">{boarder!.name}</b>
                      <span className="block text-[13px] font-medium text-slate-500">
                        ফ্ল্যাট {entry.flatSnapshot || boarder!.flatNumber} · রুম {entry.roomSnapshot || boarder!.roomName}
                        {boarder!.status === "left" ? " · বিদায়ী" : ""}
                      </span>
                    </span>
                    <b className="whitespace-nowrap text-red-700">{money(due)}</b>
                    <ChevronRight size={17} className="shrink-0 text-slate-300" />
                  </button>
                ))}
              </div>
            </>
          )}
        </Modal>
      )}

      {kpiList === "paid" && (
        <Modal title={`আদায়ের লিস্ট — ${selMonthLabel}`} onClose={() => setKpiList(null)}>
          {paidList.length === 0 ? (
            <p className="rounded-2xl bg-amber-50 p-4 font-bold text-amber-800">
              {selHasEntries ? "এই মাসে এখনো কোনো আদায় হয়নি।" : `${selMonthLabel}-এ কোনো হিসাব নেই।`}
            </p>
          ) : (
            <>
              <p className="mb-3 flex items-baseline justify-between gap-3 rounded-2xl bg-emerald-50 px-4 py-3">
                <span className="font-bold text-emerald-800">মোট আদায় · {bnNum(paidList.length)}টি</span>
                <b className="whitespace-nowrap text-xl text-emerald-700">{money(totalPaidMonth)}</b>
              </p>
              <div className="space-y-2">
                {paidList.map(({ payment, boarder }) => (
                  <button key={payment.id} type="button" disabled={!boarder}
                    onClick={() => { if (boarder) { setKpiList(null); onOpenBoarder(boarder); } }}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-slate-100 bg-white p-3 text-left shadow-sm ring-1 ring-slate-900/[0.04] transition hover:ring-emerald-300 active:scale-[0.99] disabled:cursor-default">
                    <Avatar name={boarder?.name || "?"} photo={boarder?.photo} size="sm" />
                    <span className="min-w-0 flex-1">
                      <b className="block text-slate-900">{boarder?.name || "মুছে ফেলা বর্ডার"}</b>
                      <span className="block text-[13px] font-medium text-slate-500">
                        {fmtDate(payment.date)} · {methodLabel(payment.method)}
                        {boarder ? ` · ফ্ল্যাট ${boarder.flatNumber} · রুম ${boarder.roomName}` : ""}
                      </span>
                    </span>
                    <b className="whitespace-nowrap text-emerald-700">{money(payment.amount)}</b>
                    {boarder && <ChevronRight size={17} className="shrink-0 text-slate-300" />}
                  </button>
                ))}
              </div>
            </>
          )}
        </Modal>
      )}

      {kpiList === "vacant" && (
        <Modal title="খালি সিট" onClose={() => setKpiList(null)}>
          {!selHasEntries && state.boarders.length > 0 ? (
            // খালি মাসে কার্ডে ০ আর "হিসাব নেই" দেখায় — modal-এও
            // একই কথা, বর্তমানের আসল সংখ্যা ওই মাসের বলে নয়।
            <p className="rounded-2xl bg-sky-50 p-4 font-bold text-sky-900">
              {selMonthLabel}-এ কোনো হিসাব নেই — তাই খালি সিটের সংখ্যা
              ওই মাসের হিসাবে দেখানো যাচ্ছে না। অন্য মাস বেছে নিন, অথবা
              “মাসিক হিসাব” page থেকে ওই মাসের হিসাব শুরু করুন।
            </p>
          ) : totalSeats <= 0 ? (
            <>
              <p className="rounded-2xl bg-violet-50 p-4 font-bold text-violet-900">
                মোট সিট সংখ্যা এখনো বসানো হয়নি — তাই খালি সিট কয়টা, তা জানা যাচ্ছে না।
              </p>
              <button className={`${btnPrimary} mt-3 w-full`} onClick={() => goTab("settings")}>
                সেটিংসে মোট সিট বসান
              </button>
            </>
          ) : (
            <>
              <p className="mb-3 flex items-baseline justify-between gap-3 rounded-2xl bg-violet-50 px-4 py-3">
                <span className="font-bold text-violet-900">
                  মোট {bnNum(totalSeats)}টি সিট · বর্ডার {bnNum(activeCount)} জন
                </span>
                <b className="whitespace-nowrap text-xl text-violet-700">খালি {bnNum(vacantSeats)}টি</b>
              </p>
              {seatsOver && (
                <p className="mb-3 rounded-2xl bg-red-50 p-3.5 font-bold text-red-800">
                  মোট সিটের চেয়ে বর্ডার বেশি — সেটিংসে মোট সিট সংখ্যা ঠিক করুন।
                </p>
              )}
              <h4 className="mb-2 font-bold text-slate-900">ফ্ল্যাট অনুযায়ী এখন কারা আছেন</h4>
              {flatOccupancy.length === 0 ? (
                <p className="rounded-2xl bg-slate-50 p-4 font-medium text-slate-600">এখন কোনো সক্রিয় বর্ডার নেই।</p>
              ) : (
                <div className="space-y-2">
                  {flatOccupancy.map(({ flat, rooms, count }) => (
                    <div key={flat} className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-100 bg-white p-3 shadow-sm ring-1 ring-slate-900/[0.04]">
                      <span className="rounded-lg bg-teal-700 px-2.5 py-1 font-bold text-white">ফ্ল্যাট {flat}</span>
                      {floorOf(flat) > 0 && (
                        <span className="text-[13px] font-semibold text-slate-500">{floorLabel(floorOf(flat))}</span>
                      )}
                      <span className="flex flex-wrap gap-1.5">
                        {rooms.map(([room, n]) => (
                          <span key={room} className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[13px] font-bold text-amber-900 ring-1 ring-amber-200">
                            রুম {room} · {bnNum(n)} জন
                          </span>
                        ))}
                      </span>
                      <b className="ml-auto whitespace-nowrap text-slate-700">মোট {bnNum(count)} জন</b>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-3 text-sm leading-relaxed text-slate-500">
                সিটের তথ্য শুধু মোট সংখ্যায় বসানো থাকে, রুম অনুযায়ী আলাদা করে বসানো নেই —
                তাই কোন রুমে সিট খালি, তা এখান থেকে বলা যাচ্ছে না। ওপরের তালিকা দেখে
                বোঝা যাবে কোন ফ্ল্যাটের কোন রুমে এখন কয়জন আছেন।
              </p>
              <button className={`${btnGhost} mt-3 w-full`} onClick={() => goTab("flats")}>
                <Building2 size={17} /> ফ্ল্যাট/রুম পেজ দেখুন
              </button>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}

/** Month-by-month account list shared by boarder detail + portal.
 *  Small screens get one card per month (signature always visible);
 *  wider screens get the full table. */
function MonthlyEntries({ entries, state, paidOf, diningOf, dueOf, showFlat }: any) {
  const rows = entries.map((e: BillingEntry) => ({
    e,
    m: state.months.find((x: BillingMonth) => x.id === e.monthId),
    due: dueOf(e),
  }));
  const sig = (e: BillingEntry) => e.signature
    ? <span className="signature-font text-lg leading-tight">{e.signature}</span>
    : <span className="text-slate-400">—</span>;
  return (
    <>
      <div className="space-y-2 md:hidden">
        {rows.map(({ e, m, due }: any) => (
          <div key={e.id} className="rounded-2xl border border-slate-100 bg-gradient-to-br from-white to-teal-50/50 p-4 shadow-sm ring-1 ring-slate-900/[0.04]">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <b className="text-[16px] text-slate-900">{m ? monthLabel(m.year, m.month) : "—"}</b>
                {showFlat && <span className="block text-[13px] font-medium text-slate-500">ফ্ল্যাট {e.flatSnapshot} · রুম {e.roomSnapshot}</span>}
              </div>
              <span className={`whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold ring-1 ${due > 0 ? "bg-red-50 text-red-700 ring-red-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200"}`}>
                {due < 0 ? `অগ্রিম ${money(due)}` : due === 0 ? "পরিশোধিত" : `বকেয়া ${money(due)}`}
              </span>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[14px]">
              {[
                [e.previousDue < 0 ? "পূর্বের অগ্রিম" : "পূর্বের বকেয়া", money(e.previousDue)],
                ["রানিং মাস", money(e.runningRent)],
                ["ওয়াইফাই", money(e.wifiBill)],
                [`ডাইনিং (${diningBreakdown(e, m?.mealRate || 0)})`, money(diningOf(e))],
                ["আদায়", money(paidOf(e))],
              ].map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-2">
                  <dt className="font-medium text-slate-500">{k}</dt>
                  <dd className="font-bold text-slate-900">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 flex items-baseline justify-between gap-2 border-t border-dashed border-slate-200 pt-2.5">
              <span className="text-[13px] font-bold uppercase tracking-wide text-slate-500">স্বাক্ষর</span>
              {sig(e)}
            </p>
          </div>
        ))}
      </div>
      <div className={`hidden md:block ${tableWrapCls}`}>
        <table className="w-full min-w-[680px] border-collapse text-[15px]">
          <thead>
            <tr className={theadCls}>
              {["মাস", "পূর্বের বকেয়া", "রানিং মাস", "ওয়াইফাই", "ডাইনিং", "আদায়", "বর্তমান বকেয়া", "স্বাক্ষর"].map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-2.5 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ e, m, due }: any) => (
              <tr key={e.id} className="border-t border-slate-100">
                <td className="px-3 py-2.5 font-medium">
                  {m ? monthLabel(m.year, m.month) : "—"}
                  {showFlat && <span className="block text-xs text-slate-500">ফ্ল্যাট {e.flatSnapshot} · রুম {e.roomSnapshot}</span>}
                </td>
                <td className="px-3 py-2.5">{money(e.previousDue)}</td>
                <td className="px-3 py-2.5">{money(e.runningRent)}</td>
                <td className="px-3 py-2.5">{money(e.wifiBill)}</td>
                <td className="px-3 py-2.5">{money(diningOf(e))} <span className="block text-xs font-medium text-slate-500">{diningBreakdown(e, m?.mealRate || 0)}</span></td>
                <td className="px-3 py-2.5">{money(paidOf(e))}</td>
                <td className={`px-3 py-2.5 font-bold ${due > 0 ? "text-red-700" : "text-emerald-700"}`}>
                  {due < 0 ? `অগ্রিম ${money(due)}` : money(due)}
                </td>
                <td className="px-3 py-2.5">{sig(e)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Boarder detail: info, every month's full account, payment history with
 *  receipts, and actions (আদায় / বদলান / চেক-আউট / মুছুন). */
function BoarderDetail({ boarder, state, actor, month, paidOf, diningOf, dueOf, onClose, onEdit, onCheckout, onDelete, onPayment, onDueReminder, onReceipt, showToast }: any) {
  const b: Boarder = boarder;
  const myEntries = state.entries
    .filter((e: BillingEntry) => e.boarderId === b.id)
    .sort((a: BillingEntry, c: BillingEntry) => {
      const ma = state.months.find((m: BillingMonth) => m.id === a.monthId);
      const mc = state.months.find((m: BillingMonth) => m.id === c.monthId);
      return (mc?.year || 0) - (ma?.year || 0) || (mc?.month || 0) - (ma?.month || 0);
    });
  const myPayments = state.payments
    .filter((p: Payment) => p.boarderId === b.id)
    .sort((a: Payment, c: Payment) => c.date.localeCompare(a.date));
  const totalPaid = myPayments.reduce((s: number, p: Payment) => s + p.amount, 0);
  // বর্তমান বকেয়া চলতি/সর্বশেষ অতীত মাস থেকে — ভবিষ্যৎ মাস
  // আগে তৈরি থাকলেও ওই মাসের হিসাব বর্তমান বলে দেখাবে না।
  const nowD = new Date();
  const curOrder = nowD.getFullYear() * 12 + (nowD.getMonth() + 1);
  const monthOfEntry = (e: BillingEntry) =>
    state.months.find((m: BillingMonth) => m.id === e.monthId);
  const currentEntry = myEntries.find((e: BillingEntry) => {
    const m = monthOfEntry(e);
    return m && monthOrderOf(m) <= curOrder;
  });
  const currentMonthObj = currentEntry ? monthOfEntry(currentEntry) : undefined;
  const currentDue = currentEntry ? dueOf(currentEntry) : 0;
  const username = boarderUsernames(state.boarders).get(b.id) || boarderUsernameBase(b);
  const usernameHasSuffix = username !== boarderUsernameBase(b);

  return (
    <Modal title={`${b.name} — বিস্তারিত`} onClose={onClose} wide>
      <div className="space-y-5">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#07263d] via-[#0a4a56] to-[#0e7c6b] p-5 text-white shadow-lg">
          <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-40" />
          <span aria-hidden className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full bg-amber-400/25 blur-3xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <Avatar name={b.name} photo={b.photo} size="lg" />
            <div>
            <p className="flex flex-wrap items-center gap-1.5">
              <span className="glass rounded-full px-2.5 py-0.5 text-[13px] font-bold">{b.code}</span>
              <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[13px] font-bold text-amber-950">ফ্ল্যাট {b.flatNumber}</span>
              <span className="glass rounded-full px-2.5 py-0.5 text-[13px] font-bold">রুম {b.roomName}</span>
              {floorOf(b.flatNumber) > 0 && <span className="glass rounded-full px-2.5 py-0.5 text-[13px] font-bold">{floorLabel(floorOf(b.flatNumber))}</span>}
              {b.status === "left" && <span className="rounded-full bg-white/25 px-2.5 py-0.5 text-[13px] font-bold">চলে গেছেন</span>}
            </p>
            <p className="mt-2.5 text-sm leading-relaxed text-teal-50/95">
              <span className="mb-1 flex flex-wrap items-center gap-2">
                <WhatsAppButton num={b.mobile} name={b.name} showEmpty />
                <FacebookButton link={b.facebook} name={b.name} showEmpty />
                {(!b.mobile.replace(/\D/g, "") || !fbLink(b.facebook)) && (
                  <span className="font-semibold text-teal-100/90">
                    {[!b.mobile.replace(/\D/g, "") && "WhatsApp নম্বর নেই", !fbLink(b.facebook) && "Facebook link নেই"].filter(Boolean).join(" · ")}
                    {" — তথ্য বদলান থেকে যোগ করুন"}
                  </span>
                )}
              </span>
              {(b.nid || "").replace(/[^0-9০-৯]/g, "")
                ? <>NID নম্বর: <b>{b.nid}</b><br /></>
                : <span className="font-semibold text-teal-100/90">NID নম্বর নেই — তথ্য বদলান থেকে যোগ করুন<br /></span>}
              {b.emergency && <>জরুরি যোগাযোগ: {b.emergency}<br /></>}
              যোগদান: {fmtDate(b.joinDate)}
              {b.leaveDate && <> · চলে গেছেন: {fmtDate(b.leaveDate)}</>}
              <br />মাসিক ভাড়া {money(b.rent)}
              {b.wifi && " · ওয়াইফাই"}
              {b.dining && " · ডাইনিং"}
              {b.deposit > 0 && ` · জামানত ${money(b.deposit)}`}
            </p>
            {b.remarks && <p className="mt-1 text-sm text-teal-100/85">মন্তব্য: {b.remarks}</p>}
            <p className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-teal-100/90">পোর্টাল Username:</span>
              <span className="rounded-lg bg-white px-2.5 py-1 font-bold text-teal-950">{username}</span>
              <button type="button" className="glass inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1 text-sm font-bold transition hover:bg-white/25 active:scale-[0.97]"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(username);
                    showToast?.("Username copy হয়েছে — বর্ডারকে জানিয়ে দিন।");
                  } catch {
                    showToast?.(`Username: ${username}`);
                  }
                }}>
                <Copy size={14} /> Copy
              </button>
            </p>
            {usernameHasSuffix && (
              <p className="mt-1 text-[13px] text-teal-100/85">
                একই username আরেকজনের থাকায় শেষে সংখ্যা যোগ হয়েছে।
              </p>
            )}
            </div>
          </div>
          <div className="glass rounded-2xl px-4 py-3 text-right">
            <p className="text-[13px] font-bold uppercase tracking-wide text-teal-100/90">{currentDue < 0 ? "অগ্রিম আছে" : "বর্তমান বকেয়া"}</p>
            <p className={`text-[28px] font-bold leading-tight ${currentDue > 0 ? "text-rose-300" : "text-emerald-300"}`}>
              {money(currentDue)}
            </p>
            <p className="text-sm font-medium text-teal-50/90">মোট পরিশোধ {money(totalPaid)}</p>
          </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {currentEntry && currentMonthObj && !currentMonthObj.locked && b.status === "active" && (
            <button className={btnPrimary} onClick={() => onPayment(currentEntry)}>
              + আদায় নিন
            </button>
          )}
          {currentEntry && currentDue > 0 && (
            <DueReminderButton onSend={() => onDueReminder(b, currentEntry)} />
          )}
          <button className={btnGhost} onClick={() => onEdit(b)}>
            <Pencil size={16} /> তথ্য বদলান
          </button>
          {b.status === "active" && (
            <button className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-[15px] font-bold text-amber-900 shadow-sm transition hover:bg-amber-100 active:scale-[0.98]"
              onClick={() => onCheckout(b)}>
              চেক-আউট
            </button>
          )}
          <button className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-gradient-to-r from-rose-500 to-red-600 px-3.5 py-2 text-[15px] font-bold text-white shadow-lg shadow-red-500/25 transition hover:brightness-110 active:scale-[0.98]"
            onClick={() => onDelete(b)}>
            <Trash2 size={16} /> মুছুন
          </button>
        </div>

        <div>
          <h3 className="mb-2.5 flex items-center gap-2 text-lg font-bold text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow"><ClipboardList size={16} /></span>
            মাসে মাসে সম্পূর্ণ হিসাব
          </h3>
          {myEntries.length === 0 ? (
            <p className="text-slate-600">এখনো কোনো মাসের হিসাব তৈরি হয়নি।</p>
          ) : (
            <MonthlyEntries entries={myEntries} state={state} paidOf={paidOf}
              diningOf={diningOf} dueOf={dueOf} showFlat />
          )}
        </div>

        <div>
          <h3 className="mb-2.5 flex items-center gap-2 text-lg font-bold text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow"><Receipt size={16} /></span>
            আদায়ের ইতিহাস
          </h3>
          {myPayments.length === 0 ? (
            <p className="text-slate-600">এখনো কোনো আদায়ের রেকর্ড নেই।</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {myPayments.map((p: Payment) => {
                const m = state.months.find((x: BillingMonth) => x.id === p.monthId);
                return (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="text-slate-700">
                      {fmtDate(p.date)} · {methodLabel(p.method)}
                      {p.trxId && ` · TrxID ${p.trxId}`}
                      <span className="block text-sm text-slate-500">
                        {m ? monthLabel(m.year, m.month) : ""} · গ্রহণ করেছেন {p.receivedBy}
                      </span>
                    </span>
                    <span className="flex items-center gap-3">
                      <b className="text-emerald-700">{money(p.amount)}</b>
                      <button onClick={() => onReceipt(p)}
                        className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-1.5 text-sm font-bold text-teal-900 transition hover:bg-teal-100 active:scale-[0.97]">
                        <Receipt size={14} /> রশিদ {p.receiptNo}
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}

/** Read-only arrangement: floor (countdown) → flat → room (A/B/C) → boarders.
 *  Structure is derived from boarders; the only add action is বর্ডার যোগ করুন. */
function FlatsView({ state, arrangement, onAddBoarder, onEditBoarder, goLedgerFlat, showToast, paidOf, dueOf, onEnsureMonth }: any) {
  // মাস সিলেক্টর: বেছে নেওয়া মাসের আদায়/বকেয়া প্রতি বর্ডারের পাশে
  // ও PDF-এ দেখাবে; default সর্বশেষ মাস।
  const [selMonthId, setSelMonthId] = useState("");
  // সিলেক্টরে বিগত ১২ ও সামনের ২৪ মাস সবসময় থাকে;
  // তথ্যে না থাকা মাস বাছলে
  // value আসে "cal:YYYY-MM" — তখন খালি বার্তা দেখাবে।
  const selCalKey = selMonthId.startsWith("cal:") ? selMonthId.slice(4) : "";
  const month: BillingMonth | undefined = selCalKey
    ? undefined
    : state.months.find((m: BillingMonth) => m.id === selMonthId) ||
      sortedBillingMonths(state.months)[0];
  const selMonthKey = month ? monthKeyOf(month.year, month.month)
    : selCalKey || todayISO().slice(0, 7);
  const selMonthLabel = calMonthLabel(selMonthKey);
  const selHasEntries = !!month &&
    state.entries.some((e: BillingEntry) => e.monthId === month.id);
  const entryOf = (boarderId: string): BillingEntry | undefined =>
    month ? state.entries.find(
      (e: BillingEntry) => e.monthId === month.id && e.boarderId === boarderId
    ) : undefined;
  // বিদায়ী বর্ডাররা ফ্ল্যাট/রুমের সাজে থাকেন না — নিচে আলাদা
  // "বিদায়ী বর্ডার" section-এ নিজস্ব ক্রমিকসহ (মালিকের নির্দেশ)।
  const leftBoarders = [...state.boarders]
    .filter((b: Boarder) => b.status === "left")
    .sort(compareBoarderSerial);
  const flatMonthById = new Map<string, BillingMonth>(
    state.months.map((m: BillingMonth) => [m.id, m]));
  const latestEntryOf = (boarderId: string): BillingEntry | undefined =>
    state.entries
      .filter((e: BillingEntry) => e.boarderId === boarderId && flatMonthById.has(e.monthId))
      .sort((a: BillingEntry, b: BillingEntry) =>
        monthOrderOf(flatMonthById.get(b.monthId)!) - monthOrderOf(flatMonthById.get(a.monthId)!))[0];
  /** তলা → ফ্ল্যাট → রুম → বর্ডার তালিকার শিট PDF:
   *  ফ্ল্যাট/রুম, নাম, বেছে নেওয়া মাসের আদায় ও বকেয়া/অগ্রিম, মোবাইল। */
  const downloadFlatsPdf = async () => {
    const rows: any[][] = [];
    for (const floorGroup of arrangement) {
      for (const flat of floorGroup.flats) {
        for (const room of flat.rooms) {
          for (const b of room.boarders as Boarder[]) {
            const e = entryOf(b.id);
            const due = e ? dueOf(e) : null;
            rows.push([
              { text: `ফ্ল্যাট ${flat.flatNumber} · রুম ${room.roomName}`,
                sub: floorGroup.floor > 0 ? floorLabel(floorGroup.floor) : undefined },
              { text: b.name, tone: "strong" },
              e ? { text: money(paidOf(e)), tone: "ok" } : { text: "—", tone: "muted" },
              due === null ? { text: "—", tone: "muted" }
                : due > 0 ? { text: money(due), tone: "due" }
                : due < 0 ? { text: money(due), tone: "ok" }
                : { text: "পরিশোধিত", tone: "ok" },
              { text: b.mobile || "—" },
            ]);
          }
        }
      }
    }
    if (leftBoarders.length) {
      rows.push([{ text: "বিদায়ী বর্ডার", sub: `${bnNum(leftBoarders.length)} জন`, section: true }]);
      leftBoarders.forEach((b: Boarder, i: number) => {
        const e = latestEntryOf(b.id);
        const due = e ? dueOf(e) : null;
        rows.push([
          { text: `ফ্ল্যাট ${b.flatNumber} · রুম ${b.roomName}`,
            sub: b.leaveDate ? `চলে গেছেন: ${fmtDate(b.leaveDate)}` : undefined },
          { text: `${bnNum(i + 1)}. ${b.name}`, tone: "strong" },
          e ? { text: money(paidOf(e)), tone: "ok" } : { text: "—", tone: "muted" },
          due === null ? { text: "—", tone: "muted" }
            : due > 0 ? { text: money(due), tone: "due" }
            : due < 0 ? { text: money(due), tone: "ok" }
            : { text: "পরিশোধিত", tone: "ok" },
          { text: b.mobile || "—" },
        ]);
      });
    }
    try {
      await downloadSheetPdf(
        `ফ্ল্যাট-রুম-তালিকা-${selMonthKey}.pdf`, {
        title: "ফ্ল্যাট/রুম অনুযায়ী বর্ডার",
        subtitle: `সক্রিয় ${bnNum(selHasEntries ? rows.length - (leftBoarders.length ? leftBoarders.length + 1 : 0) : 0)} জন` +
          (leftBoarders.length ? ` · বিদায়ী ${bnNum(leftBoarders.length)} জন` : "") +
          ` · হিসাব: ${selMonthLabel}` +
          (selHasEntries ? "" : ` · ${selMonthLabel}-এর কোনো হিসাব নেই`) +
          ` · ${fmtDate(todayISO())}`,
        columns: [
          { header: "ফ্ল্যাট/রুম", width: 2.3 },
          { header: "নাম", width: 3 },
          { header: "আদায়", subHeader: `${selMonthLabel}-এ দিয়েছেন`, width: 1.8, align: "right" },
          { header: "বকেয়া · অগ্রিম", subHeader: "লাল বকেয়া · সবুজ অগ্রিম", width: 2, align: "right" },
          { header: "মোবাইল", width: 1.9 },
        ],
        rows,
        emptyText: "এখনো কোনো বর্ডার নেই।",
      });
      showToast("ফ্ল্যাট/রুম তালিকার PDF ডাউনলোড হয়েছে।");
    } catch { showToast("PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।"); }
  };
  return (
    <div className="animate-rise space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={Building2} title="ফ্ল্যাট/রুম অনুযায়ী" chip="from-sky-500 to-blue-600"
          sub={<>আদায়/বকেয়া {selMonthLabel}-এর</>} />
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <MonthSelect value={selMonthId || month?.id || `cal:${selMonthKey}`}
            onChange={(v: string) => { setSelMonthId(v); if (!v.startsWith("cal:")) onEnsureMonth?.(v); }}
            options={billingViewMonthOptions(state.months)} />
          <button className={btnGhost} onClick={downloadFlatsPdf}>
            <FileText size={17} /> PDF ডাউনলোড
          </button>
          <button className={`${btnAccent} col-span-2 px-4 sm:col-span-1`} onClick={onAddBoarder}><Plus size={20} /> বর্ডার যোগ করুন</button>
        </div>
      </div>
      {!selHasEntries && arrangement.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-3xl border border-sky-200 bg-sky-50 p-4 font-medium text-sky-900 sm:p-5">
          <CalendarDays size={20} className="mt-0.5 shrink-0 text-sky-600" />
          <span>{selMonthLabel}-এ কোনো হিসাব নেই। অন্য মাস বেছে নিন, অথবা “মাসিক হিসাব” page থেকে ওই মাসের হিসাব শুরু করুন।</span>
        </div>
      )}
      {arrangement.length === 0 ? (
        <EmptyState icon={Building2}
          title={leftBoarders.length ? "এখন কোনো সক্রিয় বর্ডার নেই" : "এখনো কোনো বর্ডার নেই"}
          text={leftBoarders.length
            ? "সব বর্ডার চেক-আউট করেছেন — তাঁরা নিচে “বিদায়ী বর্ডার” section-এ আছেন। নতুন বর্ডার যোগ করলেই এখানে সাজিয়ে দেখা যাবে।"
            : "বর্ডার যোগ করলেই এখানে সাজিয়ে দেখা যাবে।"}>
          <button className={`${btnAccent} mt-5 px-5`} onClick={onAddBoarder}>
            <Plus size={19} /> বর্ডার যোগ করুন
          </button>
        </EmptyState>
      ) : (
        arrangement.map((floorGroup: any) => (
          <section key={floorGroup.floor}>
            <h2 className="mb-3.5 flex items-center gap-2.5">
              <span className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-[#0a2e4a] to-[#0e7c6b] px-4 py-2 text-lg font-bold text-white shadow-lg shadow-teal-900/25">
                <Layers size={18} className="text-amber-300" />
                {floorGroup.floor > 0 ? floorLabel(floorGroup.floor) : "তলা জানা নেই"}
              </span>
              <span className="rounded-full bg-white px-3 py-1.5 text-sm font-bold text-slate-600 shadow-sm ring-1 ring-slate-900/[0.05]">{bnNum(selHasEntries ? floorGroup.count : 0)} জন বর্ডার</span>
              <span aria-hidden className="h-px flex-1 bg-gradient-to-r from-teal-600/40 to-transparent" />
            </h2>
            <div className="stagger grid gap-2.5 sm:gap-4 lg:grid-cols-2">
              {floorGroup.flats.map((flat: any) => (
                <div key={flat.flatNumber} className="card-lift overflow-hidden rounded-3xl border border-white/70 bg-white/95 shadow-[0_14px_40px_-20px_rgba(8,47,73,0.4)] ring-1 ring-slate-900/[0.04]">
                  <div className="relative flex flex-wrap items-center justify-between gap-2 overflow-hidden bg-gradient-to-r from-[#0a2e4a] via-[#0b4a56] to-[#0e7c6b] px-5 py-3.5 text-white">
                    <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-40" />
                    <span className="relative inline-flex items-center gap-2 text-lg font-bold">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow ring-1 ring-white/30">
                        <Home size={18} />
                      </span>
                      ফ্ল্যাট {flat.flatNumber}
                    </span>
                    <button className="glass relative inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold transition hover:bg-white/25 active:scale-[0.97]"
                      onClick={() => goLedgerFlat(flat.flatNumber, month?.id)}>
                      <ClipboardList size={15} /> এই ফ্ল্যাটের হিসাব
                    </button>
                  </div>
                  <div className="p-3.5 pt-3 sm:p-5 sm:pt-4">
                  <div className="mt-3 space-y-3 sm:mt-4 sm:space-y-4">
                    {flat.rooms.map((room: any) => (
                      <div key={room.roomName} className="rounded-2xl bg-gradient-to-br from-amber-50/90 to-teal-50/60 p-3.5 ring-1 ring-amber-100">
                        <h3 className="mb-2 flex items-center gap-2 font-bold text-slate-900">
                          <span className="rounded-lg bg-amber-400 px-2.5 py-0.5 text-amber-950 shadow-sm">রুম {room.roomName}</span>
                          <span className="text-sm font-semibold text-slate-500">
                            {bnNum(selHasEntries ? room.boarders.length : 0)} জন
                          </span>
                        </h3>
                        <ul className="divide-y divide-white/80">
                          {room.boarders.map((b: Boarder) => (
                            <li key={b.id} className="flex flex-wrap items-center gap-2.5 py-2.5">
                              <Avatar name={b.name} photo={b.photo} size="sm" />
                              <span className="min-w-[130px] flex-1">
                                <b className="text-slate-900">{b.name}</b>
                                <span className="flex items-center gap-2 text-sm font-medium text-slate-500">
                                  {b.code}
                                  <WhatsAppButton num={b.mobile} name={b.name} small showEmpty />
                                  <FacebookButton link={b.facebook} name={b.name} small showEmpty />
                                </span>
                              </span>
                              <span className="rounded-full bg-teal-700 px-3 py-1 text-sm font-bold text-white shadow-sm">
                                ভাড়া {money(entryOf(b.id)?.runningRent ?? b.rent)}
                              </span>
                              {(() => {
                                const e = entryOf(b.id);
                                if (!e) return (
                                  <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-500 ring-1 ring-slate-200">
                                    এই মাসে হিসাব নেই
                                  </span>
                                );
                                const due = dueOf(e);
                                return (
                                  <span className={`rounded-full px-3 py-1 text-sm font-bold ring-1 ${
                                    due > 0
                                      ? "bg-red-50 text-red-700 ring-red-200"
                                      : "bg-emerald-50 text-emerald-700 ring-emerald-200"}`}>
                                    আদায় {money(paidOf(e))} · {due > 0 ? `বকেয়া ${money(due)}` : due < 0 ? `অগ্রিম ${money(due)}` : "পরিশোধিত"}
                                  </span>
                                );
                              })()}
                              <button className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-700 shadow-sm transition hover:border-teal-300 hover:text-teal-800 active:scale-[0.97]"
                                onClick={() => onEditBoarder(b)}>
                                <Pencil size={14} /> বদলান
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))
      )}
      {leftBoarders.length > 0 && (
        <section>
          <h2 className="mb-3.5 flex items-center gap-2.5">
            <span className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-slate-600 to-slate-500 px-4 py-2 text-lg font-bold text-white shadow-lg shadow-slate-500/25">
              <Users size={18} className="text-slate-200" />
              বিদায়ী বর্ডার
            </span>
            <span className="rounded-full bg-white px-3 py-1.5 text-sm font-bold text-slate-600 shadow-sm ring-1 ring-slate-900/[0.05]">{bnNum(leftBoarders.length)} জন</span>
            <span aria-hidden className="h-px flex-1 bg-gradient-to-r from-slate-400/50 to-transparent" />
          </h2>
          <div className="overflow-hidden rounded-3xl border border-white/70 bg-white/95 shadow-[0_14px_40px_-20px_rgba(8,47,73,0.4)] ring-1 ring-slate-900/[0.04]">
            <ul className="divide-y divide-slate-100 px-5">
              {leftBoarders.map((b: Boarder, i: number) => {
                const e = latestEntryOf(b.id);
                const due = e ? dueOf(e) : null;
                return (
                  <li key={b.id} className="flex flex-wrap items-center gap-2.5 py-3 opacity-80">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-500 text-sm font-bold text-white">
                      {bnNum(i + 1)}
                    </span>
                    <Avatar name={b.name} photo={b.photo} size="sm" />
                    <span className="min-w-[150px] flex-1">
                      <b className="text-slate-900">{b.name}</b>
                      <span className="block text-sm font-medium text-slate-500">
                        ফ্ল্যাট {b.flatNumber} · রুম {b.roomName}
                        {b.leaveDate && ` · চলে গেছেন: ${fmtDate(b.leaveDate)}`}
                      </span>
                    </span>
                    {due === null ? (
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-bold text-slate-500 ring-1 ring-slate-200">হিসাব নেই</span>
                    ) : (
                      <span className={`rounded-full px-3 py-1 text-sm font-bold ring-1 ${
                        due > 0 ? "bg-red-50 text-red-700 ring-red-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200"}`}>
                        {due > 0 ? `সর্বশেষ বকেয়া ${money(due)}` : due < 0 ? `অগ্রিম ${money(due)}` : "পরিশোধিত"}
                      </span>
                    )}
                    <button className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-bold text-slate-700 shadow-sm transition hover:border-teal-300 hover:text-teal-800 active:scale-[0.97]"
                      onClick={() => onEditBoarder(b)}>
                      <Pencil size={14} /> বদলান
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}

function LedgerView({ state, actor, month, rows, totals, floors, flatNumbers, ledgerFloor, setLedgerFloor, ledgerFlat, setLedgerFlat, setMonthId, boarderById, paidOf, diningOf, dueOf, onUpdateEntry, onSaveSettings, onToggleService, onRollover, onAddMonth, onToggleLock, onPayment, onSignature, onPrint, onPdf, onShare, paymentsOf, onReceipt, showToast }: any) {
  const [search, setSearch] = useState("");
  const [dueOnly, setDueOnly] = useState(false);
  const displayRows = rows.filter((e: BillingEntry) => {
    if (dueOnly && dueOf(e) <= 0) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const b = boarderById(e.boarderId);
    const qd = enDigits(q);
    return (b?.name || "").toLowerCase().includes(q) ||
      enDigits((b?.code || "").toLowerCase()).includes(qd) ||
      enDigits(b?.mobile || "").includes(qd) ||
      enDigits(b?.nid || "").includes(qd) ||
      enDigits(e.flatSnapshot).includes(qd);
  });
  const [mealRate, setMealRate] = useState(String(month.mealRate));
  const [wifiAmount, setWifiAmount] = useState(String(month.wifiAmount));
  const [dueDate, setDueDate] = useState(month.dueDate || "");
  const [newYear, setNewYear] = useState(String(month.year));
  const [newMonth, setNewMonth] = useState(String(month.month));
  useEffect(() => {
    setMealRate(String(month.mealRate));
    setWifiAmount(String(month.wifiAmount));
    setDueDate(month.dueDate || "");
  }, [month.id, month.mealRate, month.wifiAmount, month.dueDate]);

  // Rate changes re-price everyone's ledger, so they need one explicit
  // in-page confirmation — visible, never a silently dismissed dialog.
  const [pendingSettings, setPendingSettings] = useState<Partial<BillingMonth> | null>(null);
  const requestSaveSettings = () => {
    const patch: Partial<BillingMonth> = {
      mealRate: Math.max(0, Number(mealRate) || 0),
      wifiAmount: Math.max(0, Number(wifiAmount) || 0),
      dueDate,
    };
    const rateChanged = patch.mealRate !== month.mealRate || patch.wifiAmount !== month.wifiAmount;
    if (rateChanged && rows.length > 0) { setPendingSettings(patch); return; }
    setPendingSettings(null);
    onSaveSettings(patch, true);
  };
  /** Auto/পোর্টাল থেকে এই মাসে আজ পর্যন্ত কয় মিল — মিল সংখ্যার নিচে ছোট
   *  করে দেখানো হয়, যাতে Admin বুঝতে পারেন অঙ্কটা কোথা থেকে এলো।
   *  মিল সংখ্যা হাতে বদলানোও যাবে আগের মতোই। */
  const portalMealsOf = (e: BillingEntry): number =>
    portalMealTotal(state, e.boarderId, month.year, month.month);
  /** Badge shown when Wi-Fi/dining is off for this boarder, so a ৳০
   *  charge explains itself; one tap turns the service on. */
  const serviceBadges = (e: BillingEntry) => {
    const b = boarderById(e.boarderId);
    if (!b) return null;
    const off: { service: "wifi" | "dining"; label: string }[] = [];
    if (!b.wifi) off.push({ service: "wifi", label: "ওয়াইফাই বন্ধ আছে" });
    if (e.diningEnabled === false) off.push({ service: "dining", label: "এই মাসে ডাইনিং বন্ধ আছে" });
    if (!off.length && !(e.mealCount > 0 && month.mealRate === 0)) return null;
    return (
      <span className="mt-1.5 flex flex-wrap gap-1.5">
        {off.map((o) => (
          <button key={o.service} disabled={month.locked}
            onClick={() => onToggleService(e, o.service)}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[13px] font-bold text-amber-900 ring-1 ring-amber-300 transition hover:bg-amber-200 active:scale-[0.97] disabled:opacity-50">
            <AlertTriangle size={13} /> {o.label} — চালু করুন
          </button>
        ))}
        {e.mealCount > 0 && month.mealRate === 0 && e.diningEnabled !== false && (
          <span className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[13px] font-bold text-rose-900 ring-1 ring-rose-300">
            <AlertTriangle size={13} /> মিল রেট বসানো হয়নি — ওপরে সেটিংসে বসান
          </span>
        )}
      </span>
    );
  };
  const hasPriorEntry = (entry: BillingEntry): boolean => {
    const monthById = new Map<string, BillingMonth>(state.months.map((m: BillingMonth) => [m.id, m]));
    return state.entries.some((e: BillingEntry) =>
      e.boarderId === entry.boarderId && e.id !== entry.id &&
      monthById.has(e.monthId) &&
      monthOrderOf(monthById.get(e.monthId)!) < monthOrderOf(month as BillingMonth));
  };
  const numCell = (entry: BillingEntry, field: "previousDue" | "runningRent" | "wifiBill" | "mealCount") => (
    <input
      type="number" inputMode="numeric"
      min={field === "previousDue" ? undefined : 0}
      step={field === "mealCount" ? 1 : "any"}
      aria-label={field}
      title={field === "previousDue" && hasPriorEntry(entry)
        ? "পূর্বের বকেয়া আগের মাসের হিসাব থেকে নিজে আসে"
        : undefined}
      className="min-h-[42px] w-24 rounded-lg border border-slate-200 bg-slate-50/80 px-2 py-1.5 text-right font-semibold outline-none transition focus:border-teal-600 focus:bg-white focus:ring-4 focus:ring-teal-600/15 disabled:bg-slate-100 disabled:text-slate-500"
      defaultValue={entry[field]}
      disabled={month.locked || (field === "previousDue" && hasPriorEntry(entry))}
      key={`${entry.id}-${field}-${entry[field]}`}
      onBlur={(e) => {
        const raw = e.target.value.trim();
        if (raw === "") { e.target.value = String(entry[field]); return; }
        let v = Number(raw);
        if (isNaN(v)) { e.target.value = String(entry[field]); showToast("সঠিক সংখ্যা বসান।"); return; }
        if (field !== "previousDue" && v < 0) {
          e.target.value = String(entry[field]);
          showToast("এই ঘরে ঋণাত্মক অঙ্ক বসানো যাবে না।");
          return;
        }
        if (field === "mealCount") v = Math.round(v);
        if (v !== entry[field]) {
          onUpdateEntry(entry, { [field]: v },
            `${boarderById(entry.boarderId)?.name || ""} — ${field === "mealCount" ? "মিল সংখ্যা" : field === "runningRent" ? "রানিং মাস" : field === "wifiBill" ? "ওয়াইফাই বিল" : "পূর্বের বকেয়া"} ${entry[field]} → ${v}`);
        }
      }}
    />
  );

  return (
    <div className="animate-rise space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={ClipboardList} title="মাসিক হিসাব" chip="from-amber-500 to-orange-600"
          sub={<>
            <b className="text-slate-800">{monthLabel(month.year, month.month)}</b>
            {month.locked && <span className="ml-2 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800 ring-1 ring-red-200">লক করা</span>}
            {month.dueDate && <> · জমার শেষ তারিখ <b className="text-red-700">{fmtDate(month.dueDate)}</b></>}
          </>} />
        <div className="grid w-full grid-cols-3 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <button className={btnPrimary} onClick={onPdf}><FileText size={17} /> PDF ডাউনলোড</button>
          <button className={btnAccent} onClick={onShare}><Share2 size={17} /> শেয়ার করুন</button>
          <button className={btnGhost} onClick={onPrint}><Printer size={17} /> প্রিন্ট</button>
        </div>
      </div>

      <div className="stagger grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <StatCard icon={Wallet} label="মোট ধার্য" value={money(totals.previous + totals.running + totals.wifi + totals.dining)}
          sub="পূর্বের বকেয়াসহ" tile="from-sky-500 to-blue-600 shadow-blue-500/35" glow="bg-sky-300/30" />
        <StatCard icon={HandCoins} label="মোট আদায়" value={money(totals.paid)}
          sub={monthLabel(month.year, month.month)} tile="from-emerald-500 to-green-600 shadow-emerald-500/35" glow="bg-emerald-300/30" />
        <StatCard icon={AlertTriangle} label={totals.due < 0 ? "মোট অগ্রিম" : "মোট বকেয়া"} value={money(totals.due)}
          sub={totals.due > 0 ? "আদায় বাকি আছে" : "হিসাব পরিষ্কার"}
          tile={totals.due > 0 ? "from-rose-500 to-red-600 shadow-red-500/35" : "from-teal-500 to-emerald-600 shadow-emerald-600/35"}
          glow={totals.due > 0 ? "bg-rose-300/30" : "bg-emerald-300/30"} />
        <StatCard icon={UtensilsCrossed} label="মোট মিল" value={`${bnNum(totals.meals)}টি`}
          sub={`ডাইনিং চার্জ ${money(totals.dining)}`} tile="from-amber-500 to-orange-600 shadow-orange-500/35" glow="bg-orange-300/30" />
      </div>

      <div className={cardCls}>
        <h2 className="mb-3 flex items-center gap-2.5 text-lg font-bold text-slate-900 sm:mb-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow"><SettingsIcon size={18} /></span>
          মাসের সেটিংস
          {month.locked && <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-800 ring-1 ring-red-200">লক করা — বদলানো যাবে না</span>}
        </h2>
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
          <div className="col-span-2 sm:col-span-1"><Field label="মাস বেছে নিন">
            <MonthSelect full value={month.id} onChange={setMonthId}
              options={billingMonthOptions(state.months)} />
          </Field></div>
          <Field label="মিল রেট (টাকা)">
            <input className={inputCls} type="number" min="0" value={mealRate} disabled={month.locked}
              onChange={(e) => setMealRate(e.target.value)} />
          </Field>
          <Field label="ওয়াইফাই বিল (টাকা)">
            <input className={inputCls} type="number" min="0" value={wifiAmount} disabled={month.locked}
              onChange={(e) => setWifiAmount(e.target.value)} />
          </Field>
          <Field label="ভাড়া জমার শেষ তারিখ">
            <input className={inputCls} type="date" value={dueDate} disabled={month.locked}
              onChange={(e) => setDueDate(e.target.value)} />
          </Field>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-4 sm:flex sm:flex-wrap">
          <button className={`${btnPrimary} col-span-2 sm:col-span-1`} disabled={month.locked} onClick={requestSaveSettings}>
            সেটিংস সংরক্ষণ করুন
          </button>
          <button className={btnGhost} onClick={onRollover}>
            <CalendarDays size={16} /> নতুন মাস শুরু করুন
          </button>
          <button className={btnGhost} onClick={onToggleLock}>
            {month.locked ? "মাস আনলক করুন" : "মাস লক করুন"}
          </button>
        </div>
        {pendingSettings && (
          <div className="mt-4 rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50 p-4 shadow-sm" role="alert">
            <p className="flex items-start gap-2 font-semibold text-amber-950">
              <AlertTriangle size={19} className="mt-0.5 shrink-0 text-amber-600" />
              <span>
                মিল রেট {money(month.mealRate)} → {money(pendingSettings.mealRate ?? month.mealRate)} এবং
                ওয়াইফাই {money(month.wifiAmount)} → {money(pendingSettings.wifiAmount ?? month.wifiAmount)} বসালে
                এই মাসের <b>সবার হিসাব এখনই বদলে যাবে</b> (ডাইনিং = মিল সংখ্যা × মিল রেট, ওয়াইফাই চালু থাকা সবার বিলে যোগ হবে)।
              </span>
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={btnAccent}
                onClick={() => { const patch = pendingSettings; setPendingSettings(null); onSaveSettings(patch, true); }}>
                <Check size={16} /> হ্যাঁ, সংরক্ষণ করুন
              </button>
              <button className={btnGhost} onClick={() => setPendingSettings(null)}>বাতিল</button>
            </div>
          </div>
        )}
        <div className="mt-3 grid grid-cols-2 items-end gap-2.5 border-t border-slate-100 pt-3 sm:mt-4 sm:flex sm:flex-wrap sm:gap-3 sm:pt-4">
          <Field label="অন্য মাস যোগ — বছর">
            <input className={inputCls} type="number" value={newYear} onChange={(e) => setNewYear(e.target.value)} />
          </Field>
          <Field label="মাস (1–12)">
            <input className={inputCls} type="number" min="1" max="12" value={newMonth} onChange={(e) => setNewMonth(e.target.value)} />
          </Field>
          <button className={btnGhost}
            onClick={() => onAddMonth(Number(newYear) || month.year, Math.min(12, Math.max(1, Number(newMonth) || 1)))}>
            মাস যোগ করুন
          </button>
          <div className="col-span-2 grid grid-cols-2 gap-2.5 sm:ml-auto sm:flex sm:gap-3">
            <Field label="তলা">
              <select className={inputCls} value={ledgerFloor}
                onChange={(e) => { setLedgerFloor(e.target.value); setLedgerFlat("all"); }}>
                <option value="all">সব তলা</option>
                {floors.map((f: number) => <option key={f} value={f}>{floorLabel(f)}</option>)}
              </select>
            </Field>
            <Field label="ফ্ল্যাট">
              <select className={inputCls} value={ledgerFlat} onChange={(e) => setLedgerFlat(e.target.value)}>
                <option value="all">সব ফ্ল্যাট</option>
                {flatNumbers.map((f: string) => (
                  <option key={f} value={f}>ফ্ল্যাট {f} ({floorLabel(floorOf(f))})</option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      </div>

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-3xl border border-white/70 bg-white/95 p-3.5 shadow-[0_12px_36px_-20px_rgba(8,47,73,0.35)] ring-1 ring-slate-900/[0.04]">
          <div className="relative min-w-0 flex-1 basis-full sm:basis-auto">
            <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={`${inputCls} pl-11`} value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="নাম, আইডি, মোবাইল বা ফ্ল্যাট নম্বর দিয়ে খুঁজুন" aria-label="হিসাব খুঁজুন" />
          </div>
          <button onClick={() => setDueOnly(!dueOnly)} aria-pressed={dueOnly}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-[15px] font-bold transition active:scale-[0.97] ${
              dueOnly ? "bg-gradient-to-r from-rose-500 to-red-600 text-white shadow-lg shadow-red-500/30"
                      : "border border-slate-200 bg-white text-slate-700 shadow-sm hover:border-red-300 hover:text-red-700"}`}>
            <AlertTriangle size={16} /> শুধু বকেয়া
          </button>
          <span className="rounded-full bg-teal-50 px-3 py-1.5 text-sm font-bold text-teal-900">{bnNum(displayRows.length)} জন দেখাচ্ছে</span>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState icon={ClipboardList} title="এই মাসে এখনো কোনো হিসাব নেই"
          text="বর্ডার যোগ করলেই তাদের হিসাব এখানে আসবে। সব অঙ্ক শূন্য থেকে শুরু হবে।" />
      ) : displayRows.length === 0 ? (
        <div className={`${cardCls} py-10 text-center`}>
          <p className="text-slate-600">খোঁজার সঙ্গে মিলে এমন কেউ নেই।</p>
        </div>
      ) : (
        <>
        {/* Mobile: one card per boarder — no sideways scrolling table */}
        <div className="space-y-2 md:hidden">
          {displayRows.map((e: BillingEntry) => {
            const b = boarderById(e.boarderId);
            const due = dueOf(e);
            const pays = paymentsOf(e);
            return (
              <div key={e.id} className="rounded-3xl border border-white/70 bg-white/95 p-3.5 shadow-[0_12px_36px_-20px_rgba(8,47,73,0.4)] ring-1 ring-slate-900/[0.04] sm:p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <Avatar name={b?.name || "?"} photo={b?.photo} />
                    <div>
                      <b className="text-[17px] text-slate-900">{b?.name || "—"}</b>
                      <span className="ml-1.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-600">{b?.code}</span>
                      <p className="mt-1 flex gap-1.5">
                        <span className="rounded-full bg-teal-700 px-2.5 py-0.5 text-[13px] font-bold text-white">ফ্ল্যাট {e.flatSnapshot}</span>
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[13px] font-bold text-amber-900 ring-1 ring-amber-200">রুম {e.roomSnapshot}</span>
                      </p>
                      {serviceBadges(e)}
                    </div>
                  </div>
                  <span className={`whitespace-nowrap rounded-full px-3 py-1 text-sm font-bold ring-1 ${due > 0 ? "bg-red-50 text-red-700 ring-red-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200"}`}>
                    {due < 0 ? `অগ্রিম ${money(due)}` : due === 0 ? "পরিশোধিত" : `বকেয়া ${money(due)}`}
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:mt-3 sm:gap-3">
                  <Field label="পূর্বের বকেয়া">{numCell(e, "previousDue")}</Field>
                  <Field label="রানিং মাস">{numCell(e, "runningRent")}</Field>
                  <Field label="ওয়াইফাই বিল">{numCell(e, "wifiBill")}</Field>
                  <Field label="মিল সংখ্যা">{numCell(e, "mealCount")}</Field>
                </div>
                <p className="mt-3 flex flex-wrap gap-2 text-[15px]">
                  <span className="rounded-xl bg-orange-50 px-3 py-1.5 font-semibold text-orange-900 ring-1 ring-orange-100">ডাইনিং চার্জ <b>{money(diningOf(e))}</b> <span className="font-medium text-orange-700">({diningBreakdown(e, month.mealRate)}{portalMealsOf(e) > 0 ? ` · auto/পোর্টাল ${bnNum(portalMealsOf(e))} মিল` : ""})</span></span>
                  <span className="rounded-xl bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-900 ring-1 ring-emerald-100">আদায় <b>{money(paidOf(e))}</b></span>
                </p>
                {pays.map((pay: Payment) => (
                  <button key={pay.id} onClick={() => onReceipt(pay)}
                    className="block min-h-[36px] text-sm font-medium text-teal-800 underline">
                    রশিদ {pay.receiptNo} · {money(pay.amount)}
                  </button>
                ))}
                <div className="mt-2 flex flex-wrap gap-2">
                  {!month.locked && (
                    <button onClick={() => onPayment(e)}
                      className="min-h-[44px] flex-1 rounded-lg bg-gradient-to-r from-teal-700 to-emerald-600 px-4 py-2 text-[15px] font-bold text-white shadow-lg shadow-emerald-700/25 transition hover:brightness-110 active:scale-[0.98]">
                      + আদায় নিন
                    </button>
                  )}
                  <button onClick={() => !month.locked && onSignature(e)}
                    className="min-h-[44px] flex-1 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-left">
                    {e.signature
                      ? <span className="signature-font text-lg text-slate-900">{e.signature}</span>
                      : <span className="text-sm text-slate-400">স্বাক্ষর টাইপ করুন</span>}
                  </button>
                </div>
              </div>
            );
          })}
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#0a2e4a] to-[#0e7c6b] p-5 font-bold text-white shadow-lg">
            <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-40" />
            <span className="relative flex flex-wrap items-center justify-between gap-2">
              <span>মোট আদায় <span className="text-emerald-300">{money(totals.paid)}</span></span>
              <span>{totals.due < 0 ? <>মোট অগ্রিম <span className="text-emerald-300">{money(totals.due)}</span></> : <>মোট বকেয়া <span className="text-rose-300">{money(totals.due)}</span></>}</span>
            </span>
          </div>
        </div>

        <div className={`hidden md:block ${tableWrapCls}`}>
          <table className="w-full min-w-[1180px] border-collapse text-[15px]">
            <thead>
              <tr className={theadCls}>
                {["ক্রম", "নাম", "ফ্ল্যাট / রুম", "পূর্বের বকেয়া", "রানিং মাস", "ওয়াইফাই বিল", "মিল সংখ্যা", "ডাইনিং চার্জ", "আদায় পরিমাণ", "বর্তমান বকেয়া", "মন্তব্য", "স্বাক্ষর"].map((h) => (
                  <th key={h} className="whitespace-nowrap px-3 py-3.5 font-bold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayRows.map((e: BillingEntry, i: number) => {
                const b = boarderById(e.boarderId);
                const due = dueOf(e);
                const pays = paymentsOf(e);
                return (
                  <tr key={e.id} className={`border-t border-slate-100 align-top transition hover:bg-teal-50/60 ${i % 2 === 1 ? "bg-slate-50/60" : ""}`}>
                    <td className="px-3 py-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#0a2e4a] to-[#0e7c6b] text-sm font-bold text-white shadow">{bnNum(i + 1)}</span>
                    </td>
                    <td className="px-3 py-3">
                      <span className="flex items-center gap-2.5">
                        <Avatar name={b?.name || "?"} photo={b?.photo} size="sm" />
                        <span>
                          <b className="text-slate-900">{b?.name || "—"}</b>
                          <span className="ml-1.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-600">{b?.code}</span>
                          {serviceBadges(e)}
                        </span>
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <span className="rounded-md bg-teal-700 px-2 py-0.5 text-sm font-bold text-white">ফ্ল্যাট {e.flatSnapshot}</span>
                      <span className="mt-1 block text-sm font-semibold text-slate-500">রুম {e.roomSnapshot}</span>
                    </td>
                    <td className="px-3 py-2.5">{numCell(e, "previousDue")}</td>
                    <td className="px-3 py-2.5">{numCell(e, "runningRent")}</td>
                    <td className="px-3 py-2.5">{numCell(e, "wifiBill")}</td>
                    <td className="px-3 py-2.5">{numCell(e, "mealCount")}</td>
                    <td className="px-3 py-2.5 font-medium">{money(diningOf(e))}<span className="block text-xs font-medium text-slate-500">{diningBreakdown(e, month.mealRate)}{portalMealsOf(e) > 0 && <span className="block text-teal-700">auto/পোর্টাল {bnNum(portalMealsOf(e))} মিল</span>}</span></td>
                    <td className="px-3 py-2.5">
                      <b className="text-slate-900">{money(paidOf(e))}</b>
                      {pays.map((p: Payment) => (
                        <button key={p.id} onClick={() => onReceipt(p)}
                          className="block text-xs font-medium text-teal-800 underline">
                          {p.receiptNo} · {money(p.amount)}
                        </button>
                      ))}
                      {!month.locked && (
                        <button onClick={() => onPayment(e)}
                          className="mt-1.5 block rounded-lg bg-gradient-to-r from-teal-700 to-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white shadow transition hover:brightness-110 active:scale-[0.97]">
                          + আদায়
                        </button>
                      )}
                    </td>
                    <td className={`px-3 py-2.5 font-bold ${due > 0 ? "text-red-700" : "text-emerald-700"}`}>
                      {due < 0 ? `অগ্রিম ${money(due)}` : money(due)}
                    </td>
                    <td className="px-3 py-2.5">
                      <input className="w-28 rounded-md border border-slate-200 px-2 py-1 outline-none focus:border-teal-700 disabled:bg-slate-50"
                        defaultValue={e.remarks} disabled={month.locked} key={`${e.id}-remarks-${e.remarks}`}
                        onBlur={(ev) => {
                          if (ev.target.value !== e.remarks)
                            onUpdateEntry(e, { remarks: ev.target.value }, `${b?.name || ""} — মন্তব্য হালনাগাদ`);
                        }} />
                    </td>
                    <td className="px-3 py-2.5">
                      <button onClick={() => !month.locked && onSignature(e)}
                        className="min-h-[44px] w-32 rounded-md border border-dashed border-slate-300 px-2 py-1 text-left hover:border-teal-700">
                        {e.signature ? (
                          <>
                            <span className="signature-font block text-lg leading-tight text-slate-900">{e.signature}</span>
                            <span className="block text-xs text-slate-500">{e.signerRole} · {fmtDate(e.signedAt.slice(0, 10))}</span>
                          </>
                        ) : (
                          <span className="text-sm text-slate-400">স্বাক্ষর টাইপ করুন</span>
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-teal-100 bg-gradient-to-r from-teal-50 to-emerald-50 font-bold text-slate-900">
                <td className="px-3 py-3" colSpan={3}>মোট</td>
                <td className="px-3 py-3">{money(totals.previous)}</td>
                <td className="px-3 py-3">{money(totals.running)}</td>
                <td className="px-3 py-3">{money(totals.wifi)}</td>
                <td className="px-3 py-3">{bnNum(totals.meals)}</td>
                <td className="px-3 py-3">{money(totals.dining)}</td>
                <td className="px-3 py-3">{money(totals.paid)}</td>
                <td className="px-3 py-3">{totals.due < 0 ? `অগ্রিম ${money(totals.due)}` : money(totals.due)}</td>
                <td colSpan={2}></td>
              </tr>
            </tfoot>
          </table>
        </div>
        </>
      )}
      <p className="flex items-start gap-2 rounded-2xl bg-teal-50/80 px-4 py-3 text-sm font-medium text-teal-950 ring-1 ring-teal-100">
        <TrendingUp size={17} className="mt-0.5 shrink-0 text-teal-700" />
        <span>হিসাবের নিয়ম: বর্তমান বকেয়া = পূর্বের বকেয়া + রানিং মাস + ওয়াইফাই বিল + ডাইনিং চার্জ − আদায় পরিমাণ।
        ডাইনিং চার্জ = মিল সংখ্যা × মিল রেট।</span>
      </p>
    </div>
  );
}

/** Registration approve-এর পরের ধাপ (মালিকের নির্দেশ 2026-12-26):
 *  বর্ডারের WhatsApp-এ User ID আর login password (common PIN)
 *  পাঠানো। PIN Admin নিজে বসান (cloud-এ PIN database-এর বাইরে
 *  জানা থাকে না) — PIN শুধু এই modal-এর ঘরে আর পাঠানো
 *  message-এই থাকে, state/log/backup কোথাও সংরক্ষণ হয় না। */
function WelcomeWhatsAppModal({ boarder, username, knownPin, showToast, onClose, onSent }: any) {
  const [pin, setPin] = useState(knownPin || "");
  const portalLink = typeof window !== "undefined"
    ? window.location.origin + window.location.pathname : "";
  const message =
    `আসসালামু আলাইকুম ${boarder.name}, স্মার্ট ব্যাচেলর হোমে স্বাগতম!\n\n` +
    `আপনার registration অনুমোদন হয়েছে (ফ্ল্যাট ${boarder.flatNumber} · রুম ${boarder.roomName})।\n` +
    `বর্ডার পোর্টালে login-এর তথ্য:\n` +
    `User ID: ${username}\n` +
    `Login password (PIN): ${enDigits(pin.trim())}\n` +
    `পোর্টালের link: ${portalLink}\n\n` +
    `Link খুলে "বর্ডার পোর্টাল"-এ User ID ও PIN দিয়ে নিজের হিসাব, মিল আর নোটিশ দেখতে পারবেন। PIN কারো সঙ্গে ভাগ করবেন না। ধন্যবাদ।`;
  const hasNumber = digitsOf(boarder.mobile || "").length >= 11;
  const pinReady = /^[0-9]{4,8}$/.test(enDigits(pin.trim()));
  return (
    <Modal title="WhatsApp-এ User ID পাঠান" onClose={onClose}>
      <div className="space-y-3">
        <div className="flex items-center gap-3 rounded-2xl bg-emerald-50 px-4 py-3 ring-1 ring-emerald-100">
          <Avatar name={boarder.name} photo={boarder.photo} />
          <div className="min-w-0">
            <p className="truncate font-bold text-slate-900">{boarder.name}</p>
            <p className="text-sm text-slate-600">
              ফ্ল্যাট {boarder.flatNumber} · রুম {boarder.roomName}
              {boarder.mobile ? ` · WhatsApp ${boarder.mobile}` : ""}
            </p>
          </div>
        </div>
        <Field label="User ID">
          <div className="flex gap-2">
            <input className={`${inputClsCompact} font-mono font-bold`} value={username} readOnly />
            <button type="button" className={btnGhost}
              onClick={async () => {
                try { await navigator.clipboard.writeText(username); showToast("User ID copy হয়েছে।"); }
                catch { showToast("Copy করা যায়নি — User ID-টা হাতে লিখে নিন।"); }
              }}>
              <Copy size={16} /> Copy
            </button>
          </div>
        </Field>
        <Field label="Login password (common PIN) — বসিয়ে পাঠান">
          <input className={inputClsCompact} type="password" value={pin} inputMode="numeric"
            autoComplete="off" placeholder="বর্ডার পোর্টালের PIN বসান"
            onChange={(e) => setPin(e.target.value)} />
          <span className="mt-1 block text-sm text-slate-500">
            PIN শুধু এই message-এই যাবে — website-এ কোথাও সংরক্ষণ বা log হবে না।
          </span>
        </Field>
        <Field label="WhatsApp message">
          <textarea className={inputClsCompact} rows={7} value={message} readOnly />
        </Field>
        <div className="flex flex-wrap gap-2.5">
          {hasNumber ? (
            <a href={pinReady ? `${waLink(boarder.mobile)}?text=${encodeURIComponent(message)}` : undefined}
              target="_blank" rel="noreferrer"
              aria-disabled={!pinReady}
              onClick={(e) => {
                if (!pinReady) {
                  e.preventDefault();
                  showToast("আগে login PIN বসান — PIN ছাড়া বর্ডার পোর্টালে ঢুকতে পারবেন না।");
                  return;
                }
                onSent();
                showToast(`${boarder.name}-এর WhatsApp chat খুলেছে — message-টা পাঠিয়ে দিন।`);
                onClose();
              }}
              className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-green-600 px-4 py-2 text-[15px] font-bold text-white shadow-lg shadow-emerald-600/30 transition hover:brightness-110 active:scale-[0.98] ${pinReady ? "" : "opacity-60"}`}>
              <WhatsAppIcon size={19} /> WhatsApp-এ User ID পাঠান
            </a>
          ) : (
            <p className="flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 font-medium text-amber-950 ring-1 ring-amber-200">
              <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-600" />
              এই বর্ডারের WhatsApp নম্বর নেই — নিচের Copy বাটনে message copy করে অন্য উপায়ে পাঠিয়ে দিন।
            </p>
          )}
          <button type="button" className={btnGhost}
            onClick={async () => {
              if (!pinReady) { showToast("আগে login PIN বসান।"); return; }
              try {
                await navigator.clipboard.writeText(message);
                onSent();
                showToast("Message copy হয়েছে — WhatsApp-এ paste করে পাঠিয়ে দিন।");
              } catch { showToast("Copy করা যায়নি — message-টা হাতে লিখে পাঠান।"); }
            }}>
            <Copy size={16} /> Message copy
          </button>
          <button type="button" className={btnGhost} onClick={onClose}>পরে পাঠাব</button>
        </div>
      </div>
    </Modal>
  );
}

function BoarderForm({ initial, state, onClose, onSave, title, submitLabel, inline, note, strictRegistration }: {
  initial: Boarder | null; state: AppState;
  onClose: () => void;
  // Registration-এ onSave async হতে পারে; false ফেরত এলে form খোলা থাকে।
  onSave: (b: Boarder) => void | boolean | Promise<boolean>;
  title?: string; submitLabel?: string; inline?: boolean; note?: string;
  // Registration ("স্মার্ট হোমে যোগ দিন")-এ skip চলবে না (মালিকের
  // নির্দেশ 2026-12-26): ছবি ছাড়া সব ঘরে আসল তথ্য লাগবে, -/+ বা
  // চিহ্নমাত্র দিলে হবে না। Admin-এর "বর্ডার যোগ করুন" form-এ আগের
  // skip নিয়মই থাকবে — এই prop শুধু registration-এ দেওয়া হয়।
  strictRegistration?: boolean;
}) {
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState(initial?.name || "");
  const [mobile, setMobile] = useState(initial?.mobile || "");
  const [facebook, setFacebook] = useState(initial?.facebook || "");
  const [nid, setNid] = useState(initial?.nid || "");
  // বর্ডারের ছবি (2026-12-26): ঐচ্ছিক, mandatory নয়। বেছে নিলেই
  // ছোট করে (২০০px JPEG) রাখা হয়; বদলানো ও মোছা যায়।
  const [photo, setPhoto] = useState(initial?.photo || "");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [emergency, setEmergency] = useState(initial?.emergency || "");
  const [joinDate, setJoinDate] = useState(initial?.joinDate || todayISO());
  const [flatNumber, setFlatNumber] = useState(initial?.flatNumber || "");
  const [roomName, setRoomName] = useState(initial?.roomName || "");
  const [rent, setRent] = useState(initial ? String(initial.rent ?? 0) : "");
  const [wifi, setWifi] = useState(initial?.wifi ?? true);
  const [dining, setDining] = useState(initial?.dining ?? true);
  const [deposit, setDeposit] = useState(initial ? String(initial.deposit ?? 0) : "");
  const [remarks, setRemarks] = useState(initial?.remarks || "");
  // সব তথ্য mandatory (মালিকের নির্দেশ 2026-12-25): খালি ঘর লাল
  // দেখাবে, save হবে না। তবে skip করতে যেকোনো একটা letter, space,
  // dash (-) বা plus (+) দিলেই চলবে — ঘরে কিছু থাকলেই pass,
  // একদম খালি থাকলেই লাল। যাচাই শুধু save-এর সময়, edit খুললেই
  // পুরনো খালি ঘরের জন্য আটকে যাবে না।
  const [errors, setErrors] = useState<Record<string, string>>({});
  const clearErr = (key: string) =>
    setErrors((prev) => (prev[key] ? { ...prev, [key]: "" } : prev));
  const cls = (key: string) => (errors[key] ? inputErrClsCompact : inputClsCompact);
  const floor = floorOf(enDigits(flatNumber));
  const knownFlats = [...new Set(state.boarders.map((b) => b.flatNumber).filter(Boolean))]
    .sort((a, b) => floorOf(b) - floorOf(a) || a.localeCompare(b, undefined, { numeric: true }));
  const roomMates = state.boarders.filter((b) =>
    b.status === "active" && b.id !== initial?.id &&
    enDigits(b.flatNumber) === enDigits(flatNumber.trim()) &&
    b.roomName === normalizeRoomName(roomName));

  const form = (
      <form className="space-y-3" noValidate onSubmit={async (e) => {
        e.preventDefault();
        const values: Record<string, string> = {
          name, mobile, facebook, nid, flatNumber, roomName,
          rent, joinDate, emergency, deposit, remarks,
        };
        // খালি ঘর আর (registration-এ) আসল-তথ্য যাচাই একসঙ্গেই
        // চলবে — এক submit-এই খালি ঘর ও "-" দেওয়া ঘর সব লাল
        // flag হবে, দুইবার submit করে আলাদা আলাদা জানতে হবে না।
        const errs: Record<string, string> = {};
        for (const [k, v] of Object.entries(values)) {
          if (v === "") errs[k] = "এই ঘরটি পূরণ করুন";
        }
        if (strictRegistration) {
          // Registration-এ skip নেই: প্রতিটা ঘরে আসল তথ্য যাচাই।
          // বাংলা সংখ্যাও চলবে, যাচাইয়ের আগে ইংরেজি সংখ্যায় বদলে নেওয়া হয়।
          // খালি ঘরের "পূরণ করুন" বার্তাটাই থাকবে, বাকিগুলোতে
          // কোন তথ্যটা লাগবে তা বলা হবে।
          const lettersOf = (v: string) => (v.match(/\p{L}/gu) || []).length;
          const bdMobile = /^(880|00880)?01[3-9]\d{8}$/;
          const fb = fbLink(facebook);
          const fbPath = fb.replace(/^https?:\/\/(www\.|m\.)?(facebook|fb)\.com\//i, "");
          const flag = (k: string, msg: string) => { if (!errs[k]) errs[k] = msg; };
          if (name.trim().length < 3 || lettersOf(name) < 2)
            flag("name", "আসল পুরো নাম লিখুন");
          if (!bdMobile.test(digitsOf(mobile)))
            flag("mobile", "আসল WhatsApp নম্বর দিন (01 দিয়ে শুরু 11 সংখ্যা)");
          if (!fb || (fbPath.replace(/[^A-Za-z0-9]/g, "").length < 3 &&
              !/^profile\.php\?id=\d+/i.test(fbPath)))
            flag("facebook", "আসল Facebook link বা username দিন");
          if (![10, 13, 17].includes(digitsOf(nid).length))
            flag("nid", "আসল NID নম্বর দিন (10, 13 বা 17 সংখ্যা)");
          if (!/^[0-9]+([/-][A-Za-z0-9]+)?$/.test(enDigits(flatNumber.trim())) ||
              floorOf(enDigits(flatNumber)) <= 0)
            flag("flatNumber", "আসল ফ্ল্যাট নম্বর দিন (যেমন 603)");
          if (!/^[A-Z0-9]{1,3}$/.test(normalizeRoomName(roomName)))
            flag("roomName", "রুম বেছে নিন (A/B/C/D)");
          if (!(Number(rent) > 0))
            flag("rent", "আসল মাসিক ভাড়া বসান");
          if (!/^\d{4}-\d{2}-\d{2}$/.test(joinDate) ||
              Number.isNaN(Date.parse(joinDate)))
            flag("joinDate", "যোগদানের আসল তারিখ বেছে নিন");
          if (lettersOf(emergency) < 2 ||
              !/(880|00880)?01[3-9]\d{8}/.test(digitsOf(emergency)))
            flag("emergency", "অভিভাবকের নাম ও মোবাইল নম্বর দিন");
          if (deposit.trim() === "" || !(Number(deposit) >= 0))
            flag("deposit", "জামানতের পরিমাণ বসান (না থাকলে ০)");
          if (remarks.trim().length < 3 || lettersOf(remarks) < 2)
            flag("remarks", "মন্তব্য লিখুন (কিছু না থাকলে তা-ই লিখুন)");
        }
        if (Object.keys(errs).length > 0) {
          setErrors(errs);
          setTimeout(() => document.getElementById("boarder-form-errors")
            ?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
          return;
        }
        setErrors({});
        const mobileDigits = digitsOf(mobile);
        if (!strictRegistration && mobileDigits && !/^(880)?01\d{9}$/.test(mobileDigits) &&
            !confirm("WhatsApp নম্বরটি ঠিক মনে হচ্ছে না (11 সংখ্যার 01 দিয়ে শুরু হওয়ার কথা)। তবু সংরক্ষণ করবেন?")) return;
        const dup = mobileDigits.length >= 11 && state.boarders.some((x: Boarder) =>
          x.id !== initial?.id && x.status === "active" &&
          digitsOf(x.mobile).endsWith(mobileDigits.slice(-11)));
        if (dup && !confirm("এই WhatsApp নম্বরে আরেকজন বর্তমান বর্ডার আছেন। তবু যোগ করবেন?")) return;
        setSaving(true);
        try {
          await onSave({
          id: initial?.id || uid(), code: initial?.code || "",
          name: name.trim() || name,
          mobile: strictRegistration ? mobile.trim() : mobile,
          facebook: strictRegistration ? facebook.trim() : facebook,
          nid: strictRegistration ? nid.trim() : nid,
          photo,
          emergency: strictRegistration ? emergency.trim() : emergency,
          joinDate,
          leaveDate: initial?.leaveDate || "",
          // ফ্ল্যাট নম্বর বাংলা সংখ্যায় লিখলেও ইংরেজি সংখ্যায় সংরক্ষণ
          flatNumber: enDigits(flatNumber.trim()) || flatNumber,
          roomName: normalizeRoomName(roomName) || roomName,
          rent: Math.max(0, Number(rent) || 0), wifi, dining,
          deposit: Math.max(0, Number(deposit) || 0),
          status: initial?.status || "active",
          remarks: strictRegistration ? remarks.trim() : remarks,
          });
        } finally {
          setSaving(false);
        }
      }}>
        {note && (
          <p className="flex items-start gap-2 rounded-2xl bg-teal-50 px-4 py-3 text-sm font-semibold text-teal-950 ring-1 ring-teal-100">
            <ShieldCheck size={17} className="mt-0.5 shrink-0 text-teal-700" />
            <span>{note}</span>
          </p>
        )}
        <p className="flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950 ring-1 ring-amber-200">
          <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-600" />
          {strictRegistration ? (
            <span>সব ঘরে <b>আসল তথ্য</b> দিতে হবে (<span className="text-red-600">*</span>) — কোনো ঘর skip করা যাবে না, - বা + দিলে চলবে না। শুধু <b>ছবি ঐচ্ছিক</b>, ছবি না দিলেও চলবে।</span>
          ) : (
            <span>সব ঘর পূরণ করা বাধ্যতামূলক (<span className="text-red-600">*</span>) — খালি ঘর লাল দেখাবে, save হবে না। লেখার ঘরে তথ্য না থাকলে যেকোনো একটা চিহ্ন (যেমন - বা +) দিয়ে skip করা যাবে; ভাড়া/জামানতের ঘরে না থাকলে ০ আর তারিখের ঘরে আসল তারিখ বসাতে হবে।</span>
          )}
        </p>
        {Object.values(errors).some(Boolean) && (
          <p id="boarder-form-errors" className="flex items-start gap-2 rounded-2xl bg-red-50 px-4 py-3 font-bold text-red-800 ring-1 ring-red-200">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <span>{strictRegistration
              ? "লাল ঘরগুলোতে আসল তথ্য দিন — skip করা যাবে না, শুধু ছবি ঐচ্ছিক।"
              : "লাল ঘরগুলো পূরণ করুন — তথ্য না থাকলে যেকোনো একটা চিহ্ন (- বা +) দিলেই চলবে।"}</span>
          </p>
        )}
        <div className="rounded-2xl bg-gradient-to-br from-teal-50 to-emerald-50/60 p-3 ring-1 ring-teal-100 sm:p-4">
          <h4 className="mb-2 flex items-center gap-2 font-bold text-teal-950">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow"><UserRound size={16} /></span>
            ব্যক্তিগত তথ্য
          </h4>
          <div className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl bg-white/80 p-3 ring-1 ring-teal-100">
            <Avatar name={name || "?"} photo={photo} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="font-bold text-slate-800">বর্ডারের ছবি <span className="text-sm font-semibold text-slate-500">(ঐচ্ছিক)</span></p>
              <p className="text-sm text-slate-500">ছবি না থাকলে নামের প্রথম অক্ষর দেখাবে।</p>
              {photoError && <p className="mt-1 text-sm font-bold text-red-700">{photoError}</p>}
            </div>
            <div className="flex gap-2">
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-600 px-4 py-2 font-bold text-white shadow-md transition hover:brightness-110 active:scale-[0.98]">
                <Camera size={17} /> {photoBusy ? "ছবি তৈরি হচ্ছে…" : photo ? "ছবি বদলান" : "ছবি বেছে নিন"}
                <input type="file" accept="image/*" className="sr-only" disabled={photoBusy}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (!f) return;
                    setPhotoBusy(true);
                    setPhotoError("");
                    try {
                      setPhoto(await fileToBoarderPhoto(f));
                    } catch {
                      setPhotoError("এই ছবিটা নেওয়া গেল না — অন্য ছবি বেছে নিন।");
                    } finally {
                      setPhotoBusy(false);
                    }
                  }} />
              </label>
              {photo && (
                <button type="button"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 font-bold text-red-700 shadow-sm transition hover:bg-red-50 active:scale-[0.98]"
                  onClick={() => { setPhoto(""); setPhotoError(""); }}>
                  <Trash2 size={16} /> ছবি মুছুন
                </button>
              )}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
          <Field label="নাম" required error={errors.name}>
            <input className={cls("name")} value={name}
              onChange={(e) => { setName(e.target.value); clearErr("name"); }} />
          </Field>
          <Field label="WhatsApp নম্বর" required error={errors.mobile}>
            <input className={cls("mobile")} value={mobile} inputMode="tel" placeholder="01XXXXXXXXX"
              onChange={(e) => { setMobile(e.target.value); clearErr("mobile"); }} />
          </Field>
          <Field label="Facebook link" required error={errors.facebook}>
            <input className={cls("facebook")} value={facebook} inputMode="url"
              placeholder="facebook.com/username"
              onChange={(e) => { setFacebook(e.target.value); clearErr("facebook"); }} />
          </Field>
          <Field label="NID নম্বর" required error={errors.nid}>
            <input className={cls("nid")} value={nid} inputMode="numeric"
              placeholder="জাতীয় পরিচয়পত্রের নম্বর"
              onChange={(e) => { setNid(e.target.value); clearErr("nid"); }} />
          </Field>
          </div>
        </div>
        <div className="rounded-2xl bg-gradient-to-br from-sky-50 to-blue-50/60 p-3 ring-1 ring-sky-100 sm:p-4">
          <h4 className="mb-2 flex items-center gap-2 font-bold text-sky-950">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow"><Building2 size={16} /></span>
            থাকার তথ্য — ফ্ল্যাট ও রুম
          </h4>
          <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ফ্ল্যাট নম্বর" required error={errors.flatNumber}>
            <div className="flex items-center gap-3">
              <input className={cls("flatNumber")} value={flatNumber} placeholder="যেমন 603"
                list="known-flats"
                onChange={(e) => { setFlatNumber(e.target.value); clearErr("flatNumber"); }} />
              {floor > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-gradient-to-r from-[#0a2e4a] to-[#0e7c6b] px-3.5 py-2.5 font-bold text-white shadow-md">
                  <Layers size={15} className="text-amber-300" /> {floorLabel(floor)}
                </span>
              )}
            </div>
            <datalist id="known-flats">
              {knownFlats.map((f) => <option key={f} value={f} />)}
            </datalist>
            <span className="mt-1 block text-sm text-slate-500">
              প্রথম সংখ্যা থেকেই তলা বোঝা যাবে — 603 মানে ৬ষ্ঠ তলা।
            </span>
          </Field>
          <Field label="রুম (ফ্ল্যাটের ভিতরে)" required error={errors.roomName}>
            <div className="flex gap-2">
              {["A", "B", "C", "D"].map((r) => (
                <button key={r} type="button"
                  onClick={() => { setRoomName(r); clearErr("roomName"); }}
                  className={`min-h-[44px] flex-1 rounded-xl border-2 text-[16px] font-bold transition active:scale-[0.97] ${
                    normalizeRoomName(roomName) === r
                      ? "border-transparent bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-lg shadow-orange-500/35"
                      : "border-slate-200 bg-white text-slate-700 hover:border-amber-400 hover:text-amber-700"}`}>
                  {r}
                </button>
              ))}
              <input className={`${cls("roomName")} flex-1`} value={roomName} placeholder="অন্য নাম"
                onChange={(e) => { setRoomName(e.target.value); clearErr("roomName"); }} />
            </div>
            {roomMates.length > 0 && (
              <span className="mt-1 block text-sm text-slate-500">
                এই রুমে এখন আছেন: {roomMates.map((b) => b.name).join(", ")}
              </span>
            )}
          </Field>
          </div>
        </div>
        <div className="rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/60 p-3 ring-1 ring-amber-100 sm:p-4">
          <h4 className="mb-2 flex items-center gap-2 font-bold text-amber-950">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow"><Wallet size={16} /></span>
            ভাড়া ও সুবিধা
          </h4>
          <div className="grid gap-3 sm:grid-cols-2">
          <Field label="এই বর্ডারের মাসিক ভাড়া (টাকা)" required error={errors.rent}>
            <input className={cls("rent")} type="number" min="0" value={rent} placeholder="যেমন ২২০০"
              onChange={(e) => { setRent(e.target.value); clearErr("rent"); }} />
          </Field>
          <Field label="যোগদানের তারিখ" required error={errors.joinDate}>
            <input className={cls("joinDate")} type="date" value={joinDate}
              onChange={(e) => { setJoinDate(e.target.value); clearErr("joinDate"); }} />
          </Field>
          <Field label="জরুরি যোগাযোগ (অভিভাবক)" required error={errors.emergency}>
            <input className={cls("emergency")} value={emergency}
              onChange={(e) => { setEmergency(e.target.value); clearErr("emergency"); }} />
          </Field>
          <Field label="জামানত / অগ্রিম (টাকা)" required error={errors.deposit}>
            <input className={cls("deposit")} type="number" min="0" value={deposit} placeholder="না থাকলে ০"
              onChange={(e) => { setDeposit(e.target.value); clearErr("deposit"); }} />
          </Field>
          <div className="grid grid-cols-2 gap-3 self-end">
            <label className={`flex min-h-[46px] cursor-pointer items-center gap-2.5 rounded-2xl border-2 px-3.5 py-2.5 font-bold transition ${
              wifi ? "border-sky-500 bg-sky-500 text-white shadow-lg shadow-sky-500/30" : "border-slate-200 bg-white text-slate-600"}`}>
              <input type="checkbox" className="sr-only" checked={wifi} onChange={(e) => setWifi(e.target.checked)} />
              <Wifi size={19} /> ওয়াইফাই {wifi && <Check size={16} className="ml-auto" />}
            </label>
            <label className={`flex min-h-[46px] cursor-pointer items-center gap-2.5 rounded-2xl border-2 px-3.5 py-2.5 font-bold transition ${
              dining ? "border-orange-500 bg-orange-500 text-white shadow-lg shadow-orange-500/30" : "border-slate-200 bg-white text-slate-600"}`}>
              <input type="checkbox" className="sr-only" checked={dining} onChange={(e) => setDining(e.target.checked)} />
              <UtensilsCrossed size={19} /> ডাইনিং {dining && <Check size={16} className="ml-auto" />}
            </label>
          </div>
          </div>
        </div>
        <Field label="মন্তব্য" required error={errors.remarks}>
          <textarea className={cls("remarks")} rows={1} value={remarks}
            onChange={(e) => { setRemarks(e.target.value); clearErr("remarks"); }} />
        </Field>
        <div className="flex gap-2.5">
          <button type="submit" disabled={photoBusy || saving} className={`${btnAccent} min-h-[44px] flex-1 text-[15px] disabled:opacity-60`}>
            <CheckCircle2 size={19} /> {photoBusy ? "ছবি তৈরি হচ্ছে…" : saving ? "পাঠানো হচ্ছে…" : (submitLabel || "সংরক্ষণ করুন")}
          </button>
          <button type="button" className={btnGhost} onClick={onClose}>বাতিল</button>
        </div>
      </form>
  );
  if (inline) return <div className={cardCls}>{form}</div>;
  return (
    <Modal title={title || (initial ? "বর্ডারের তথ্য বদলান" : "বর্ডার যোগ করুন")} onClose={onClose} wide>
      {form}
    </Modal>
  );
}

function PaymentForm({ entry, boarder, due, onClose, onSave }: {
  entry: BillingEntry; boarder?: Boarder; due: number;
  onClose: () => void;
  onSave: (amount: number, method: Payment["method"], trxId: string, date: string) => void;
}) {
  const [amount, setAmount] = useState(due > 0 ? String(due) : "");
  const [method, setMethod] = useState<Payment["method"]>("cash");
  const [trxId, setTrxId] = useState("");
  const [date, setDate] = useState(todayISO());
  return (
    <Modal title={`আদায় — ${boarder?.name || ""}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        const v = Number(amount) || 0;
        if (v <= 0) return;
        if (due > 0 && v > due &&
            !confirm(`বকেয়া ${money(due)}, কিন্তু আদায় বসিয়েছেন ${money(v)}। বাড়তি ${money(v - due)} অগ্রিম হিসেবে থাকবে। নিশ্চিত তো?`)) return;
        if (due <= 0 &&
            !confirm(`এই বর্ডারের বকেয়া নেই${due < 0 ? `, অগ্রিম আছে ${money(due)}` : ""}। তবু ${money(v)} আদায় নেবেন?`)) return;
        if (method !== "cash" && !trxId.trim() &&
            !confirm("TrxID বসানো হয়নি। পরে মেলাতে অসুবিধা হতে পারে। তবু সংরক্ষণ করবেন?")) return;
        if (date > todayISO() &&
            !confirm("তারিখটি ভবিষ্যতের। ঠিক আছে তো?")) return;
        onSave(v, method, trxId.trim(), date);
      }}>
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#07263d] via-[#0a4a56] to-[#0e7c6b] px-5 py-3 text-white shadow-lg">
          <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-40" />
          <p className="relative flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 font-bold text-teal-50">
              <Avatar name={boarder?.name || "?"} photo={boarder?.photo} size="sm" /> বর্তমান বকেয়া
            </span>
            <span className={`text-2xl font-bold ${due > 0 ? "text-rose-300" : "text-emerald-300"}`}>
              {due < 0 ? `অগ্রিম ${money(due)}` : money(due)}
            </span>
          </p>
        </div>
        <Field label="আদায়ের পরিমাণ (টাকা)">
          <input className={inputClsCompact} type="number" inputMode="numeric" min="1" required value={amount}
            onChange={(e) => setAmount(e.target.value)} />
        </Field>
        {due > 0 && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="min-h-[44px] rounded-xl bg-gradient-to-r from-teal-700 to-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-md shadow-emerald-700/25 transition hover:brightness-110 active:scale-[0.97]"
              onClick={() => setAmount(String(due))}>পুরো বকেয়া {money(due)}</button>
            <button type="button" className="min-h-[44px] rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-bold text-amber-900 transition hover:bg-amber-100 active:scale-[0.97]"
              onClick={() => setAmount(String(Math.round(due / 2)))}>অর্ধেক {money(Math.round(due / 2))}</button>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <Field label="মাধ্যম">
            <select className={inputClsCompact} value={method} onChange={(e) => setMethod(e.target.value as Payment["method"])}>
              <option value="cash">ক্যাশ</option>
              <option value="bkash">বিকাশ</option>
              <option value="nagad">নগদ (Nagad)</option>
            </select>
          </Field>
          <Field label="তারিখ">
            <input className={inputClsCompact} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        {method !== "cash" && (
          <Field label="TrxID">
            <input className={inputClsCompact} value={trxId} onChange={(e) => setTrxId(e.target.value)} />
          </Field>
        )}
        <div className="flex gap-2.5">
          <button type="submit" className={`${btnPrimary} min-h-[44px] flex-1 text-[15px]`}>
            <HandCoins size={19} /> আদায় সংরক্ষণ করুন
          </button>
          <button type="button" className={btnGhost} onClick={onClose}>বাতিল</button>
        </div>
      </form>
    </Modal>
  );
}

function SignatureForm({ entry, actor, actorName, defaultSignature, boarder, onClose, onSave }: {
  entry: BillingEntry; actor: Actor; actorName: string; defaultSignature: string;
  boarder?: Boarder;
  onClose: () => void; onSave: (signature: string) => void;
}) {
  // নতুন স্বাক্ষরে login করা ব্যক্তির নাম default আসবে, বদলানো যাবে।
  const [text, setText] = useState(entry.signature || defaultSignature);
  return (
    <Modal title={`স্বাক্ষর — ${boarder?.name || ""}`} onClose={onClose}>
      <div className="space-y-3">
        <Field label="স্বাক্ষর টাইপ করুন">
          <input className={inputClsCompact} value={text} placeholder="নাম লিখুন"
            onChange={(e) => setText(e.target.value)} />
        </Field>
        <div className="rounded-3xl border-2 border-dashed border-teal-300 bg-gradient-to-br from-teal-50/80 to-amber-50/60 px-4 py-4 text-center">
          {text ? (
            <>
              <span className="signature-font text-3xl text-slate-900">{text}</span>
              <span className="mt-1 block text-sm text-slate-500">{actorName}{actorName !== actor ? ` (${actor})` : ""} · {fmtDate(todayISO())}</span>
            </>
          ) : (
            <span className="text-slate-400">টাইপ করলেই এখানে স্বাক্ষরের মতো দেখা যাবে</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={`${btnPrimary} flex-1`} onClick={() => onSave(text.trim())}>স্বাক্ষর সংরক্ষণ করুন</button>
          {entry.signature && (
            <button className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-rose-500 to-red-600 px-3.5 py-2 text-[15px] font-bold text-white shadow-lg shadow-red-500/25 transition hover:brightness-110 active:scale-[0.98]"
              onClick={() => onSave("")}><Trash2 size={16} /> মুছে ফেলুন</button>
          )}
          <button className={btnGhost} onClick={onClose}>বাতিল</button>
        </div>
      </div>
    </Modal>
  );
}

function ReceiptView({ payment, state, actor, boarder, month, onClose, onDelete, showToast }: any) {
  const [busy, setBusy] = useState(false);
  const entry = state.entries.find(
    (e: BillingEntry) => e.monthId === payment.monthId && e.boarderId === payment.boarderId);
  const receiptMethod = methodLabel(payment.method);
  const rows: [string, string][] = [
    ["রশিদ নং", payment.receiptNo],
    ["নাম", `${boarder?.name || ""} (${boarder?.code || ""})`],
    ["ফ্ল্যাট / রুম", `ফ্ল্যাট ${entry?.flatSnapshot || "—"} · রুম ${entry?.roomSnapshot || "—"}`],
    ["মাস", month ? monthLabel(month.year, month.month) : "—"],
    ["পরিমাণ", money(payment.amount)],
    ["মাধ্যম", receiptMethod + (payment.trxId ? ` · TrxID ${payment.trxId}` : "")],
    ["তারিখ", fmtDate(payment.date)],
    ["গ্রহণ করেছেন", payment.receivedBy],
  ];
  const fileName = `রশিদ-${payment.receiptNo}.png`;

  const makePng = () => receiptPngBlob({
    receiptNo: payment.receiptNo,
    rows,
    amountLabel: "পরিমাণ",
    signature: entry?.signature || "",
    signerRole: entry?.signerRole || "",
  });

  const downloadPng = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const blob = await makePng();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast("রশিদের ছবি (PNG) ডাউনলোড হয়েছে।");
    } catch {
      showToast("ছবি তৈরি করা যায়নি। আবার চেষ্টা করুন।");
    } finally { setBusy(false); }
  };

  const share = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const blob = await makePng();
      const file = new File([blob], fileName, { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.share && nav.canShare && nav.canShare({ files: [file] })) {
        await nav.share({ title: "টাকা প্রাপ্তির রশিদ", files: [file] });
        return;
      }
      // File share not available here: download the photo card instead.
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast("এখানে সরাসরি শেয়ার চলে না — রশিদের ছবি ডাউনলোড হয়েছে, সেটা পাঠিয়ে দিন।");
    } catch (err) {
      if ((err as Error).name !== "AbortError") showToast("শেয়ার করা যায়নি।");
    } finally { setBusy(false); }
  };

  return (
    <Modal title="টাকা প্রাপ্তির রশিদ" onClose={onClose}>
      <div className="print-area overflow-hidden rounded-3xl border border-teal-100 bg-white shadow-[0_16px_40px_-20px_rgba(8,47,73,0.4)]">
        <div className="flex items-center justify-center gap-3 bg-gradient-to-r from-[#0a2e4a] via-[#0b4a56] to-[#0e7c6b] px-5 py-3.5 text-center text-white">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 shadow ring-2 ring-white/30">
            <Building2 size={22} />
          </span>
          <span className="text-left">
            <span className="block text-xl font-bold leading-tight">স্মার্ট ব্যাচেলর হোম</span>
            <span className="block text-sm font-medium text-teal-100/90">টাকা প্রাপ্তির রশিদ · {payment.receiptNo}</span>
          </span>
        </div>
        <div className="px-5 py-3">
        <dl className="space-y-0.5 text-[15px]">
          {rows.map(([k, v]) => (
            <div key={k} className={`flex justify-between gap-4 border-b border-dashed border-slate-200 py-1.5 ${k === "পরিমাণ" ? "rounded-xl border-none bg-emerald-50 px-3 py-2" : ""}`}>
              <dt className="font-medium text-slate-500">{k}</dt>
              <dd className={k === "পরিমাণ" ? "text-xl font-bold leading-tight text-emerald-700" : "font-bold text-slate-900"}>{v}</dd>
            </div>
          ))}
        </dl>
        {entry?.signature && (
          <p className="mt-2 text-right">
            <span className="signature-font text-2xl leading-tight text-slate-900">{entry.signature}</span>
            <span className="block text-xs text-slate-500">{entry.signerRole}</span>
          </p>
        )}
        </div>
      </div>
      <div className="no-print mt-3 flex flex-wrap gap-2">
        <button className={`${btnPrimary} flex-1`} onClick={downloadPng} disabled={busy}>
          <Download size={16} /> ছবি ডাউনলোড (PNG)
        </button>
        <button className={`${btnPrimary} flex-1`} onClick={share} disabled={busy}>
          <Share2 size={16} /> শেয়ার করুন
        </button>
        <button className={`${btnGhost} px-3.5`} onClick={() => window.print()} aria-label="প্রিন্ট করুন" title="প্রিন্ট">
          <Printer size={16} />
        </button>
        {!month?.locked && (
          <button className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-rose-500 to-red-600 px-3.5 py-2 text-[15px] font-bold text-white shadow-lg shadow-red-500/25 transition hover:brightness-110 active:scale-[0.98]" onClick={onDelete}>
            <Trash2 size={16} /> মুছুন
          </button>
        )}
      </div>
      {month?.locked && (
        <p className="no-print mt-2.5 rounded-xl bg-amber-50 px-3.5 py-2 text-[13px] font-medium text-amber-900 ring-1 ring-amber-200">
          এই মাস লক করা আছে — আদায় মোছা যাবে না। মোছা দরকার হলে আগে মাসিক হিসাব থেকে মাস আনলক করুন।
        </p>
      )}
    </Modal>
  );
}

/** মাসিক মিল লিস্ট (মালিকের নির্দেশ 2026-12-26): সারিতে বর্ডার
 *  (ক্রমিক, নাম, user ID, ফ্ল্যাট/রুম), column-এ মাসের তারিখ
 *  ১ থেকে শেষ তারিখ — কার কোন দিন কয়টা মিল, শেষে মোট মিল আর
 *  ডাইনিং চার্জ (মোট × রেট)। মিল auto চালু (দুপুর+রাত), বন্ধ
 *  করা দিন mealEntries থেকে আসে; হিসাবের মিল সংখ্যার (হাতে বসানোসহ)
 *  সঙ্গে অমিল থাকলে সারিতেই সতর্ক করে দেখানো হয়, যাতে মাস
 *  শেষে মিলিয়ে নেওয়া যায়। উপরে শুধু মাস আর মিল রেট
 *  (মালিকের নির্দেশ 2026-12-30) — PDF ও মোটের card table-এর নিচে। */
function MealListView({ state, showToast, onSaveMealRate, onStartMonth }: any) {
  const [monthKey, setMonthKey] = useState(currentMonthKey());
  const [rateInput, setRateInput] = useState<string | null>(null);
  const [confirmRate, setConfirmRate] = useState(false);
  const year = Number(monthKey.slice(0, 4));
  const monthNum = Number(monthKey.slice(5, 7));
  const daysInMonth = new Date(year, monthNum, 0).getDate();
  const dayList = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const isCurrentMonth = monthKey === currentMonthKey();
  const todayDay = new Date().getDate();

  const billingMonth: BillingMonth | undefined = state.months.find(
    (m: BillingMonth) => m.year === year && m.month === monthNum);
  // ওই মাসের হিসাব শুরু না হলে সর্বশেষ মাসের রেট ধরে আনুমানিক
  // চার্জ দেখানো হয়, আর তা লেখাও থাকে — চুপচাপ ধরে নেওয়া নয়।
  const latestMonth = sortedBillingMonths(state.months)[0] as BillingMonth | undefined;
  const mealRate = billingMonth ? billingMonth.mealRate : (latestMonth?.mealRate || 0);
  const usernames = boarderUsernames(state.boarders);
  const entryByBoarder = new Map<string, BillingEntry>(
    (billingMonth
      ? state.entries.filter((e: BillingEntry) => e.monthId === billingMonth.id)
      : []
    ).map((e: BillingEntry) => [e.boarderId, e]));

  // বর্ডার অনুযায়ী দিন ধরে মিল entry। Auto মিল চালুর পর
  // (2026-12-30 থেকে) entry না থাকলেও দিনে দুপুর+রাত = ২ মিল
  // ধরা হয়; বন্ধ করা দিনে কোনটা বন্ধ তাও দেখানো হয়।
  const mealsByBoarder = new Map<string, (MealEntry | null)[]>();
  for (const x of (state.mealEntries || []) as MealEntry[]) {
    if (!x.date.startsWith(`${monthKey}-`)) continue;
    const day = Number(x.date.slice(8, 10));
    if (!(day >= 1 && day <= daysInMonth)) continue;
    const arr = mealsByBoarder.get(x.boarderId) ||
      Array.from({ length: daysInMonth }, () => null);
    arr[day - 1] = x;
    mealsByBoarder.set(x.boarderId, arr);
  }
  const today = todayISO();

  const rows = (state.boarders as Boarder[])
    .filter((b) => b.status === "active" ||
      entryByBoarder.has(b.id) || mealsByBoarder.has(b.id))
    .sort((a, b) =>
      (a.status === b.status ? 0 : a.status === "active" ? -1 : 1) ||
      compareBoarderSerial(a, b))
    .map((b, i) => {
      const entry = entryByBoarder.get(b.id);
      const diningOff = entry ? entry.diningEnabled === false : !b.dining;
      const rawDays = mealsByBoarder.get(b.id) ||
        Array.from({ length: daysInMonth }, () => null);
      // ঘরে দেখানো মিল: আজ পর্যন্ত entry থাকলে তার count, না
      // থাকলে auto চালুর দিন থেকে (ডাইনিং চালু, যোগদানের পর)
      // ২ মিল, নইলে —। আজকের পরের দিনের ঘরে auto ২ দেখাবে না
      // (ওই দিনের মিল এখনো হয়নি) — ফাঁকা/— থাকবে, শুধু আগাম
      // বন্ধ করা থাকলে বন্ধের চিহ্নটা দেখাবে।
      const days = rawDays.map((x, di) => {
        const date = `${monthKey}-${String(di + 1).padStart(2, "0")}`;
        if (date > today) {
          const off = x ? mealOffLabel(x) : "";
          return off ? { count: null, off, auto: false } : null;
        }
        if (x) return { count: x.count, off: mealOffLabel(x), auto: false };
        const join = /^\d{4}-\d{2}-\d{2}$/.test(b.joinDate || "")
          ? b.joinDate : "";
        const autoFrom = /^\d{4}-\d{2}-\d{2}$/.test(b.mealAutoFrom || "")
          ? b.mealAutoFrom! : "";
        if (!diningOff && b.status === "active" &&
            date >= AUTO_MEAL_START && (!join || date >= join) &&
            (!autoFrom || date >= autoFrom) &&
            !billingMonth?.locked) {
          return { count: 2, off: "", auto: true };
        }
        return null;
      });
      // মোট মিল আজ পর্যন্তের — সামনের দিনের auto/বন্ধ এখনো
      // হিসাবে যোগ হয়নি, মোটে ধরা হবে না।
      const portalTotal = days.reduce<number>((sum, c, di) => {
        const date = `${monthKey}-${String(di + 1).padStart(2, "0")}`;
        return sum + (c && date <= today ? (c.count ?? 0) : 0);
      }, 0);
      // ডাইনিং চার্জও আজ পর্যন্তের মোট মিল দিয়েই — ভবিষ্যতের
      // মিল বা হিসাবের পুরনো/হাতে বসানো সংখ্যা এখানে ঢুকবে না
      // (অমিল থাকলে নিচে লাল করে দেখানো হয়)।
      const charge = diningCharge(portalTotal, mealRate, !diningOff);
      // হিসাবের মিল সংখ্যার সঙ্গে পোর্টালের মোটের অমিল — হাতে
      // বসানো/ঠিক করা থাকলে এমন হয়, মাস শেষে মিলিয়ে নিতে হবে।
      const mismatch = entry && entry.mealCount !== portalTotal
        ? entry.mealCount : null;
      return {
        boarder: b, serial: i + 1, days, portalTotal, entry,
        diningOff, charge, mismatch,
        username: usernames.get(b.id) || boarderUsernameBase(b),
      };
    });

  // প্রতিদিনের মোটও আজ পর্যন্তই — ভবিষ্যৎ দিনে মোট নেই (—)।
  const dayTotals = dayList.map((d) => {
    const date = `${monthKey}-${String(d).padStart(2, "0")}`;
    return date > today ? null
      : rows.reduce((s, r) => s + (r.days[d - 1]?.count || 0), 0);
  });
  const grandMeals = rows.reduce((s, r) => s + r.portalTotal, 0);
  const grandCharge = rows.reduce((s, r) => s + r.charge, 0);
  const mismatchCount = rows.filter((r) => r.mismatch !== null).length;

  const downloadMealPdf = async () => {
    try {
      await downloadSheetPdf(`মিল-লিস্ট-${monthKey}.pdf`, {
        title: `মিল লিস্ট — ${monthLabel(year, monthNum)}`,
        subtitle: `মোট ${bnNum(grandMeals)} মিল · ডাইনিং চার্জ ${money(grandCharge)} (মিল রেট ${money(mealRate)})${mismatchCount ? ` · হিসাবে অমিল ${bnNum(mismatchCount)} জনের` : ""} · ${fmtDate(todayISO())}`,
        compact: true,
        columns: [
          { header: "ক্রমিক", width: 1, align: "center" },
          { header: "নাম · User ID", width: 6 },
          { header: "ফ্ল্যাট/রুম", width: 2.2, align: "center" },
          ...dayList.map((d) => ({
            header: bnNum(d), width: 1, align: "center" as const,
          })),
          { header: "মোট মিল", width: 1.6, align: "center" },
          { header: "ডাইনিং চার্জ", width: 2.8, align: "right" },
        ],
        rows: rows.map((r) => [
          { text: bnNum(r.serial), tone: "muted" as const },
          {
            text: r.boarder.name, tone: "strong" as const,
            sub: r.username +
              (r.boarder.status === "left" ? " · বিদায়ী" : "") +
              (r.diningOff ? " · ডাইনিং বন্ধ" : ""),
          },
          { text: `${r.boarder.flatNumber}/${r.boarder.roomName}` },
          ...r.days.map((c) => c === null
            ? { text: "—", tone: "muted" as const }
            : { text: c.count === null ? "—" : bnNum(c.count),
                tone: (c.count ?? 0) > 0 ? "strong" as const : "muted" as const,
                sub: c.off ? c.off.replace(" বন্ধ", "✕") : undefined,
                subTone: "due" as const }),
          {
            text: bnNum(r.portalTotal), tone: "strong" as const,
            sub: r.mismatch !== null
              ? `হিসাবে ${bnNum(r.mismatch)} মিল` : undefined,
            subTone: "due" as const,
          },
          { text: money(r.charge) },
        ]),
        totalRow: [
          { text: "মোট" },
          { text: `${bnNum(rows.length)} জন বর্ডার` },
          { text: "" },
          ...dayTotals.map((t) => ({ text: t === null ? "—" : bnNum(t) })),
          { text: bnNum(grandMeals) },
          { text: money(grandCharge) },
        ],
        emptyText: `${monthLabel(year, monthNum)}-এ কোনো বর্ডার নেই।`,
      });
      showToast(`${monthLabel(year, monthNum)}-এর মিল লিস্টের PDF ডাউনলোড হয়েছে।`);
    } catch { showToast("PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।"); }
  };

  return (
    <div className="animate-rise space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <MonthSelect value={monthKey}
          onChange={(v: string) => { setMonthKey(v); setRateInput(null); setConfirmRate(false); }}
          options={calendarMonthOptions([
            ...(state.mealEntries || []).map((x: MealEntry) => x.date),
            ...state.months.map((m: BillingMonth) => `${monthKeyOf(m.year, m.month)}-01`),
          ]).filter((o) => o.value !== "all")} />
      </div>

      {billingMonth ? (
        <div className="no-print rounded-2xl bg-white px-4 py-3 shadow-sm ring-1 ring-slate-200">
          <div className="flex flex-wrap items-end gap-2.5">
            <label className="block">
              <span className="mb-1 block text-[13px] font-bold text-slate-700">
                মিল রেট (টাকা) — {monthLabel(year, monthNum)}
              </span>
              <input className={`${inputCls} w-32`} type="number" min="0"
                inputMode="numeric"
                value={rateInput ?? String(billingMonth.mealRate)}
                disabled={billingMonth.locked}
                onChange={(ev) => { setRateInput(ev.target.value); setConfirmRate(false); }} />
            </label>
            <button className={btnPrimary} disabled={billingMonth.locked}
              onClick={() => {
                const next = Math.max(0, Math.round(Number(rateInput ?? billingMonth.mealRate)) || 0);
                if (next === billingMonth.mealRate) {
                  showToast(`মিল রেট আগেই ${money(next)} আছে।`);
                  return;
                }
                // হিসাব থাকলে সবার চার্জ বদলাবে — মাসিক হিসাবের
                // মতো এখানেও নিশ্চিত করে তবেই সংরক্ষণ।
                if (entryByBoarder.size > 0 && !confirmRate) {
                  setConfirmRate(true);
                  return;
                }
                onSaveMealRate(billingMonth, next);
                setRateInput(null);
                setConfirmRate(false);
              }}>
              রেট সংরক্ষণ করুন
            </button>
            <p className="w-full text-[13px] font-medium text-slate-500 sm:w-auto sm:pb-2.5">
              {billingMonth.locked
                ? "এই মাস লক করা আছে — রেট বদলাতে আগে মাসিক হিসাব থেকে আনলক করুন।"
                : "Admin/Moderator সবাই বদলাতে পারবেন। রেট বদলালেই ডাইনিং চার্জ নতুন রেটে হিসাব হবে।"}
            </p>
          </div>
          {confirmRate && !billingMonth.locked && (
            <div className="mt-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm font-medium text-amber-900 ring-1 ring-amber-200">
              মিল রেট {money(billingMonth.mealRate)} →{" "}
              {money(Math.max(0, Math.round(Number(rateInput)) || 0))} করলে{" "}
              {monthLabel(year, monthNum)}-এর <b>সবার ডাইনিং চার্জ এখনই বদলে যাবে</b>{" "}
              (মিল সংখ্যা × নতুন রেট)। নিশ্চিত হলে আবার “রেট সংরক্ষণ করুন” চাপুন।
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl bg-amber-50 px-4 py-3 font-medium text-amber-900 ring-1 ring-amber-300">
          {monthLabel(year, monthNum)} মাসের হিসাব এখনো শুরু হয়নি — মিল জমা থাকলে এখানে দেখা যাবে,
          ডাইনিং চার্জ সর্বশেষ মাসের মিল রেট ({money(mealRate)}) ধরে আনুমানিক দেখানো হচ্ছে।
          এই মাসের মিল রেট বসাতে আগে মাসের হিসাব শুরু করুন — শুরু হলেই এখানে রেট বসানোর ঘর আসবে,
          আর মিলের মোট হিসাবের মিল সংখ্যায় বসে যাবে।
          <span className="mt-2.5 block">
            <button className={btnPrimary} onClick={() => onStartMonth(year, monthNum)}>
              {monthLabel(year, monthNum)}-এর হিসাব শুরু করুন
            </button>
          </span>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState icon={UtensilsCrossed} title="কোনো বর্ডার নেই"
          text="বর্ডার যোগ করলে তাঁদের প্রতিদিনের মিল এখানে তারিখ অনুযায়ী দেখা যাবে।" />
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full min-w-[1040px] border-collapse text-sm sm:min-w-[1180px]">
            <thead className={theadCls}>
              <tr>
                <th className="sticky left-0 z-10 w-8 bg-[#0b3b4f] px-1 py-2.5 text-center font-bold sm:w-11 sm:px-2 sm:py-3">ক্রমিক</th>
                <th className="sticky left-8 z-10 min-w-[118px] bg-[#0b3b4f] px-2 py-2.5 font-bold sm:left-11 sm:min-w-[180px] sm:px-3 sm:py-3">নাম · User ID</th>
                <th className="px-2 py-3 text-center font-bold">ফ্ল্যাট/রুম</th>
                {dayList.map((d) => (
                  <th key={d}
                    className={`w-8 px-0.5 py-2.5 text-center font-bold sm:w-9 sm:px-1 sm:py-3 ${
                      isCurrentMonth && d === todayDay ? "bg-amber-500/90" : ""}`}
                    title={`${bnNum(d)} ${monthLabel(year, monthNum)}`}>
                    {bnNum(d)}
                  </th>
                ))}
                <th className="px-2 py-3 text-center font-bold">মোট মিল</th>
                <th className="px-3 py-3 text-right font-bold">ডাইনিং চার্জ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={r.boarder.id}
                  className={`border-t border-slate-100 ${ri % 2 ? "bg-slate-50/70" : "bg-white"} ${
                    r.boarder.status === "left" ? "opacity-70" : ""}`}>
                  <td className="sticky left-0 z-10 bg-white px-1 py-2 text-center font-medium text-slate-500 sm:px-2 sm:py-2.5">
                    {bnNum(r.serial)}
                  </td>
                  <td className="sticky left-8 z-10 bg-white px-2 py-2 sm:left-11 sm:px-3 sm:py-2.5">
                    <span className="block font-bold leading-snug text-slate-900">{r.boarder.name}</span>
                    <span className="block text-xs font-medium text-slate-500">
                      {r.username}
                      {r.boarder.status === "left" && " · বিদায়ী"}
                      {r.diningOff && " · ডাইনিং বন্ধ"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5 text-center font-medium text-slate-700">
                    {r.boarder.flatNumber}/{r.boarder.roomName}
                  </td>
                  {r.days.map((c, di) => (
                    <td key={di}
                      className={`px-1 py-2.5 text-center ${
                        isCurrentMonth && di + 1 === todayDay ? "bg-amber-50" : ""
                      } ${c === null || c.count === null ? "text-slate-300"
                        : c.count > 0 ? "font-bold text-teal-800" : "text-slate-400"}`}
                      title={c?.off || undefined}>
                      {c === null || c.count === null ? "—" : bnNum(c.count)}
                      {c?.off && (
                        <span className="block whitespace-nowrap text-[10px] font-bold leading-tight text-red-600">
                          {c.off}
                        </span>
                      )}
                    </td>
                  ))}
                  <td className="px-2 py-2.5 text-center">
                    <span className="font-bold text-slate-900">{bnNum(r.portalTotal)}</span>
                    {r.mismatch !== null && (
                      <span className="block whitespace-nowrap text-xs font-bold text-red-700">
                        হিসাবে {bnNum(r.mismatch)} মিল
                      </span>
                    )}
                    {!r.entry && billingMonth && r.portalTotal > 0 && (
                      <span className="block whitespace-nowrap text-xs font-bold text-amber-700">
                        হিসাবে নেই
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold text-slate-800">
                    {money(r.charge)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-teal-600 bg-[#e6f3f5] font-bold text-slate-900">
                <td className="sticky left-0 z-10 bg-[#e6f3f5] px-1 py-2.5 text-center sm:px-2 sm:py-3">মোট</td>
                <td className="sticky left-8 z-10 bg-[#e6f3f5] px-2 py-2.5 sm:left-11 sm:px-3 sm:py-3">
                  {bnNum(rows.length)} জন বর্ডার
                </td>
                <td className="px-2 py-3" />
                {dayTotals.map((t, di) => (
                  <td key={di} className="px-1 py-3 text-center">{t === null ? "—" : bnNum(t)}</td>
                ))}
                <td className="px-2 py-3 text-center">{bnNum(grandMeals)}</td>
                <td className="whitespace-nowrap px-3 py-3 text-right">{money(grandCharge)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <div>
        <button className={btnGhost} onClick={downloadMealPdf}>
          <FileText size={17} /> PDF ডাউনলোড
        </button>
      </div>

      <div className="stagger grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
        <StatCard icon={UtensilsCrossed}
          label={`মোট মিল · ${monthLabel(year, monthNum)}`}
          value={`${bnNum(grandMeals)}টি`}
          sub={`${bnNum(rows.length)} জন বর্ডার · আজ পর্যন্ত auto মিলসহ`}
          tile="from-amber-500 to-orange-600 shadow-orange-500/35" glow="bg-orange-300/30" />
        <StatCard icon={Wallet} label="মোট ডাইনিং চার্জ"
          value={money(grandCharge)}
          sub={`মিল রেট ${money(mealRate)}${billingMonth ? "" : " (সর্বশেষ মাসের রেট ধরে)"}`}
          tile="from-teal-500 to-emerald-600 shadow-emerald-600/35" glow="bg-emerald-300/30" />
        <StatCard className="col-span-2 sm:col-span-1" icon={AlertTriangle} label="হিসাবের সঙ্গে অমিল"
          value={mismatchCount ? `${bnNum(mismatchCount)} জনের` : "নেই"}
          sub={mismatchCount
            ? "মোট মিলের নিচে লাল করে হিসাবের মিল সংখ্যা লেখা আছে"
            : "পোর্টালের মোট আর হিসাবের মিল সংখ্যা মিলে আছে"}
          tile={mismatchCount
            ? "from-rose-500 to-red-600 shadow-red-500/35"
            : "from-emerald-500 to-green-600 shadow-emerald-500/35"}
          glow={mismatchCount ? "bg-rose-300/30" : "bg-emerald-300/30"} />
      </div>

      <p className="text-sm leading-relaxed text-slate-500">
        মিল auto চালু থাকে — প্রতিদিন দুপুর+রাত = ২ মিল নিজে থেকে জমে।
        ঘরে লাল করে “দুপুর বন্ধ”/“রাত বন্ধ” থাকলে ওই বেলার মিল বর্ডার বন্ধ করেছেন।
        “—” মানে ওই দিন মিলের হিসাব নেই (auto চালুর আগের দিন বা ডাইনিং বন্ধ),
        “০” মানে দুপুর+রাত দুটোই বন্ধ। আজকের পরের দিনের ঘর ফাঁকা (—) থাকবে —
        ওই দিনের মিল এখনো হয়নি, শুধু আগাম বন্ধ করা থাকলে বন্ধের চিহ্ন দেখাবে।
        মোট মিল ও ডাইনিং চার্জ আজ পর্যন্তের হিসাব।
        মোট মিলের নিচে লাল করে “হিসাবে X মিল” থাকলে বুঝবেন মাসিক হিসাবের মিল সংখ্যা
        (হাতে বসানো/ঠিক করাসহ) পোর্টালের মোটের সঙ্গে মিলছে না — মাস শেষে মাসিক হিসাব
        page থেকে মিল সংখ্যা মিলিয়ে নিন। ডাইনিং চার্জ = মোট মিল × মিল রেট ({money(mealRate)})।
      </p>
    </div>
  );
}

/** বাসার খরচের খাত (মালিকের সিদ্ধান্ত 2026-12-25)। */
const EXPENSE_CATEGORIES = [
  "বাজার", "গ্যাস", "মেরামত", "বিদ্যুৎ", "পানি", "ওয়াইফাই", "অন্যান্য",
];

/** খরচের হিসাব (মালিকের সিদ্ধান্ত 2026-12-25): মাস বেছে ওই মাসের
 *  খরচের তালিকা, খাত অনুযায়ী মোট, আর ওই মাসের মোট আদায়ের
 *  (আয়) সঙ্গে মিলিয়ে আয় − খরচ = বাকি। খরচ যোগ/বদল/মোছা
 *  সবই Admin Log-এ নামসহ যাবে (commit-এর audit দিয়ে)। */
function ExpensesView({ state, actorName, onSave, onDelete, showToast }: any) {
  const [monthKey, setMonthKey] = useState(currentMonthKey());
  const [editing, setEditing] = useState<Expense | null>(null);
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");

  const expenses: Expense[] = (state.expenses || [])
    .filter((x: Expense) => calMonthKey(x.date) === monthKey)
    .sort((a: Expense, b: Expense) =>
      b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const totalExpense = expenses.reduce((sum, x) => sum + x.amount, 0);
  // আয় = ওই মাসের (billing month-এর) মোট আদায়
  const billingMonthIds = new Set(
    state.months
      .filter((m: BillingMonth) => monthKeyOf(m.year, m.month) === monthKey)
      .map((m: BillingMonth) => m.id));
  const totalIncome = state.payments
    .filter((x: Payment) => billingMonthIds.has(x.monthId))
    .reduce((sum: number, x: Payment) => sum + x.amount, 0);
  const balance = totalIncome - totalExpense;
  const byCategory = EXPENSE_CATEGORIES
    .map((c) => ({
      category: c,
      total: expenses.filter((x) => x.category === c)
        .reduce((sum, x) => sum + x.amount, 0),
    }))
    .filter((x) => x.total > 0);
  // তালিকায় থাকা অজানা খাতও (পুরনো backup থেকে এলে) যোগ হবে
  for (const x of expenses) {
    if (!EXPENSE_CATEGORIES.includes(x.category) &&
        !byCategory.some((c) => c.category === x.category)) {
      byCategory.push({
        category: x.category,
        total: expenses.filter((y) => y.category === x.category)
          .reduce((sum, y) => sum + y.amount, 0),
      });
    }
  }

  const resetForm = (forMonth: string) => {
    setEditing(null);
    setDate(forMonth === currentMonthKey() ? todayISO() : `${forMonth}-01`);
    setCategory(EXPENSE_CATEGORIES[0]);
    setDescription("");
    setAmount("");
  };

  const downloadExpensesPdf = async () => {
    try {
      await downloadSheetPdf(`খরচের-হিসাব-${monthKey}.pdf`, {
        title: `খরচের হিসাব — ${calMonthLabel(monthKey)}`,
        subtitle: `মোট খরচ ${money(totalExpense)} · মোট আদায় ${money(totalIncome)} · বাকি ${balance < 0 ? "−" : ""}${money(balance)} · ${fmtDate(todayISO())}`,
        columns: [
          { header: "তারিখ", width: 1.7 },
          { header: "খাত", width: 1.5 },
          { header: "বিবরণ", width: 3.6 },
          { header: "খরচ করেছেন", width: 1.9 },
          { header: "পরিমাণ", width: 1.6, align: "right" },
        ],
        rows: expenses.map((x) => [
          { text: fmtDate(x.date), tone: "muted" as const },
          { text: x.category, tone: "strong" as const },
          { text: x.description || "—" },
          { text: x.spentBy },
          { text: money(x.amount), tone: "due" as const },
        ]),
        totalRow: [
          { text: "মোট" },
          { text: `${bnNum(expenses.length)}টি খরচ`, sub: `আদায় ${money(totalIncome)}` },
          { text: byCategory.map((c) => `${c.category} ${money(c.total)}`).join(" · ") },
          { text: "বাকি (আয় − খরচ)", sub: balance < 0 ? "খরচ আয়ের চেয়ে বেশি" : undefined },
          { text: `${balance < 0 ? "−" : ""}${money(balance)}`,
            tone: balance < 0 ? "due" as const : "ok" as const,
            sub: `খরচ ${money(totalExpense)}`, subTone: "due" as const },
        ],
        emptyText: `${calMonthLabel(monthKey)}-এ কোনো খরচ তোলা হয়নি।`,
      });
      showToast("খরচের PDF ডাউনলোড হয়েছে।");
    } catch { showToast("PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।"); }
  };

  return (
    <div className="animate-rise space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={ShoppingBasket} title="খরচের হিসাব" chip="from-rose-500 to-red-600"
          sub="বাসার সব খরচ।" />
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <MonthSelect value={monthKey}
            onChange={(v: string) => { setMonthKey(v); resetForm(v); }}
            options={calendarMonthOptions((state.expenses || []).map((x: Expense) => x.date))
              .filter((o) => o.value !== "all")} />
          <button className={btnGhost} onClick={downloadExpensesPdf}>
            <FileText size={17} /> PDF ডাউনলোড
          </button>
        </div>
      </div>

      <div className="stagger grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
        <StatCard icon={HandCoins} label={`মোট আদায় (আয়) · ${calMonthLabel(monthKey)}`}
          value={money(totalIncome)}
          sub={billingMonthIds.size ? "ওই মাসের হিসাবের আদায়" : "ওই মাসের হিসাব শুরু হয়নি"}
          tile="from-emerald-500 to-green-600 shadow-emerald-500/35" glow="bg-emerald-300/30" />
        <StatCard icon={ShoppingBasket} label={`মোট খরচ · ${calMonthLabel(monthKey)}`}
          value={money(totalExpense)} sub={`${bnNum(expenses.length)}টি খরচ`}
          tile="from-rose-500 to-red-600 shadow-red-500/35" glow="bg-rose-300/30" />
        <StatCard className="col-span-2 sm:col-span-1" icon={Wallet} label="বাকি (আয় − খরচ)"
          value={`${balance < 0 ? "−" : ""}${money(balance)}`}
          sub={balance < 0 ? "খরচ আয়ের চেয়ে বেশি" : "আয় থেকে খরচ বাদে বাকি"}
          tile={balance < 0
            ? "from-rose-500 to-red-600 shadow-red-500/35"
            : "from-teal-500 to-emerald-600 shadow-emerald-600/35"}
          glow={balance < 0 ? "bg-rose-300/30" : "bg-emerald-300/30"} />
      </div>

      {byCategory.length > 0 && (
        <div className={`${cardCls} !p-4 sm:!p-5`}>
          <p className="mb-2.5 text-sm font-bold text-slate-500">খাত অনুযায়ী মোট · {calMonthLabel(monthKey)}</p>
          <div className="flex flex-wrap gap-2">
            {byCategory.map((c) => (
              <span key={c.category}
                className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1.5 text-sm font-bold text-slate-700 ring-1 ring-rose-100">
                {c.category} <span className="text-red-700">{money(c.total)}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      <form className={cardCls} onSubmit={(e) => {
        e.preventDefault();
        const amt = Math.round(Number(
          amount.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))
            .replace(/[^0-9.]/g, "")) || 0);
        if (!date) { showToast("তারিখ বসান।"); return; }
        if (amt <= 0) { showToast("টাকার পরিমাণ বসান।"); return; }
        const now = new Date().toISOString();
        const expense: Expense = editing
          ? { ...editing, date, category, description: description.trim(), amount: amt, updatedAt: now }
          : {
              id: uid(), date, category, description: description.trim(),
              amount: amt, spentBy: actorName, createdAt: now, updatedAt: now,
            };
        if (onSave(expense, !editing, editing || undefined) === false) return;
        const mk = calMonthKey(date);
        setMonthKey(mk);
        resetForm(mk);
      }}>
        <h2 className="mb-4 flex items-center gap-2.5 text-lg font-bold text-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white shadow"><ShoppingBasket size={18} /></span>
          {editing ? "খরচ বদলান" : "খরচ যোগ করুন"}
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="তারিখ">
            <input className={inputCls} type="date" required value={date}
              onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="খাত">
            <select className={inputCls} value={category}
              onChange={(e) => setCategory(e.target.value)}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              {editing && !EXPENSE_CATEGORIES.includes(editing.category) &&
                <option>{editing.category}</option>}
            </select>
          </Field>
          <Field label="টাকার পরিমাণ (৳)">
            <input className={inputCls} inputMode="numeric" required value={amount}
              placeholder="যেমন ৫০০" onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label="খরচ করেছেন">
            <input className={inputCls} value={editing ? editing.spentBy : actorName} disabled />
          </Field>
          <div className="sm:col-span-2 lg:col-span-4">
            <Field label="বিবরণ">
              <input className={inputCls} value={description}
                placeholder="যেমন: সাপ্তাহিক বাজার, ফ্যান মেরামত"
                onChange={(e) => setDescription(e.target.value)} />
            </Field>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="submit" className={btnAccent}>
            {editing ? <><Check size={17} /> বদল সংরক্ষণ করুন</> : <><Plus size={17} /> খরচ যোগ করুন</>}
          </button>
          {editing && (
            <button type="button" className={btnGhost} onClick={() => resetForm(monthKey)}>
              বাতিল
            </button>
          )}
        </div>
      </form>

      {expenses.length === 0 ? (
        <EmptyState icon={ShoppingBasket}
          title={`${calMonthLabel(monthKey)}-এ কোনো খরচ নেই`}
          text="ওপরে তারিখ, খাত আর টাকার পরিমাণ বসিয়ে খরচ যোগ করুন। অন্য মাসের খরচ দেখতে ওপরে মাস বেছে নিন।" />
      ) : (
        <div className={tableWrapCls}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm sm:min-w-[640px] sm:text-[15px]">
              <thead className={theadCls}>
                <tr>
                  <th className="px-4 py-3 font-bold">তারিখ</th>
                  <th className="px-4 py-3 font-bold">খাত</th>
                  <th className="px-4 py-3 font-bold">বিবরণ</th>
                  <th className="px-4 py-3 font-bold">খরচ করেছেন</th>
                  <th className="px-4 py-3 text-right font-bold">পরিমাণ</th>
                  <th className="px-4 py-3 text-right font-bold">কাজ</th>
                </tr>
              </thead>
              <tbody>
                {expenses.map((x) => (
                  <tr key={x.id} className="border-t border-slate-100 transition hover:bg-rose-50/50">
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-slate-600">{fmtDate(x.date)}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[13px] font-bold text-rose-800 ring-1 ring-rose-100">{x.category}</span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-800">{x.description || "—"}</td>
                    <td className="px-4 py-3 font-medium text-slate-600">{x.spentBy}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-red-700">{money(x.amount)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <button className="mr-1 inline-flex h-9 w-9 items-center justify-center rounded-xl text-teal-700 transition hover:bg-teal-50"
                        aria-label="খরচ বদলান" onClick={() => {
                          setEditing(x); setDate(x.date); setCategory(x.category);
                          setDescription(x.description); setAmount(String(x.amount));
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}>
                        <Pencil size={16} />
                      </button>
                      <button className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-red-600 transition hover:bg-red-50"
                        aria-label="খরচ মুছুন" onClick={() => {
                          if (confirm(`${x.category} খাতে ${money(x.amount)} খরচের লেখাটা মুছে ফেলবেন?`)) {
                            if (editing?.id === x.id) resetForm(monthKey);
                            onDelete(x);
                          }
                        }}>
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-teal-600/30 bg-teal-50/70 font-bold text-slate-900">
                  <td className="px-4 py-3" colSpan={4}>
                    মোট খরচ · {calMonthLabel(monthKey)}
                    <span className="block text-[13px] font-medium text-slate-500">
                      মোট আদায় {money(totalIncome)} · বাকি (আয় − খরচ) {balance < 0 ? "−" : ""}{money(balance)}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-red-700">{money(totalExpense)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function NoticesView({ state, actor, onAdd, onDelete, showToast }: any) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  // মাস ছাঁকনি: default সব মাস; মাস বাছলে শুধু ওই মাসের নোটিশ
  // (screen ও PDF দুটোতেই)।
  const [monthFilter, setMonthFilter] = useState("all");
  const notices = (monthFilter === "all"
    ? [...state.notices]
    : state.notices.filter((n: any) => calMonthKey(n.createdAt) === monthFilter)
  ).sort((a: any, b: any) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const downloadNoticesPdf = async () => {
    try {
      await downloadSheetPdf(`নোটিশ-তালিকা-${monthFilter === "all" ? "সব-মাস" : monthFilter}.pdf`, {
        title: "নোটিশ",
        subtitle: `${monthFilter === "all" ? "সব মাস" : calMonthLabel(monthFilter)} · মোট ${bnNum(notices.length)}টি · ${fmtDate(todayISO())}`,
        columns: [
          { header: "নোটিশ", width: 5.6 },
          { header: "প্রকাশ করেছেন", width: 1.9 },
          { header: "তারিখ", width: 2 },
        ],
        rows: notices.map((n: any) => [
          { text: n.title, sub: n.body || undefined, tone: "strong" as const },
          { text: n.createdBy },
          { text: fmtDateTime(n.createdAt), tone: "muted" as const },
        ]),
        emptyText: monthFilter === "all" ? "এখনো কোনো নোটিশ প্রকাশ করা হয়নি।" : `${calMonthLabel(monthFilter)}-এ কোনো নোটিশ প্রকাশ করা হয়নি।`,
      });
      showToast("নোটিশের PDF ডাউনলোড হয়েছে।");
    } catch { showToast("PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।"); }
  };
  return (
    <div className="animate-rise space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={Bell} title="নোটিশ বোর্ড" chip="from-amber-500 to-orange-600"
          sub="বর্ডাররা পোর্টালে দেখতে পাবেন।" />
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <MonthSelect value={monthFilter} onChange={setMonthFilter}
            options={calendarMonthOptions(state.notices.map((n: any) => n.createdAt))} />
          <button className={btnGhost} onClick={downloadNoticesPdf}>
            <FileText size={17} /> PDF ডাউনলোড
          </button>
        </div>
      </div>
      <form className={cardCls} onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onAdd(title.trim(), body.trim()); setTitle(""); setBody(""); setMonthFilter("all");
      }}>
        <div className="space-y-4">
          <Field label="নোটিশের শিরোনাম">
            <input className={inputCls} value={title} required onChange={(e) => setTitle(e.target.value)}
              placeholder="যেমন: ভাড়া জমা দেওয়ার শেষ তারিখ" />
          </Field>
          <Field label="বিস্তারিত">
            <textarea className={inputCls} rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <button type="submit" className={btnAccent}><Bell size={17} /> নোটিশ প্রকাশ করুন</button>
        </div>
      </form>
      {notices.length === 0 ? (
        <EmptyState icon={Bell}
          title={monthFilter === "all" ? "এখনো কোনো নোটিশ প্রকাশ করা হয়নি" : `${calMonthLabel(monthFilter)}-এ কোনো নোটিশ নেই`}
          text={monthFilter === "all"
            ? "ওপরে শিরোনাম লিখে প্রথম নোটিশটি প্রকাশ করুন।"
            : "অন্য মাস বেছে দেখুন, বা “সব মাস” বেছে সব নোটিশ দেখুন।"} />
      ) : (
        <div className="stagger space-y-3">
          {notices.map((n: any) => (
            <div key={n.id} className="card-lift relative overflow-hidden rounded-3xl border border-white/70 bg-white/95 p-4 pl-5 shadow-[0_12px_36px_-20px_rgba(8,47,73,0.35)] ring-1 ring-slate-900/[0.04] sm:p-5 sm:pl-6">
              <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-amber-400 to-orange-600" />
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-md shadow-orange-500/30">
                    <Bell size={18} />
                  </span>
                  <div>
                    <b className="text-[17px] text-slate-900">{n.title}</b>
                    <p className="text-sm font-medium text-slate-500">{n.createdBy} · {fmtDateTime(n.createdAt)}</p>
                  </div>
                </div>
                <button className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-red-600 transition hover:bg-red-50" aria-label="নোটিশ মুছুন" onClick={() => onDelete(n.id)}>
                  <Trash2 size={17} />
                </button>
              </div>
              {n.body && <p className="mt-3 whitespace-pre-wrap leading-relaxed text-slate-700">{n.body}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const TICKET_STATUS: Record<Ticket["status"], string> = {
  pending: "অপেক্ষমাণ", ongoing: "চলমান", resolved: "সমাধান হয়েছে",
};

function TicketsView({ state, boarderById, onUpdate, onApproveMoney, onRejectMoney, onApproveRegistration, onRejectRegistration, onResendWelcome, showToast }: any) {
  // মাস ছাঁকনি: default সব মাস (অপেক্ষমাণ অভিযোগ যেন আড়ালে না
  // পড়ে); মাস বাছলে শুধু ওই মাসে আসা অভিযোগ (screen ও PDF)।
  const [monthFilter, setMonthFilter] = useState("all");
  const tickets = monthFilter === "all"
    ? state.tickets
    : state.tickets.filter((t: Ticket) => calMonthKey(t.createdAt) === monthFilter);
  // Send Money Request-ও এই page-এই আসে (মালিকের নির্দেশ
  // 2026-12-26) — অপেক্ষমাণগুলো সবার আগে, তারপর বাকিগুলো।
  const moneyRequests = ((state.moneyRequests || []) as MoneyRequest[])
    .filter((r) => monthFilter === "all" || calMonthKey(r.createdAt) === monthFilter)
    .sort((a, b) =>
      (a.status === "pending" ? 0 : 1) - (b.status === "pending" ? 0 : 1) ||
      b.createdAt.localeCompare(a.createdAt));
  // Registration request-ও এই box-এই আসে (মালিকের নির্দেশ
  // 2026-12-26) — অপেক্ষমাণগুলো সবার আগে।
  const registrationRequests = ((state.registrationRequests || []) as RegistrationRequest[])
    .filter((r) => monthFilter === "all" || calMonthKey(r.createdAt) === monthFilter)
    .sort((a, b) =>
      (a.status === "pending" ? 0 : 1) - (b.status === "pending" ? 0 : 1) ||
      b.createdAt.localeCompare(a.createdAt));
  const usernames = boarderUsernames(state.boarders);
  const downloadTicketsPdf = async () => {
    try {
      await downloadSheetPdf(`চিঠি-বক্স-তালিকা-${monthFilter === "all" ? "সব-মাস" : monthFilter}.pdf`, {
        title: "চিঠি বক্স",
        subtitle: `${monthFilter === "all" ? "সব মাস" : calMonthLabel(monthFilter)} · অভিযোগ ${bnNum(tickets.length)}টি · Send Money Request ${bnNum(moneyRequests.length)}টি · Registration ${bnNum(registrationRequests.length)}টি · ${fmtDate(todayISO())}`,
        columns: [
          { header: "নাম", width: 2.4 },
          { header: "ফ্ল্যাট/রুম", width: 1.8 },
          { header: "অভিযোগ", width: 5.2 },
          { header: "অবস্থা", width: 1.6 },
        ],
        rows: [...registrationRequests.map((r: RegistrationRequest) => [
            { text: r.name, sub: fmtDate(r.createdAt.slice(0, 10)), tone: "strong" as const },
            { text: `ফ্ল্যাট ${r.flatNumber} · রুম ${r.roomName}` },
            // PDF-এ NID বসানো হয় না — সংবেদনশীল তথ্য screen-এই থাকবে।
            { text: `Registration request — ভাড়া ${money(r.rent)}, WhatsApp ${r.mobile}`,
              sub: r.reviewedBy ? `${REGISTRATION_STATUS[r.status]}: ${r.reviewedBy}` : undefined },
            r.status === "approved"
              ? { text: REGISTRATION_STATUS[r.status], tone: "ok" as const }
              : r.status === "pending"
                ? { text: REGISTRATION_STATUS[r.status], tone: "due" as const }
                : { text: REGISTRATION_STATUS[r.status] },
          ]), ...moneyRequests.map((r: MoneyRequest) => {
          const b = boarderById(r.boarderId);
          return [
            { text: b?.name || "—", sub: `${usernames.get(r.boarderId) || ""} · ${fmtDate(r.createdAt.slice(0, 10))}`, tone: "strong" as const },
            { text: r.locationSnapshot },
            { text: `Send Money Request — ${money(r.amount)} (${methodLabel(r.method)}), TrxID ${r.trxId}, পাঠানো নম্বর ${r.senderNumber}${r.note ? ` — ${r.note}` : ""}`,
              sub: r.reviewedBy ? `${MONEY_REQUEST_STATUS[r.status]}: ${r.reviewedBy}${r.receiptNo ? ` · রশিদ ${r.receiptNo}` : ""}` : undefined },
            r.status === "approved"
              ? { text: MONEY_REQUEST_STATUS[r.status], tone: "ok" as const }
              : r.status === "pending"
                ? { text: MONEY_REQUEST_STATUS[r.status], tone: "due" as const }
                : { text: MONEY_REQUEST_STATUS[r.status] },
          ];
        }), ...tickets.map((t: Ticket) => {
          const b = boarderById(t.boarderId);
          return [
            { text: b?.name || "—", sub: fmtDate(t.createdAt.slice(0, 10)), tone: "strong" as const },
            { text: t.locationSnapshot },
            { text: `${t.category} — ${t.description}`,
              sub: t.editorNote ? `অফিসের মন্তব্য: ${t.editorNote}` : undefined },
            t.status === "resolved"
              ? { text: TICKET_STATUS[t.status], tone: "ok" as const }
              : t.status === "pending"
                ? { text: TICKET_STATUS[t.status], tone: "due" as const }
                : { text: TICKET_STATUS[t.status] },
          ];
        })],
        emptyText: monthFilter === "all" ? "এখনো কোনো অভিযোগ, অনুরোধ, Send Money Request বা registration আসেনি।" : `${calMonthLabel(monthFilter)}-এ কোনো অভিযোগ, অনুরোধ বা registration আসেনি।`,
      });
      showToast("চিঠি বক্সের PDF ডাউনলোড হয়েছে।");
    } catch { showToast("PDF তৈরি করা যায়নি। আবার চেষ্টা করুন।"); }
  };
  return (
    <div className="animate-rise space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTitle icon={Mailbox} title="চিঠি বক্স" chip="from-rose-500 to-red-600"
          sub="সব চিঠি এখানে আসবে।" />
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
          <MonthSelect value={monthFilter} onChange={setMonthFilter}
            options={calendarMonthOptions([...state.tickets.map((t: Ticket) => t.createdAt), ...(state.moneyRequests || []).map((r: MoneyRequest) => r.createdAt), ...(state.registrationRequests || []).map((r: RegistrationRequest) => r.createdAt)])} />
          <button className={btnGhost} onClick={downloadTicketsPdf}>
            <FileText size={17} /> PDF ডাউনলোড
          </button>
        </div>
      </div>
      {tickets.length === 0 && moneyRequests.length === 0 && registrationRequests.length === 0 ? (
        <EmptyState icon={Mailbox}
          title={monthFilter === "all" ? "এখনো কোনো অভিযোগ বা অনুরোধ আসেনি" : `${calMonthLabel(monthFilter)}-এ কোনো অভিযোগ আসেনি`}
          text={monthFilter === "all"
            ? "বর্ডার পোর্টাল থেকে কেউ পাঠালে, বা নতুন কেউ registration করলে এখানে দেখা যাবে।"
            : "অন্য মাস বেছে দেখুন, বা “সব মাস” বেছে চিঠি বক্সের সব চিঠি দেখুন।"} />
      ) : (
        <div className="stagger space-y-3">
          {registrationRequests.map((r: RegistrationRequest) => (
            <RegistrationRequestCard key={r.id} request={r}
              boarder={r.boarderId ? boarderById(r.boarderId) : undefined}
              username={r.boarderId ? usernames.get(r.boarderId) || "" : ""}
              duplicate={r.status === "pending" &&
                registrationDuplicate(state, r.nid, r.mobile, r.id)}
              onApprove={onApproveRegistration} onReject={onRejectRegistration}
              onResendWelcome={onResendWelcome} />
          ))}
          {moneyRequests.map((r: MoneyRequest) => (
            <MoneyRequestCard key={r.id} request={r} boarder={boarderById(r.boarderId)}
              username={usernames.get(r.boarderId) || ""}
              duplicate={r.status === "pending" && trxIdTaken(state, r.trxId, r.id)}
              onApprove={onApproveMoney} onReject={onRejectMoney} showToast={showToast} />
          ))}
          {tickets.map((t: Ticket) => (
            <TicketCard key={t.id} ticket={t} boarder={boarderById(t.boarderId)} onUpdate={onUpdate} />
          ))}
        </div>
      )}
    </div>
  );
}


/** Registration request কার্ড (চিঠি বক্সে): নতুন বর্ডারের সব
 *  তথ্য ছবিসহ — approve করলে বর্ডার তালিকায় যোগ হবেন ও
 *  WhatsApp-এ User ID + PIN পাঠানোর ধাপ আসবে; বাতিল করলে
 *  যোগ হবেন না। একই NID/WhatsApp duplicate হলে সতর্কতা ও
 *  approve বন্ধ থাকবে। */
function RegistrationRequestCard({ request: r, boarder, username, duplicate, onApprove, onReject, onResendWelcome }: any) {
  const rows: [string, string][] = [
    ["WhatsApp", r.mobile],
    ["Facebook", r.facebook],
    ["NID", r.nid],
    ["ফ্ল্যাট / রুম", `ফ্ল্যাট ${r.flatNumber} · রুম ${r.roomName}${floorOf(r.flatNumber) > 0 ? ` · ${floorLabel(floorOf(r.flatNumber))}` : ""}`],
    ["মাসিক ভাড়া", money(r.rent)],
    ["যোগদানের তারিখ", r.joinDate ? fmtDate(r.joinDate) : "—"],
    ["জরুরি যোগাযোগ", r.emergency],
    ["জামানত / অগ্রিম", money(r.deposit)],
    ["ওয়াইফাই / ডাইনিং", `${r.wifi ? "ওয়াইফাই চালু" : "ওয়াইফাই বন্ধ"} · ${r.dining ? "ডাইনিং চালু" : "ডাইনিং বন্ধ"}`],
    ["মন্তব্য", r.remarks],
  ];
  return (
    <div className="card-lift relative overflow-hidden rounded-3xl border border-teal-200/80 bg-gradient-to-br from-teal-50/90 to-white p-5 pl-6 shadow-[0_12px_36px_-20px_rgba(8,47,73,0.35)] ring-1 ring-teal-900/[0.04] sm:p-6 sm:pl-7">
      <span aria-hidden className={`absolute inset-y-0 left-0 w-1.5 ${
        r.status === "approved" ? "bg-gradient-to-b from-emerald-400 to-green-600"
        : r.status === "rejected" ? "bg-gradient-to-b from-slate-300 to-slate-500"
        : "bg-gradient-to-b from-teal-400 to-emerald-600"}`} />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <Avatar name={r.name} photo={r.photo} />
          <div>
            <b className="text-slate-900">{r.name}{" "}
              <span className="font-medium text-slate-500">
                ফ্ল্যাট {r.flatNumber} · রুম {r.roomName}
                {username && ` · User ID ${username}`}
              </span>
            </b>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-500">
              <span className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-1.5 py-0.5 font-bold text-white">
                <ClipboardList size={13} /> Registration request
              </span>
              <span>{fmtDateTime(r.createdAt)}</span>
              <WhatsAppButton num={r.mobile} name={r.name} small showEmpty />
              <FacebookButton link={r.facebook} name={r.name} small showEmpty />
            </p>
          </div>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
          r.status === "approved" ? "bg-emerald-100 text-emerald-800"
          : r.status === "rejected" ? "bg-slate-200 text-slate-700"
          : "bg-amber-100 text-amber-800"}`}>
          {REGISTRATION_STATUS[r.status as RegistrationRequest["status"]]}
        </span>
      </div>
      <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-[15px] sm:grid-cols-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3 border-b border-dashed border-slate-200 pb-1">
            <dt className="shrink-0 text-slate-500">{k}</dt>
            <dd className="min-w-0 break-words text-right font-semibold text-slate-900">{v || "—"}</dd>
          </div>
        ))}
      </dl>
      {duplicate && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-red-50 px-3.5 py-2.5 font-medium text-red-800 ring-1 ring-red-200">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" />
          সতর্কতা: একই NID বা WhatsApp নম্বরে আগেই বর্ডার/request আছে — duplicate approve করা যাবে না। যাচাই করে এই request বাতিল করুন।
        </p>
      )}
      {r.status === "pending" ? (
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button className={btnPrimary} disabled={duplicate} onClick={() => onApprove(r)}>
            <Check size={17} /> Approve করুন
          </button>
          <button className={btnGhost} onClick={() => onReject(r)}>
            <X size={17} /> বাতিল করুন
          </button>
          <span className="self-center text-sm text-slate-500">
            Approve হলে বর্ডার তালিকায় যোগ হবেন, তারপর WhatsApp-এ User ID ও PIN পাঠানোর ধাপ আসবে।
          </span>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <p className="text-sm font-medium text-slate-500">
            {REGISTRATION_STATUS[r.status as RegistrationRequest["status"]]} করেছেন {r.reviewedBy || "—"}
            {r.reviewedAt && ` · ${fmtDateTime(r.reviewedAt)}`}
            {r.status === "approved" && boarder && ` · ${boarder.code}`}
          </p>
          {r.status === "approved" && boarder && (
            <button type="button" onClick={() => onResendWelcome(r)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 px-4 py-2 font-bold text-white shadow-md shadow-emerald-600/30 transition hover:brightness-110 active:scale-[0.97]">
              <WhatsAppIcon size={16} /> WhatsApp-এ User ID পাঠান
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Send Money Request কার্ড (চিঠি বক্স page-এ): বর্ডার বিকাশ/নগদে টাকা
 *  পাঠিয়ে transaction ID দিয়েছেন — Admin/Moderator নিজের
 *  বিকাশ/নগদে ID মিলিয়ে approve করলে হিসাবে আদায় যোগ হবে ও
 *  রশিদ তৈরি হবে; বাতিল করলে হিসাব বদলাবে না। একই ID আগেই
 *  ব্যবহার হয়ে থাকলে সতর্কতা আসবে আর approve আটকে থাকবে। */
function MoneyRequestCard({ request: r, boarder, username, duplicate, onApprove, onReject, showToast }: any) {
  return (
    <div className="card-lift relative overflow-hidden rounded-3xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/90 to-white p-5 pl-6 shadow-[0_12px_36px_-20px_rgba(8,47,73,0.35)] ring-1 ring-emerald-900/[0.04] sm:p-6 sm:pl-7">
      <span aria-hidden className={`absolute inset-y-0 left-0 w-1.5 ${
        r.status === "approved" ? "bg-gradient-to-b from-emerald-400 to-green-600"
        : r.status === "rejected" ? "bg-gradient-to-b from-slate-300 to-slate-500"
        : "bg-gradient-to-b from-amber-400 to-orange-600"}`} />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <Avatar name={boarder?.name || "বর্ডার"} photo={boarder?.photo} size="sm" />
          <div>
            <b className="text-slate-900">{boarder?.name || "বর্ডার"}{" "}
              <span className="font-medium text-slate-500">
                {username && `(${username}) · `}{r.locationSnapshot || "—"}
              </span>
            </b>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-500">
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-1.5 py-0.5 font-bold text-white">
                <HandCoins size={13} /> Send Money Request
              </span>
              <span>{fmtDateTime(r.createdAt)}</span>
            </p>
          </div>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
          r.status === "approved" ? "bg-emerald-100 text-emerald-800"
          : r.status === "rejected" ? "bg-slate-200 text-slate-700"
          : "bg-amber-100 text-amber-800"}`}>
          {MONEY_REQUEST_STATUS[r.status as MoneyRequest["status"]]}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[15px]">
        <span className="text-xl font-bold text-emerald-800">{money(r.amount)}</span>
        <span className="font-semibold text-slate-700">{methodLabel(r.method)}</span>
        <span className="inline-flex items-center gap-1.5 text-slate-700">
          Transaction ID: <b className="font-mono tracking-wide text-slate-900">{r.trxId}</b>
          <button type="button" aria-label="Transaction ID copy করুন" title="Copy করুন"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-teal-700 transition hover:bg-teal-50 active:scale-95"
            onClick={async () => {
              try { await navigator.clipboard.writeText(r.trxId); showToast("Transaction ID copy হয়েছে।"); }
              catch { showToast("Copy করা যায়নি — ID-টা হাতে লিখে মেলান।"); }
            }}>
            <Copy size={15} />
          </button>
        </span>
        <span className="text-slate-700">পাঠানো নম্বর: <b className="text-slate-900">{r.senderNumber}</b></span>
      </div>
      {r.note && <p className="mt-1.5 whitespace-pre-wrap text-slate-700">মন্তব্য: {r.note}</p>}
      {duplicate && (
        <p className="mt-3 flex items-start gap-2 rounded-2xl bg-red-50 px-3.5 py-2.5 font-medium text-red-800 ring-1 ring-red-200">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" />
          সতর্কতা: এই transaction ID আগেই কোনো আদায়/request-এ ব্যবহার হয়েছে — একই ID দুইবার approve করা যাবে না। যাচাই করে এই request বাতিল করুন।
        </p>
      )}
      {r.status === "pending" ? (
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button className={btnPrimary} disabled={duplicate} onClick={() => onApprove(r)}>
            <Check size={17} /> Approve করুন
          </button>
          <button className={btnGhost} onClick={() => onReject(r)}>
            <X size={17} /> বাতিল করুন
          </button>
          <span className="self-center text-sm text-slate-500">
            Approve-এর আগে নিজের {methodLabel(r.method)}-এ transaction ID মিলিয়ে নিন।
          </span>
        </div>
      ) : (
        <p className="mt-2.5 text-sm font-medium text-slate-500">
          {MONEY_REQUEST_STATUS[r.status as MoneyRequest["status"]]} করেছেন {r.reviewedBy || "—"}
          {r.reviewedAt && ` · ${fmtDateTime(r.reviewedAt)}`}
          {r.receiptNo && ` · রশিদ ${r.receiptNo}`}
        </p>
      )}
    </div>
  );
}

function TicketCard({ ticket, boarder, onUpdate }: any) {
  const [status, setStatus] = useState<Ticket["status"]>(ticket.status);
  const [note, setNote] = useState(ticket.editorNote || "");
  return (
    <div className="card-lift relative overflow-hidden rounded-3xl border border-white/70 bg-white/95 p-5 pl-6 shadow-[0_12px_36px_-20px_rgba(8,47,73,0.35)] ring-1 ring-slate-900/[0.04] sm:p-6 sm:pl-7">
      <span aria-hidden className={`absolute inset-y-0 left-0 w-1.5 ${
        ticket.status === "resolved" ? "bg-gradient-to-b from-emerald-400 to-green-600"
        : ticket.status === "ongoing" ? "bg-gradient-to-b from-sky-400 to-blue-600"
        : "bg-gradient-to-b from-amber-400 to-orange-600"}`} />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <Avatar name={boarder?.name || "বর্ডার"} photo={boarder?.photo} size="sm" />
          <div>
            <b className="text-slate-900">{boarder?.name || "বর্ডার"} <span className="font-medium text-slate-500">({boarder?.code}) · {ticket.locationSnapshot || "—"}</span></b>
            <p className="text-sm font-medium text-slate-500">
              <span className="rounded-md bg-rose-50 px-1.5 py-0.5 font-bold text-rose-700 ring-1 ring-rose-100">{ticket.category}</span>
              {" "}· {fmtDateTime(ticket.createdAt)}
            </p>
          </div>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
          ticket.status === "resolved" ? "bg-emerald-100 text-emerald-800"
          : ticket.status === "ongoing" ? "bg-sky-100 text-sky-800"
          : "bg-amber-100 text-amber-800"}`}>
          {TICKET_STATUS[ticket.status as Ticket["status"]]}
        </span>
      </div>
      <p className="mt-2 whitespace-pre-wrap text-slate-700">{ticket.description}</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <Field label="অবস্থা">
          <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as Ticket["status"])}>
            <option value="pending">অপেক্ষমাণ</option>
            <option value="ongoing">চলমান</option>
            <option value="resolved">সমাধান হয়েছে</option>
          </select>
        </Field>
        <div className="min-w-[220px] flex-1">
          <Field label="অফিসের মন্তব্য">
            <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        <button className={btnPrimary} onClick={() => onUpdate(ticket, status, note)}>সংরক্ষণ করুন</button>
      </div>
    </div>
  );
}

/** Admin only: appoint/change/deactivate Admins and Moderators from
 *  inside the website (unlimited numbers of each). The database RPCs
 *  enforce the role check and the last-active-Admin guard; this UI only
 *  presents them. There is no public sign-up: the appointing Admin sets
 *  the new person's password here, the account is created for them, and
 *  the Admin hands over the email + password. Only people given an
 *  email + password can log in. Handover: the developer appoints the
 *  client as Admin this way, the client logs in and can then deactivate
 *  (remove) the developer from this same list. */
function AdminManagement({ myEmail, showToast, onAudit }: any) {
  const [editors, setEditors] = useState<EditorRecord[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<Actor>("Moderator");
  const [newPassword, setNewPassword] = useState("");
  // Per-row edits (name/role) before saving
  const [drafts, setDrafts] = useState<Record<string, { name: string; role: Actor }>>({});

  const reload = async () => {
    try {
      const rows = await listEditors();
      setEditors(rows);
      setLoadError("");
      setDrafts(Object.fromEntries(rows.map((r) => [r.email, { name: r.name, role: r.role }])));
    } catch {
      setLoadError("Admin/Moderator তালিকা আনা যায়নি। Internet সংযোগ দেখে আবার চেষ্টা করুন।");
    }
  };
  useEffect(() => { reload(); }, []);

  const errText = (e: any): string => {
    const m = String(e?.message || e || "");
    if (m.includes("last_admin"))
      return "শেষ সক্রিয় Admin-কে বন্ধ করা বা Moderator করা যাবে না — আগে আরেকজনকে Admin করুন।";
    if (m.includes("bad_email")) return "Email ঠিকমতো লিখুন।";
    if (m.includes("bad_name")) return "নতুন সদস্যের Name বসান — Name ছাড়া নিয়োগ হবে না।";
    if (m.includes("not_admin")) return "শুধু Admin নিয়োগ/ভূমিকা বদল/বন্ধ করতে পারবেন।";
    return "সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।";
  };

  const addAdmin = async () => {
    const email = newEmail.trim().toLowerCase();
    if (!newName.trim()) {
      showToast("নতুন সদস্যের Name বসান — Name ছাড়া নিয়োগ হবে না।"); return;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      showToast("নতুন সদস্যের email ঠিকমতো লিখুন।"); return;
    }
    if (newPassword.length < 6) {
      showToast("তাঁর জন্য কমপক্ষে ৬ অক্ষরের password বসান।"); return;
    }
    // Allowlist-এর সর্বশেষ তালিকা ধরে যাচাই — আগেই সদস্য থাকলে
    // এখানেই থামবে, তাঁর password কখনো বদলাবে না।
    let freshEditors: EditorRecord[];
    try {
      freshEditors = await listEditors();
      setEditors(freshEditors);
    } catch {
      showToast("Admin/Moderator তালিকা যাচাই করা যায়নি। Internet সংযোগ দেখে আবার চেষ্টা করুন। নিয়োগ হয়নি।");
      return;
    }
    if (freshEditors.some((r) => r.email.toLowerCase() === email)) {
      showToast("এই email আগেই তালিকায় আছে — উপরের তালিকা থেকে ভূমিকা বদল বা চালু/বন্ধ করুন। Password বদলাতে তিনি login পেজে “Password ভুলে গেছেন? Reset করুন” ব্যবহার করবেন।");
      return;
    }
    if (!confirm(`${email}-কে ${newRole} হিসেবে যোগ করবেন?\n\nAccount না থাকলে আপনার বসানো password দিয়েই account তৈরি হবে। আগেই account থাকলে password বদলাবে না — আগের password দিয়েই login হবে। Email আর password তাঁকে বুঝিয়ে দিতে হবে।`)) return;
    setBusy(true);
    // Account first, allowlist second: if the appointment then fails, the
    // account alone grants nothing and pressing Add again finishes
    // it (the retry reports the account already exists, password kept).
    let account: string;
    try {
      account = await createEditorAccount(email, newPassword);
    } catch (e: any) {
      const m = String(e?.message || e || "");
      const code = String(e?.code || "");
      showToast(
        code === "signup_disabled" || /signups? (are )?disabled|not allowed/i.test(m)
          ? "নতুন account তৈরি বন্ধ আছে — database-এর Authentication সেটিংসে “Allow new users to sign up” চালু করতে হবে। নিয়োগ হয়নি।"
          : code === "weak_password" || /password/i.test(m)
            ? "Password গ্রহণ হয়নি — আরেকটু লম্বা/শক্ত password দিয়ে আবার চেষ্টা করুন। নিয়োগ হয়নি।"
            : code.includes("rate_limit") || /rate limit|too many/i.test(m)
              ? "অল্প সময়ে অনেকবার চেষ্টা হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন। নিয়োগ হয়নি।"
              : "Account তৈরি করা যায়নি। Internet সংযোগ দেখে আবার চেষ্টা করুন। নিয়োগ হয়নি।"
      );
      setNewPassword("");
      setBusy(false);
      return;
    }
    // Account আগেই আছে কিন্তু allowlist-এ নেই (আগের চেষ্টায়
    // account তৈরি হয়ে নিয়োগ আটকে থাকতে পারে) — থামা নয়,
    // নিয়োগ শেষ করা হবে। Password বদলাবে না, আগেরটাই চলবে।
    try {
      await upsertEditor(email, newName.trim(), newRole);
    } catch (e) {
      showToast(`Account তৈরি হয়েছে, কিন্তু নিয়োগ সম্পন্ন হয়নি (${errText(e)}) আবার “Add” চাপলেই নিয়োগ শেষ হবে — password আগেরটাই থাকবে।`);
      setNewPassword("");
      setBusy(false);
      return;
    }
    onAudit(`নিয়োগ: ${newName.trim() || email} (${email}) — ${newRole}`, "", newRole);
    showToast(
      account === "created"
        ? `${newRole} নিয়োগ সম্পন্ন। এই email আর আপনার বসানো password দিয়ে তিনি এখনই login করতে পারবেন — দুটোই তাঁকে বুঝিয়ে দিন।`
        : account === "confirmation-needed"
          ? `${newRole} নিয়োগ সম্পন্ন। তাঁর email-এ confirmation link পাঠানো হয়েছে — link-এ চাপলেই আপনার বসানো password দিয়ে login করতে পারবেন। Email আর password তাঁকে বুঝিয়ে দিন।`
          : `${newRole} নিয়োগ সম্পন্ন। এই email-এ আগেই account ছিল, তাই password বদলায়নি — আগের password দিয়েই login হবে (ভুলে গেলে login পেজে “Password ভুলে গেছেন? Reset করুন”)।`
    );
    setNewName(""); setNewEmail(""); setNewPassword("");
    await reload();
    setBusy(false);
  };

  const saveRow = async (row: EditorRecord) => {
    const d = drafts[row.email] || { name: row.name, role: row.role };
    if (d.name.trim() === row.name && d.role === row.role) {
      showToast("কোনো বদল করা হয়নি।"); return;
    }
    if (!confirm(`${row.email}-এর ভূমিকা ${row.role} থেকে ${d.role} করবেন?`)) return;
    setBusy(true);
    try {
      await upsertEditor(row.email, d.name.trim(), d.role);
      onAudit(`ভূমিকা বদল: ${d.name.trim() || row.email} (${row.email})`,
        row.role, d.role);
      showToast("হালনাগাদ হয়েছে।");
      await reload();
    } catch (e) { showToast(errText(e)); }
    setBusy(false);
  };

  const toggleActive = async (row: EditorRecord) => {
    const next = !row.is_active;
    if (!confirm(next
      ? `${row.email}-কে আবার চালু করবেন? তিনি আবার login করে হিসাব দেখতে পারবেন।`
      : `${row.email}-কে বন্ধ করবেন? তিনি আর login করে হিসাব দেখতে পারবেন না।`)) return;
    setBusy(true);
    try {
      await setEditorActive(row.email, next);
      onAudit(`${row.role} ${next ? "চালু" : "বন্ধ"}: ${row.name || row.email} (${row.email})`,
        row.is_active ? "চালু" : "বন্ধ", next ? "চালু" : "বন্ধ");
      showToast(next ? `${row.role} চালু হয়েছে।` : `${row.role} বন্ধ করা হয়েছে।`);
      await reload();
    } catch (e) { showToast(errText(e)); }
    setBusy(false);
  };

  const roleBadge = (role: Actor) => role === "Admin"
    ? "bg-amber-50 text-amber-800 ring-amber-200"
    : "bg-teal-50 text-teal-800 ring-teal-100";

  return (
    <div className={cardCls}>
      <h2 className="mb-1 flex items-center gap-2.5 text-lg font-bold text-slate-900">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow"><Users size={18} /></span>
        অ্যাডমিন ব্যবস্থাপনা
        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 ring-1 ring-amber-200">শুধু Admin</span>
      </h2>
      <p className="mb-4 text-sm leading-relaxed text-slate-600">
        You set their login password (min. 6 characters).
        Share the email and password with them — they just log in.
      </p>

      {loadError && (
        <p className="mb-4 rounded-2xl bg-red-50 px-4 py-3 font-medium text-red-800 ring-1 ring-red-100">
          {loadError}{" "}
          <button className="font-bold underline" onClick={reload}>আবার চেষ্টা করুন</button>
        </p>
      )}
      {editors === null && !loadError && (
        <p className="mb-4 text-slate-600">Admin/Moderator তালিকা আনা হচ্ছে…</p>
      )}

      <div className="space-y-3">
        {(editors || []).map((row) => {
          const d = drafts[row.email] || { name: row.name, role: row.role };
          const isMe = myEmail && row.email.toLowerCase() === String(myEmail).toLowerCase();
          return (
            <div key={row.email}
              className={`rounded-2xl border p-4 ${row.is_active ? "border-slate-200 bg-slate-50/70" : "border-slate-200 bg-slate-100/80 opacity-75"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-slate-900">{row.name || row.email}</span>
                {isMe && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-800 ring-1 ring-violet-200">You</span>}
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${roleBadge(row.role)}`}>{row.role}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${row.is_active ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : "bg-red-50 text-red-700 ring-red-200"}`}>
                  {row.is_active ? "Active" : "Inactive"}
                </span>
              </div>
              <p className="mt-0.5 break-all text-sm text-slate-500">{row.email}</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
                <Field label="Name">
                  <input className={inputCls} value={d.name}
                    onChange={(e) => setDrafts({ ...drafts, [row.email]: { ...d, name: e.target.value } })} />
                </Field>
                <Field label="Role">
                  <select className={inputCls} value={d.role}
                    onChange={(e) => setDrafts({ ...drafts, [row.email]: { ...d, role: e.target.value as Actor } })}>
                    {ACTORS.map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                </Field>
                <button className={btnPrimary} disabled={busy} onClick={() => saveRow(row)}>
                  Save
                </button>
                <button className={row.is_active
                    ? "inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-red-500 to-rose-600 px-5 py-2.5 font-bold text-white shadow-lg shadow-red-500/25 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
                    : btnGhost}
                  disabled={busy} onClick={() => toggleActive(row)}>
                  {row.is_active ? "Deactivate" : "Activate"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-5 rounded-2xl border border-dashed border-teal-300 bg-teal-50/60 p-4">
        <h3 className="mb-3 font-bold text-slate-900">Admin যোগ করুন</h3>
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1.1fr_1.35fr_1.1fr_0.85fr_auto]">
          <Field label="Name" required>
            <input className={inputCls} value={newName} placeholder="Name"
              onChange={(e) => setNewName(e.target.value)} />
          </Field>
          <Field label="Email">
            <input className={inputCls} type="email" value={newEmail} placeholder="Email"
              onChange={(e) => setNewEmail(e.target.value)} />
          </Field>
          <Field label="Login Password">
            <input className={inputCls} type="password" autoComplete="new-password" value={newPassword}
              placeholder="Password"
              onChange={(e) => setNewPassword(e.target.value)} />
          </Field>
          <Field label="Role">
            <select className={inputCls} value={newRole}
              onChange={(e) => setNewRole(e.target.value as Actor)}>
              {ACTORS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </Field>
          <button className={`${btnAccent} px-5`} disabled={busy} onClick={addAdmin}>
            <Plus size={17} /> Add
          </button>
        </div>
      </div>
    </div>
  );
}

function SettingsView({ state, actor, onSave, onImport, onBackupDone, showToast, cloudMode, myEmail, onAudit }: any) {
  const [address, setAddress] = useState(state.settings.address);
  const [phone, setPhone] = useState(state.settings.phone);
  const [whatsapp, setWhatsapp] = useState(state.settings.whatsapp);
  const [totalSeats, setTotalSeats] = useState(state.settings.totalSeats ? String(state.settings.totalSeats) : "");
  const [pin, setPin] = useState("");
  // বর্তমান PIN-এর অঙ্ক PIN ঘরে watermark আকারে দেখানোর জন্য
  // (মালিকের নির্দেশ 2026-12-30: "PIN set করা আছে না বরং PINটাই
  // show করে")। Cloud-এ অঙ্ক editor-only RPC দিয়ে আলাদা আসে —
  // app_state-এ থাকে না, তাই backup/PDF/Admin Log-এ যাবে না।
  // পুরনো নিয়মে set করা PIN-এর অঙ্ক জানা নেই (null) — একবার
  // নতুন করে set করলেই তারপর থেকে দেখাবে।
  const [currentPin, setCurrentPin] = useState<string | null>(
    cloudMode ? null : (state.settings.pin || null));
  useEffect(() => {
    if (!cloudMode) { setCurrentPin(state.settings.pin || null); return; }
    let alive = true;
    fetchPortalPin()
      .then((v) => { if (alive) setCurrentPin(v); })
      .catch(() => { /* অঙ্ক না এলে status লেখাই থাকবে */ });
    return () => { alive = false; };
  }, [cloudMode, state.settings.pin]);
  const fileRef = useRef<HTMLInputElement>(null);
  // Import/merge-এ settings বদলালে form-ও sync হবে — পুরোনো মান
  // দিয়ে save করে নতুন মান overwrite করা যাবে না। নিজে টাইপ
  // করলে state.settings বদলায় না, তাই টাইপ করা লেখা মুছবে না।
  useEffect(() => {
    setAddress(state.settings.address);
    setPhone(state.settings.phone);
    setWhatsapp(state.settings.whatsapp);
    setTotalSeats(state.settings.totalSeats ? String(state.settings.totalSeats) : "");
  }, [state.settings.address, state.settings.phone,
      state.settings.whatsapp, state.settings.totalSeats]);

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(cloudMode ? stateForCloud(state) : state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `smart-bachelor-home-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    onBackupDone();
    showToast(cloudMode ? "ব্যাকআপ ফাইল ডাউনলোড হয়েছে। ফাইলটি নিরাপদ জায়গায় রাখুন।" : "ব্যাকআপ ফাইল ডাউনলোড হয়েছে। ফাইলটি নিরাপদ জায়গায় রাখুন — এতে PIN-সহ সব তথ্য আছে।");
  };

  const importBackup = (file: File) => {
    file.text().then((text) => {
      try {
        const migrated = migrateState(JSON.parse(text));
        if (!migrated) throw new Error("bad");
        // Cloud-এ PIN database-এ আলাদা থাকে, backup ফাইলে নয় —
        // ফিরিয়ে আনলেও PIN বদলাবে না, আগেরটাই থাকবে।
        const pinNote = cloudMode
          ? "\n\nমনে রাখুন: বর্ডার পোর্টালের PIN বদলাবে না — এখনকার PIN-ই থাকবে। PIN বদলাতে হলে সেটিংস থেকে আলাদা করে বদলাতে হবে।"
          : "\n\nমনে রাখুন: এই ব্রাউজারের হিসাবে PIN-ও backup ফাইল থেকেই ফিরে আসবে।";
        if (confirm(`ব্যাকআপ থেকে তথ্য ফিরিয়ে আনলে বর্তমান তথ্য বদলে যাবে।${pinNote}\n\nএগিয়ে যাবেন?`)) {
          onImport(migrated);
        }
      } catch { showToast("এই ফাইলটি সঠিক ব্যাকআপ নয়।"); }
    });
  };

  return (
    <div className="animate-rise space-y-3 sm:space-y-4">
      <PageTitle icon={SettingsIcon} title="সেটিংস" chip="from-violet-500 to-purple-600"
        sub="যোগাযোগ, PIN, ব্যাকআপ।" />

      <div className={cardCls}>
        <h2 className="mb-4 flex items-center gap-2.5 text-lg font-bold text-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow"><MapPin size={18} /></span>
          যোগাযোগের তথ্য
          <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-800 ring-1 ring-teal-100">পাবলিক পেজে দেখা যাবে</span>
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
          <Field label="ঠিকানা">
            <input className={inputCls} value={address} onChange={(e) => setAddress(e.target.value)} />
          </Field>
          <Field label="ফোন নম্বর">
            <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field label="WhatsApp নম্বর">
            <input className={inputCls} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
          </Field>
        </div>
        <div className="mt-3 grid gap-3 sm:mt-4 sm:grid-cols-2 sm:gap-4">
          <Field label="মোট সিট সংখ্যা (পুরো বাসা)">
            <input className={inputCls} inputMode="numeric" value={totalSeats}
              placeholder="যেমন: ৪০"
              onChange={(e) => setTotalSeats(e.target.value)} />
          </Field>
          <p className="self-end pb-2 text-sm leading-relaxed text-slate-600">
            {(() => {
              const total = Math.max(0, Math.floor(Number(totalSeats.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))) || 0));
              const active = state.boarders.filter((b: Boarder) => b.status === "active").length;
              return total > 0
                ? `খালি সিট auto হিসাব হবে: মোট ${bnNum(total)} − সক্রিয় বর্ডার ${bnNum(active)} = ${bnNum(Math.max(0, total - active))}টি।`
                : "মোট সিট বসালে খালি সিট auto হিসাব হয়ে পাবলিক পেজে দেখাবে।";
            })()}
          </p>
        </div>
        <button className={`${btnPrimary} mt-4`}
          onClick={() => {
            const total = Math.floor(Number(totalSeats.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))).trim()) || 0);
            if (total < 0 || (totalSeats.trim() && !/^[0-9০-৯]+$/.test(totalSeats.trim()))) {
              showToast("মোট সিট সংখ্যা ঠিকমতো লিখুন।"); return;
            }
            onSave({ address, phone, whatsapp, totalSeats: total }, "যোগাযোগের তথ্য ও মোট সিট হালনাগাদ");
          }}>
          সংরক্ষণ করুন
        </button>
      </div>

      <div className={cardCls}>
        <h2 className="mb-1 flex items-center gap-2.5 text-lg font-bold text-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow"><KeyRound size={18} /></span>
          বর্ডার পোর্টালের PIN
          {(state.settings.pin || state.settings.pinSet)
            ? <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800 ring-1 ring-emerald-200">PIN set করা আছে ✓</span>
            : <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-800 ring-1 ring-amber-200">PIN set করা নেই</span>}
        </h2>
        <p className="mb-4 text-sm text-slate-600">
          সব বর্ডার একই PIN দিয়ে নিজের হিসাব দেখবেন।
          {currentPin
            ? " বর্তমান PIN ঘরেই দেখা যাচ্ছে — নতুন করে set করার দরকার নেই। বদলালে আগের PIN আর চলবে না।"
            : (state.settings.pin || state.settings.pinSet)
              ? " PIN আগেই set করা আছে — নতুন করে set করার দরকার নেই। বদলালে আগের PIN আর চলবে না।"
              : " PIN set না করলে বর্ডাররা ঢুকতে পারবেন না।"}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <Field label={(state.settings.pin || state.settings.pinSet) ? "PIN বদলাতে চাইলে নতুন PIN" : "নতুন PIN"}>
            <input className={inputCls} type="password" inputMode="numeric" value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder={currentPin
                ? `বর্তমান PIN: ${currentPin}`
                : (state.settings.pin || state.settings.pinSet)
                  ? "PIN set করা আছে ✓"
                  : "PIN set করা নেই — ৪-৮ সংখ্যা বসান"} />
          </Field>
          <button className={btnPrimary} onClick={async () => {
            const cleanPin = enDigits(pin.trim());
            if (!/^\d{4,8}$/.test(cleanPin)) { showToast("PIN ৪ থেকে ৮টি সংখ্যার হতে হবে।"); return; }
            // PIN আগেই set থাকলে confirm ছাড়া বদলাবে না — আরেকজন
            // Admin এসে ভুল করে নতুন PIN বসিয়ে দিলে সব বর্ডারের
            // পুরোনো PIN অচল হয়ে যাবে (মালিকের নির্দেশ 2026-12-30)।
            if ((state.settings.pin || state.settings.pinSet)
              && !confirm("PIN আগেই set করা আছে। নতুন PIN বসালে আগের PIN বদলে যাবে, সব বর্ডারকে নতুন PIN জানাতে হবে। নিশ্চিত বদলাবেন?")) return;
            // Save ব্যর্থ হলে input-এর PIN মুছবে না — আবার চেষ্টা করা যাবে
            const ok = await onSave({ pin: cleanPin }, "বর্ডার পোর্টালের PIN বদলানো হয়েছে");
            if (ok !== false) { setPin(""); setCurrentPin(cleanPin); }
          }}>
            {(state.settings.pin || state.settings.pinSet) ? "PIN বদলান" : "PIN সেট করুন"}
          </button>
        </div>
        {cloudMode && !currentPin && (state.settings.pin || state.settings.pinSet) && (
          <p className="mt-2 text-xs text-slate-500">
            এখনকার PIN আগের নিয়মে set করা, তাই অঙ্ক দেখা যাচ্ছে না — একবার নতুন করে set করলেই তারপর থেকে PIN-এর অঙ্ক এই ঘরেই দেখাবে।
          </p>
        )}
      </div>

      {actor === "Admin" && (
        cloudMode ? (
          <AdminManagement myEmail={myEmail} showToast={showToast} onAudit={onAudit} />
        ) : (
          <div className={cardCls}>
            <h2 className="mb-1 flex items-center gap-2.5 text-lg font-bold text-slate-900">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow"><Users size={18} /></span>
              অ্যাডমিন ব্যবস্থাপনা
            </h2>
            <p className="text-sm leading-relaxed text-slate-600">
              Database চালু হলে এখান থেকে Admin/Moderator নিয়োগ করা যাবে।
            </p>
          </div>
        )
      )}

      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#07263d] via-[#0a4a56] to-[#0e7c6b] p-4 text-white shadow-[0_20px_48px_-22px_rgba(6,60,60,0.65)] sm:p-5">
        <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-40" />
        <span aria-hidden className="pointer-events-none absolute -right-14 -top-16 h-48 w-48 rounded-full bg-amber-400/25 blur-3xl" />
        <div className="relative">
        <h2 className="mb-1 flex items-center gap-2.5 text-lg font-bold">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 shadow ring-1 ring-white/30"><Download size={18} /></span>
          ব্যাকআপ
        </h2>
        <p className="mb-4 max-w-2xl text-sm leading-relaxed text-teal-50/95">
          {cloudMode
            ? "সপ্তাহে বা মাসে একবার ব্যাকআপ রাখুন। ফিরিয়ে আনলে হিসাব বদলাবে, PIN বদলাবে না।"
            : "সপ্তাহে একবার ব্যাকআপ রাখুন।"}
        </p>
        <div className="flex flex-wrap gap-2.5">
          <button className={btnAccent} onClick={exportBackup}>
            <Download size={17} /> ব্যাকআপ ডাউনলোড করুন
          </button>
          <button className="glass inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-[15px] font-bold text-white transition hover:bg-white/25 active:scale-[0.98]" onClick={() => fileRef.current?.click()}>
            ব্যাকআপ ফিরিয়ে আনুন
          </button>
          <input ref={fileRef} type="file" accept="application/json" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) importBackup(f); e.target.value = ""; }} />
        </div>
        </div>
      </div>
    </div>
  );
}


/** Cloud login: email/password (Supabase Auth). Role (Admin/Moderator)
 *  comes from the allowlist in the database, never from a button here.
 *  There is deliberately NO public sign-up: an Admin creates each new
 *  Admin/Moderator's account (with the password) from Settings →
 *  অ্যাডমিন ব্যবস্থাপনা and hands over the email + password. Only people
 *  given an email + password can log in. */
function EditorLoginForm({ authChecked, cloudError, showToast }: any) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const signIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase().auth.signInWithPassword({
      email: email.trim(), password,
    });
    setBusy(false);
    if (error) {
      showToast("Email বা password ঠিক হয়নি। আবার চেষ্টা করুন।");
    }
  };

  const resetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) {
      showToast("ঠিক email লিখুন।"); return;
    }
    setBusy(true);
    const { error } = await supabase().auth.resetPasswordForEmail(clean, {
      redirectTo: window.location.origin + window.location.pathname,
    });
    setBusy(false);
    if (error && /rate|limit|too many/i.test(error.message)) {
      showToast("অনেকবার চেষ্টা হয়েছে — কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।");
      return;
    }
    // নিরাপদ বার্তা: email তালিকায় আছে কিনা জানানো হয় না।
    setResetSent(true);
  };

  return (
    <div className="animate-rise overflow-hidden rounded-[28px] border border-white/70 bg-white/95 shadow-[0_24px_56px_-22px_rgba(8,47,73,0.45)] ring-1 ring-slate-900/[0.04]">
      <div className="relative overflow-hidden bg-gradient-to-br from-[#07263d] via-[#0a4a56] to-[#0e7c6b] px-5 py-4 text-white sm:px-6">
        <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-50" />
        <span aria-hidden className="pointer-events-none absolute -right-10 -top-14 h-40 w-40 rounded-full bg-amber-400/30 blur-3xl" />
        <div className="relative flex items-center gap-3.5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-xl shadow-orange-600/40 ring-2 ring-white/30">
            <KeyRound size={24} />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-bold leading-tight">{resetMode ? "Password reset করুন" : "অ্যাডমিন লগইন"}</h1>
            <p className="mt-0.5 text-[13px] leading-snug text-teal-50/95">
              {resetMode ? "আপনার email-এ নতুন password বসানোর link যাবে।" : "Email ও password দিয়ে ঢুকুন।"}
            </p>
          </div>
        </div>
      </div>
      {resetMode ? (
        <form className="space-y-3 p-5" onSubmit={resetPassword}>
          {resetSent ? (
            <p className="rounded-2xl bg-emerald-50 px-4 py-3 font-medium leading-relaxed text-emerald-900 ring-1 ring-emerald-100">
              এই email-এ account থাকলে password বদলানোর link পাঠানো হয়েছে।
              Email-এর inbox দেখুন, না পেলে Spam/Junk folder-ও দেখুন।
              Link-এ চাপ দিলে এই website-এই নতুন password বসানোর screen আসবে।
            </p>
          ) : (
            <p className="text-sm leading-relaxed text-slate-600">
              যে email দিয়ে login করেন সেটা লিখুন — ওই email-এ নতুন
              password বসানোর link পাঠানো হবে।
            </p>
          )}
          <label className="block">
            <span className={labelClsCompact}>Email</span>
            <input className={inputClsCompact} type="email" autoComplete="email" required
              value={email} onChange={(e) => { setEmail(e.target.value); setResetSent(false); }}
              placeholder="আপনার email" />
          </label>
          <button type="submit" disabled={busy}
            className={`${btnPrimary} min-h-[44px] w-full text-[15px]`}>
            {busy ? "পাঠানো হচ্ছে…" : resetSent ? "আবার link পাঠান" : "Reset link পাঠান"} <ArrowRight size={17} />
          </button>
          <button type="button" onClick={() => { setResetMode(false); setResetSent(false); }}
            className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-4 py-2 font-bold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98]">
            লগইনে ফিরুন
          </button>
        </form>
      ) : (
      <form className="space-y-3 p-5" onSubmit={signIn}>
        {cloudError && (
          <p className="rounded-2xl bg-red-50 px-4 py-3 font-medium text-red-800 ring-1 ring-red-100">
            {cloudError}
          </p>
        )}
        <label className="block">
          <span className={labelClsCompact}>Email</span>
          <input className={inputClsCompact} type="email" autoComplete="email" required
            value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="আপনার email" />
        </label>
        <label className="block">
          <span className={labelClsCompact}>Password</span>
          <input className={inputClsCompact} type="password" autoComplete="current-password" required
            value={password} onChange={(e) => setPassword(e.target.value)}
            placeholder="আপনার password" />
        </label>
        <button type="submit" disabled={busy || !authChecked}
          className={`${btnPrimary} min-h-[44px] w-full text-[15px]`}>
          {busy ? "অপেক্ষা করুন…" : "লগইন করুন"} <ArrowRight size={17} />
        </button>
        <button type="button" onClick={() => setResetMode(true)}
          className="min-h-[48px] w-full rounded-xl border-2 border-teal-700/30 bg-teal-50 px-4 py-2.5 text-[15px] font-bold text-teal-900 transition hover:bg-teal-100 active:scale-[0.98]">
          Password ভুলে গেছেন? Reset করুন
        </button>
        <p className="text-center text-[13px] leading-relaxed text-slate-500">
          শুধু Admin-এর দেওয়া email ও password দিয়েই ঢোকা যাবে।
        </p>
      </form>
      )}
    </div>
  );
}

/** Set a new password after arriving from a reset/invite email link.
 *  The link itself signs the person in; this form only replaces the
 *  password, then the normal panel opens. */
function SetPasswordForm({ showToast, onDone }: any) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [linkOk, setLinkOk] = useState<boolean | null>(null);
  useEffect(() => {
    supabase().auth.getSession().then(({ data }) => setLinkOk(Boolean(data.session)));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      showToast("Password কমপক্ষে ৬ অক্ষর দিন।"); return;
    }
    if (password !== again) {
      showToast("দুইবারের password মেলেনি। আবার লিখুন।"); return;
    }
    setBusy(true);
    const { error } = await supabase().auth.updateUser({ password });
    setBusy(false);
    if (error) {
      showToast("Password বসানো যায়নি — link-এর মেয়াদ শেষ হয়ে থাকতে পারে। Login পেজে “Password ভুলে গেছেন? Reset করুন” থেকে নতুন link নিন।");
      return;
    }
    showToast("নতুন password বসানো হয়েছে। এখন থেকে এই password দিয়েই login করবেন।");
    onDone();
  };

  return (
    <div className="animate-rise overflow-hidden rounded-[28px] border border-white/70 bg-white/95 shadow-[0_24px_56px_-22px_rgba(8,47,73,0.45)] ring-1 ring-slate-900/[0.04]">
      <div className="relative overflow-hidden bg-gradient-to-br from-[#07263d] via-[#0a4a56] to-[#0e7c6b] px-5 py-4 text-white sm:px-6">
        <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-50" />
        <span aria-hidden className="pointer-events-none absolute -right-10 -top-14 h-40 w-40 rounded-full bg-amber-400/30 blur-3xl" />
        <div className="relative flex items-center gap-3.5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-xl shadow-orange-600/40 ring-2 ring-white/30">
            <KeyRound size={24} />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-bold leading-tight">নতুন password বসান</h1>
            <p className="mt-0.5 text-[13px] leading-snug text-teal-50/95">
              নিজের পছন্দের password বসান।
            </p>
          </div>
        </div>
      </div>
      {linkOk === false ? (
        <div className="space-y-3 p-5">
          <p className="rounded-2xl bg-red-50 px-4 py-3 font-medium leading-relaxed text-red-800 ring-1 ring-red-100">
            এই link-এর মেয়াদ শেষ হয়ে গেছে বা link-টা আগেই ব্যবহার হয়েছে।
            নতুন link নিতে login page-এ “Password ভুলে গেছেন? Reset করুন”
            থেকে আবার email দিন।
          </p>
          <button type="button" onClick={onDone}
            className={`${btnPrimary} min-h-[44px] w-full text-[15px]`}>
            Login page-এ যান <ArrowRight size={17} />
          </button>
        </div>
      ) : (
      <form className="space-y-3 p-5" onSubmit={submit}>
        <label className="block">
          <span className={labelClsCompact}>নতুন Password (কমপক্ষে ৬ অক্ষর)</span>
          <input className={inputClsCompact} type="password" autoComplete="new-password" required
            value={password} onChange={(e) => setPassword(e.target.value)}
            placeholder="নতুন password" />
        </label>
        <label className="block">
          <span className={labelClsCompact}>আবার লিখুন</span>
          <input className={inputClsCompact} type="password" autoComplete="new-password" required
            value={again} onChange={(e) => setAgain(e.target.value)}
            placeholder="একই password আবার" />
        </label>
        <button type="submit" disabled={busy}
          className={`${btnPrimary} min-h-[44px] w-full text-[15px]`}>
          {busy ? "অপেক্ষা করুন…" : "Password বসান"} <ArrowRight size={17} />
        </button>
      </form>
      )}
    </div>
  );
}

/** Guideline — two separate books:
 *  - Public book (before login): general intro + boarder usage only.
 *    No Admin/Moderator working details appear here, so boarders
 *    never see how the office side is run.
 *  - Admin book (inside login, "গাইডলাইন" tab): full Admin/Moderator
 *    usage, category by category.
 *  Both are usage instructions only — no password/PIN values. */
type GuideCategory = {
  icon: typeof Crown;
  title: string;
  tile: string;
  intro?: string;
  items: { heading: string; steps: string[] }[];
};

function GuideBookView({ title, subtitle, categories, footer }: {
  title: string;
  subtitle: string;
  categories: GuideCategory[];
  footer?: ReactNode;
}) {
  return (
    <div className="animate-rise space-y-3 sm:space-y-4">
      <div className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#07263d] via-[#0a4a56] to-[#0e7c6b] px-4 py-4 text-white shadow-[0_24px_52px_-22px_rgba(6,60,60,0.65)] sm:rounded-[28px] sm:px-7 sm:py-6">
        <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-40" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-xl shadow-orange-600/40 ring-2 ring-white/30">
              <BookOpen size={24} />
            </span>
            <div>
              <h1 className="text-xl font-bold leading-tight sm:text-2xl">{title}</h1>
              <p className="mt-0.5 text-sm text-teal-50/95">{subtitle}</p>
            </div>
          </div>
          <button className="glass no-print inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 py-2 font-bold transition hover:bg-white/25 active:scale-[0.97]"
            onClick={() => window.print()}>
            <Printer size={16} /> Print করুন
          </button>
        </div>
      </div>

      {categories.map((c) => (
        <section key={c.title} className={cardCls}>
          <h2 className="flex items-center gap-2.5 text-lg font-bold text-slate-900">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${c.tile} text-white shadow`}>
              <c.icon size={18} />
            </span>
            {c.title}
          </h2>
          {c.intro && <p className="mt-2 leading-relaxed text-slate-600">{c.intro}</p>}
          <div className="mt-3 space-y-3 sm:mt-4 sm:space-y-4">
            {c.items.map((item) => (
              <div key={item.heading}>
                <h3 className="mb-2 font-bold text-teal-900">{item.heading}</h3>
                <ol className="space-y-2">
                  {item.steps.map((s, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-[13px] font-bold text-teal-800 ring-1 ring-teal-100">
                        {bnNum(i + 1)}
                      </span>
                      <span className="leading-relaxed text-slate-700">{s}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </section>
      ))}

      {footer}
    </div>
  );
}

/** Public guideline book: shown before login. Boarder usage only. */
function GuidelineBook({ onPortal, onEditor }: { onPortal: () => void; onEditor: () => void }) {
  const categories: GuideCategory[] = [
    {
      icon: Home, title: "পরিচিতি", tile: "from-teal-500 to-emerald-600",
      intro: "স্মার্ট ব্যাচেলর হোমের website থেকে বাসার সাধারণ তথ্য জানা যায়, আর বর্ডাররা নিজের হিসাব নিজেই দেখতে পারেন।",
      items: [
        {
          heading: "প্রথম পেজে যা পাবেন",
          steps: [
            "বাসার সুবিধাগুলো — থাকা, ডাইনিং আর ওয়াইফাইয়ের তথ্য প্রথম পেজেই সাজানো আছে।",
            "খালি সিট: মোট সিট সংখ্যা বসানো থাকলে কয়টা সিট খালি আছে তা প্রথম পেজে দেখা যাবে; সিট খালি না থাকলে তাও লেখা থাকবে। মোট সিট বসানো না থাকলে সংখ্যা দেখাবে না — খালি সিট আছে কিনা জানতে যোগাযোগ করতে বলা হবে।",
            "যোগাযোগ: ঠিকানা, ফোন নম্বর আর WhatsApp বাটন থাকলে সেখান থেকে সরাসরি কল বা মেসেজ করা যাবে।",
            "এই গাইডলাইন বুক login ছাড়াই পড়া যাবে, দরকার হলে ওপরের “Print করুন” বাটনে ছাপিয়েও রাখা যাবে।",
            "Android/mobile-এ ওপরের ডানদিকের তিন দাগের (☰) বাটনে চাপ দিলে মেনু খুলবে — প্রথম পেজ, বর্ডার পোর্টাল, অ্যাডমিন লগইন আর গাইডলাইন বুক, সব ওখান থেকেই যাওয়া যাবে।",
          ],
        },
      ],
    },
    {
      icon: KeyRound, title: "বর্ডার পোর্টালে ঢোকা", tile: "from-sky-500 to-blue-600",
      intro: "প্রত্যেক বর্ডারের নিজের হিসাব দেখার জায়গা হলো বর্ডার পোর্টাল। ঢুকতে লাগবে নিজের username আর সবার common PIN।",
      items: [
        {
          heading: "Username কীভাবে তৈরি হয়",
          steps: [
            "Username তৈরি হয় নামের শেষ অংশ + ফ্ল্যাট নম্বর + রুম মিলিয়ে।",
            "যেমন রহিম উদ্দিন, ফ্ল্যাট 603, রুম B হলে username হবে উদ্দিন603B।",
            "ইংরেজি নামেও একই নিয়ম — Rahim Uddin হলে Uddin603B। নামের শেষ অংশ সংখ্যা হলে username-ও সংখ্যা দিয়েই শুরু হতে পারে।",
            "একই username দুজনের হয়ে গেলে পরের জনের username-এর শেষে ইংরেজি সংখ্যা 2, 3 এভাবে বসে (যেমন উদ্দিন603B2)। নিজের username ঠিক কোনটা, তা অফিস থেকে জেনে নিন।",
            "লেখার সময় বড়-ছোট হাতের অক্ষর, মাঝখানের ফাঁকা জায়গা আর বাংলা সংখ্যা নিয়ে চিন্তা নেই — যেভাবেই লিখুন, মিলিয়ে নেওয়া হবে।",
          ],
        },
        {
          heading: "নতুন বর্ডার হলে “স্মার্ট হোমে যোগ দিন”",
          steps: [
            "প্রথম পেজ থেকে “বর্ডার পোর্টাল”-এ ঢুকুন — পোর্টালের ভিতরে, login-এর নিচেই “স্মার্ট হোমে যোগ দিন” বাটন আছে, ওখানে চাপুন।",
            "নিজের সব তথ্য পূরণ করুন — নাম, WhatsApp নম্বর, Facebook link, NID, ফ্ল্যাট, রুম, ভাড়া, যোগদানের তারিখ, জরুরি যোগাযোগ (অভিভাবকের নাম ও মোবাইল নম্বর), জামানত আর মন্তব্য। সব ঘরে আসল তথ্য দিতে হবে — কোনো ঘর skip করা যাবে না, - বা + দিলে চলবে না। শুধু ছবি ঐচ্ছিক, চাইলে দিতে পারবেন, না দিলেও চলবে। WhatsApp নম্বরটা ঠিকমতো বসাবেন — ওই নম্বরেই login-এর তথ্য যাবে।",
            "“স্মার্ট হোমে যোগ দিন” চাপলেই request অফিসের কাছে পৌঁছে যাবে।",
            "অফিস যাচাই করে approve করলে আপনার WhatsApp নম্বরে বর্ডার পোর্টালের User ID আর login PIN পাঠানো হবে — ওই User ID ও PIN দিয়েই পোর্টালে ঢুকবেন।",
            "একই NID বা WhatsApp নম্বরে দুইবার registration করা যাবে না। তথ্য ভুল দিয়ে থাকলে অফিসে যোগাযোগ করুন। তবে আগে বর্ডার থেকে চলে গিয়ে থাকলে (বিদায়ী) আবার নতুন করে registration করা যাবে।",
          ],
        },
        {
          heading: "PIN দিয়ে ঢোকা",
          steps: [
            "প্রথম পেজ থেকে “বর্ডার পোর্টাল” বাটনে যান।",
            "নিজের username আর অফিস থেকে দেওয়া common PIN বসিয়ে “আমার হিসাব দেখুন” চাপুন।",
            "PIN সবার জন্য একটাই — অফিস থেকে জেনে নিন, বাইরের কাউকে জানাবেন না।",
            "Username বা PIN ভুল হলে একই বার্তা আসবে। বারবার ভুল চেষ্টা করলে নিরাপত্তার জন্য কিছুক্ষণ ঢোকা বন্ধ থাকবে — তখন একটু পরে আবার চেষ্টা করুন।",
            "কাজ শেষ হলে ওপরের “লগআউট” বাটনে বেরিয়ে যান, বিশেষ করে অন্যের phone বা computer ব্যবহার করলে।",
          ],
        },
      ],
    },
    {
      icon: ClipboardList, title: "নিজের হিসাব দেখা", tile: "from-amber-500 to-orange-600",
      intro: "পোর্টালে ঢুকলেই নিজের হিসাব সাজানো অবস্থায় পাবেন। শুধু নিজের হিসাবই দেখা যাবে, অন্য কারো নয়।",
      items: [
        {
          heading: "এই মাসের হিসাব",
          steps: [
            "ওপরে মোট কত টাকা পরিশোধ করেছেন আর বর্তমান বকেয়া কত, তা বড় করে দেখা যাবে।",
            "“এই মাসের হিসাব”-এ প্রতিটি খাত আলাদা করে থাকবে — পূর্বের বকেয়া, রানিং মাসের ভাড়া, ওয়াইফাই বিল আর ডাইনিং চার্জ।",
            "ডাইনিং চার্জের পাশে হিসাবটাও লেখা থাকবে — মিল সংখ্যা × মিল রেট, যাতে অঙ্কটা কোথা থেকে এলো বোঝা যায়।",
            "শেষে থাকবে বাকি আছে কত, নাকি অগ্রিম জমা আছে। বকেয়া থাকলে জমা দেওয়ার শেষ তারিখ থাকলে তাও দেখা যাবে।",
          ],
        },
        {
          heading: "আগের মাস ও পরিশোধের তালিকা",
          steps: [
            "“মাসে মাসে হিসাব”-এ আগের সব মাসের হিসাব একে একে দেখা যাবে।",
            "“আমার পরিশোধের তালিকা”-য় কবে, কত টাকা, কোন মাধ্যমে দিয়েছেন তা থাকবে — সঙ্গে রশিদ নম্বর আর কে টাকা গ্রহণ করেছেন তাঁর নাম।",
            "কিস্তিতে টাকা দিলে প্রতিটি কিস্তি আলাদা সারিতে দেখা যাবে।",
            "কোনো অঙ্ক ভুল মনে হলে রশিদ নম্বরসহ অফিসে জানান, যাচাই করে ঠিক করে দেওয়া হবে।",
          ],
        },
      ],
    },
    {
      icon: Bell, title: "নোটিশ ও চিঠি বক্স", tile: "from-rose-500 to-red-600",
      items: [
        {
          heading: "নোটিশ দেখা",
          steps: [
            "অফিস থেকে কোনো ঘোষণা দিলে তা পোর্টালের “নোটিশ” অংশে দেখা যাবে — যেমন ভাড়া দেওয়ার শেষ তারিখ বা পানির লাইনের কাজের খবর।",
            "মাঝে মাঝে পোর্টালে ঢুকে নোটিশ আছে কিনা দেখে নিন।",
          ],
        },
        {
          heading: "মিল বন্ধ / চালু (দুপুর / রাত)",
          steps: [
            "মিল auto চালু থাকে — প্রতিদিন দুপুর + রাত নিজে থেকে হিসাবে জমে, প্রতিদিন মিল দিতে হবে না।",
            "যেদিন খাবেন না, পোর্টালে ঢুকে “মিল — দুপুর / রাত” অংশে সেই তারিখ বেছে নিন — আজকের তারিখই প্রথমে থাকবে, সামনের তারিখে আগাম বন্ধও করা যাবে।",
            "“দুপুরের মিল” বা “রাতের মিল” বাটনে চাপ দিলেই ওই বেলার মিল বন্ধ হয়ে যাবে; দুপুর single, রাত single, বা দুটোই বন্ধ করা যাবে। আবার চালু করতে একই বাটনে আবার চাপুন। সামনে যেসব মিল বন্ধ করা আছে তার তালিকাও ওই অংশেই দেখা যাবে।",
            "বিগত তারিখের মিল বদলানো যায় না — ভুল থাকলে অফিসে জানান। ডাইনিং চার্জ = মিল সংখ্যা × মিল রেট। ওই অংশেই চলতি মাসে হিসাবে মোট কয় মিল আর পোর্টাল থেকে কয় মিল, দুটোই দেখা যাবে, সঙ্গে দিন অনুযায়ী তালিকা। হিসাবের মোট অফিস থেকে হাতে ঠিক করা থাকলে পোর্টালের মোটের সঙ্গে অমিল হতে পারে — চার্জ হিসাবের মোট দিয়েই হবে, অমিল থাকলে অফিসে জানান।",
            "ডাইনিং বন্ধ থাকলে বা ওই মাসের হিসাব লক হয়ে গেলে মিল বন্ধ/চালু করা যাবে না — কারণটা ওই অংশেই লেখা থাকবে, তখন অফিসে যোগাযোগ করুন।",
          ],
        },
        {
          heading: "Send Money Request — বিকাশ/নগদে টাকা পাঠানো",
          steps: [
            "আগে অফিসের বিকাশ/নগদ নম্বরে টাকা পাঠান, তারপর পোর্টালে ঢুকে “Send Money Request” অংশে যান।",
            "টাকার পরিমাণ, মাধ্যম (বিকাশ বা নগদ), transaction ID আর যে নম্বর থেকে পাঠিয়েছেন সেই নম্বর বসান (পাঠানো নম্বর বাংলা সংখ্যায় লিখলেও চলবে)। Transaction ID বিকাশ/নগদের confirmation message-এ পাবেন। চাইলে ছোট মন্তব্যও লিখতে পারবেন (যেমন এই মাসের ভাড়া)।",
            "“Send Money Request পাঠান” চাপলেই Admin-দের কাছে খবর পৌঁছে যাবে।",
            "Admin transaction ID মিলিয়ে approve করলেই টাকাটা আপনার হিসাবে যোগ হবে ও রশিদ তৈরি হবে — পোর্টালের পরিশোধের তালিকায় তা দেখা যাবে।",
            "নিজের পাঠানো request-এর অবস্থা ওই অংশেই দেখা যাবে — অপেক্ষমাণ, অনুমোদিত নাকি বাতিল।",
            "একই transaction ID দিয়ে দুইবার request পাঠানো যাবে না। ভুল ID দিয়ে পাঠিয়ে থাকলে অফিসে জানান — বাতিল হলে ঠিক ID দিয়ে আবার পাঠাতে পারবেন।",
          ],
        },
        {
          heading: "অভিযোগ / অনুরোধ পাঠানো",
          steps: [
            "পোর্টালের নিচে “চিঠি বক্স” অংশে যান।",
            "বিষয় বেছে নিন — রক্ষণাবেক্ষণ, ওয়াইফাই, ডাইনিং বা অন্যান্য।",
            "সমস্যাটা বিস্তারিত লিখে “পাঠান” চাপুন।",
            "পাঠানো অভিযোগের অবস্থা ওখানেই দেখা যাবে — অপেক্ষমাণ, চলমান নাকি সমাধান হয়েছে। অফিস থেকে মন্তব্য দিলে তাও দেখা যাবে।",
          ],
        },
      ],
    },
    {
      icon: CheckCircle2, title: "সাধারণ নিয়ম ও সাহায্য", tile: "from-violet-500 to-purple-600",
      items: [
        {
          heading: "মনে রাখুন",
          steps: [
            "পোর্টালে শুধু নিজের হিসাবই দেখা যায় — অন্য বর্ডারের হিসাব দেখার কোনো উপায় নেই।",
            "হিসাবের তথ্য অফিস থেকে হালনাগাদ করা হয়; টাকা দেওয়ার পর সঙ্গে সঙ্গে না দেখালে একটু পরে আবার দেখুন।",
            "Username বা PIN ভুলে গেলে অফিসে যোগাযোগ করুন।",
            "সিট, ভাড়া বা অন্য যেকোনো তথ্যের জন্য প্রথম পেজের ফোন/WhatsApp-এ যোগাযোগ করুন।",
          ],
        },
      ],
    },
  ];
  return (
    <GuideBookView
      title="গাইডলাইন বুক"
      subtitle="বর্ডারদের ব্যবহারবিধি — category অনুযায়ী, ধাপে ধাপে।"
      categories={categories}
      footer={(
        <div className="no-print flex flex-wrap gap-3">
          <button className={`${btnAccent} flex-1`} onClick={onPortal}>
            <UserRound size={17} /> বর্ডার পোর্টাল
          </button>
          <button className={`${btnPrimary} flex-1`} onClick={onEditor}>
            <KeyRound size={17} /> অ্যাডমিন লগইন
          </button>
        </div>
      )}
    />
  );
}

/** Admin guideline book: only inside login ("গাইডলাইন" tab), so
 *  boarders never see how the office side is run. */
function AdminGuideline() {
  const categories: GuideCategory[] = [
    {
      icon: Crown, title: "লগইন ও ভূমিকা", tile: "from-amber-500 to-orange-600",
      intro: "দুই ধরনের ব্যবহারকারী আছেন — Admin আর Moderator। দুজনেই হিসাবের সব নিয়মিত কাজ করতে পারেন; পার্থক্য শুধু লোক নিয়োগে।",
      items: [
        {
          heading: "লগইন করা",
          steps: [
            "প্রথম পেজ থেকে “অ্যাডমিন লগইন”-এ যান।",
            "Admin-এর দেওয়া email ও password বসিয়ে ঢুকুন। Login page থেকে নতুন account খোলা যায় না — যাঁকে email ও password দেওয়া হয়েছে, শুধু তিনিই ঢুকতে পারবেন।",
            "Password ভুলে গেলে login page-এর বড় “Password ভুলে গেছেন? Reset করুন” বাটনে চাপ দিয়ে email লিখে “Reset link পাঠান” করুন। Email-এ (না পেলে Spam/Junk folder-এ) আসা link-এ চাপ দিলে এই website-এই নতুন password বসানোর screen আসবে — সেখানে নতুন password বসালেই হবে। Link-এর মেয়াদ শেষ হলে একইভাবে নতুন link নিন।",
            "ঢোকার পর ওপরে নিজের নাম ও ভূমিকা দেখা যাবে। যেই page-এ আছেন সেখান থেকে refresh করলে সেই page-এই থাকবেন — প্রথম page-এ ফিরে যাবেন না। কাজ শেষে “লগআউট” করে বেরিয়ে যান — logout করলেই এই browser থেকে হিসাব মুছে যাবে, অন্যের device-এ হিসাব রয়ে যাবে না। আসল হিসাব online-এই থাকে, পরের login-এ সেখান থেকে আসবে।",
          ],
        },
        {
          heading: "Android/mobile-এ মেনু (তিন দাগ ☰)",
          steps: [
            "Phone-এ ওপরের tab bar থাকবে না — তার বদলে ওপরের ডানদিকের তিন দাগের (☰) বাটনে চাপ দিলে পাশ থেকে মেনু খুলবে। সব page (বর্ডার তালিকা, ফ্ল্যাট/রুম, মাসিক হিসাব, মিল লিস্ট, খরচ, নোটিশ, চিঠি বক্স, Admin Log, সেটিংস, গাইডলাইন) ওই মেনুতেই থাকবে, চিঠি বক্সে অপেক্ষমাণ চিঠির সংখ্যাও ওখানে দেখা যাবে।",
            "দৈনন্দিন কাজের জন্য নিচে bottom navigation থাকবে — বর্ডার, হিসাব, মিল, চিঠি বক্স আর মেনু। এক চাপেই ওই page-এ যাওয়া যাবে, scroll করে ওপরে উঠতে হবে না।",
            "মেনুর ওপরে নিজের নাম, ভূমিকা আর “অনলাইনে সংরক্ষিত” অবস্থা দেখা যাবে; মেনুর নিচে লগআউট বাটন। বর্তমান page-এর নাম আর সংরক্ষণের অবস্থা page-এর ওপরের ছোট বারেও থাকবে।",
            "Laptop/computer-এ আগের মতোই ওপরে সব tab এক সারিতে থাকবে — সেখানে কোনো বদল নেই।",
          ],
        },
        {
          heading: "Admin ও Moderator-এর পার্থক্য",
          steps: [
            "Admin: হিসাবের সব কাজ + Admin/Moderator নিয়োগ, ভূমিকা বদল, বন্ধ/চালু করা।",
            "Moderator: বর্ডার যোগ, মাসিক হিসাব, আদায়, রশিদ, নোটিশ, চিঠি বক্স, PDF, backup — সব নিয়মিত কাজ পারবেন। শুধু লোক নিয়োগ আর বাদ দেওয়া পারবেন না।",
            "শেষ সক্রিয় Admin-কে বন্ধ বা Moderator করা যায় না — যাতে হিসাব কখনো মালিকহীন না হয়।",
          ],
        },
      ],
    },
    {
      icon: Users, title: "বর্ডার ব্যবস্থাপনা", tile: "from-teal-500 to-emerald-600",
      intro: "বর্ডার যোগ করলেই তালিকা, ফ্ল্যাট/রুমের সাজ আর পোর্টালের username — সব নিজে থেকে তৈরি হয়ে যায়।",
      items: [
        {
          heading: "বর্ডার যোগ করা",
          steps: [
            "“বর্ডার তালিকা” page থেকে “বর্ডার যোগ করুন” চাপুন।",
            "বর্ডারের ছবি দিতে চাইলে ব্যক্তিগত তথ্যের ওপরে “ছবি বেছে নিন” চেপে phone/laptop থেকে ছবি বেছে নিন — ছবি নিজে থেকে ছোট করে রাখা হয় (হিসাব ভারী হয় না), তালিকার কার্ডে, বিস্তারিত page-এ আর বর্ডারের নিজের পোর্টালে গোল আকারে দেখা যাবে। ছবি ঐচ্ছিক — না দিলে নামের প্রথম অক্ষর দেখাবে। পরে “তথ্য বদলান” থেকে ছবি বদলানো বা মোছা যাবে।",
            "নাম, WhatsApp নম্বর, Facebook link, NID নম্বর, জরুরি যোগাযোগ, যোগদানের তারিখ বসান। NID নম্বরটা রেখে দেওয়া হয়, যাতে পরে দরকার হলে লোকটাকে ধরা যায় — তা বর্ডারের বিস্তারিত page-এ দেখা যাবে।",
            "সব ঘর পূরণ করা বাধ্যতামূলক (*) — কোনো ঘর খালি রেখে save করতে চাইলে save হবে না, খালি ঘর লাল দেখাবে। লেখার ঘরে (নাম, মোবাইল, Facebook, NID, ফ্ল্যাট, রুম, জরুরি যোগাযোগ, মন্তব্য) তথ্য না থাকলে যেকোনো একটা চিহ্ন (যেমন - বা +) দিয়ে skip করা যাবে; কিন্তু ভাড়া ও জামানত সংখ্যার ঘর বলে ওখানে চিহ্ন চলবে না — না থাকলে ০ বসাতে হবে, আর যোগদানের তারিখের ঘরে আসল তারিখই বসাতে হবে। তথ্য বদলানোর সময়ও একই নিয়ম — পুরনো খালি ঘর থাকলে save-এর আগে পূরণ বা চিহ্ন দিতে হবে। ফ্ল্যাট নম্বর বাংলা সংখ্যায় লিখলেও ইংরেজি সংখ্যায় সংরক্ষণ হবে।",
            "ফ্ল্যাট নম্বর (যেমন 603) আর রুম (A/B/C) বসান — তলা ফ্ল্যাট নম্বর থেকেই বোঝা যাবে, তালিকা তলা → ফ্ল্যাট → রুম অনুযায়ী নিজে সাজিয়ে যাবে।",
            "তাঁর নিজের ভাড়া বসান — একই রুমে থাকলেও প্রত্যেকের ভাড়া আলাদা হতে পারে।",
            "ওয়াইফাই ও ডাইনিং চালু থাকবে কিনা ঠিক করুন, জামানত থাকলে বসান, তারপর save করুন।",
            "Save হলেই তাঁর username তৈরি হবে — নামের শেষ অংশ + ফ্ল্যাট + রুম (যেমন উদ্দিন603B)। তালিকায় নামের নিচে আর বর্ডারের বিস্তারিত page-এ username দেখা যাবে, Copy বাটনে copy করে বর্ডারকে পাঠিয়ে দিন।",
          ],
        },
        {
          heading: "তালিকা দেখা ও খোঁজা",
          steps: [
            "“বর্ডার তালিকা” হলো প্রধান page — মূল অংশে ক্রমিক নম্বরসহ সক্রিয় বর্ডাররা, কার্ডে ভাড়া, বকেয়া, ডাইনিং আর আদায় এক নজরে; নিচে আলাদা “বিদায়ী বর্ডার” section-এ চেক-আউট করা বর্ডাররা নিজস্ব ক্রমিকসহ। ওপরের “মাস” dropdown থেকে মাস বদলে বিগত মাসের আদায়/বকেয়াও দেখা যাবে।",
            "নাম, username, ফ্ল্যাট বা মোবাইল লিখে খুঁজতে পারবেন।",
            "ওপরের কার্ডগুলোতে (মোট বর্ডার, মোট বকেয়া, মাসের আদায়, ফ্ল্যাট, খালি সিট) চাপ দেওয়া যাবে — টাকার পুরো অঙ্ক কার্ডেই দেখা যাবে। “মোট বকেয়া”-তে চাপ দিলে কার কার বকেয়া সেই লিস্ট আসবে (বড় বকেয়া আগে, নামে চাপ দিলে তাঁর বিস্তারিত হিসাব); “মাসের আদায়”-এ চাপ দিলে ওই মাসের সব আদায়ের লিস্ট (নাম, তারিখ, পরিমাণ, মাধ্যম); “মোট বর্ডার”-এ চাপ দিলে বর্ডার লিস্টে নিয়ে যাবে; “ফ্ল্যাট”-এ চাপ দিলে ফ্ল্যাট/রুম page খুলবে; “খালি সিট”-এ চাপ দিলে মোট/খালি সিটের সংখ্যা আর ফ্ল্যাট অনুযায়ী কোন রুমে কয়জন আছেন তা দেখা যাবে (মোট সিট বসানো না থাকলে সেটিংসে বসাতে বলবে)। লিস্টগুলো ওপরে বেছে নেওয়া মাসের হিসাব ধরেই আসবে।",
            "কোনো বর্ডারের ওপর চাপ দিলে তাঁর বিস্তারিত page খুলবে — তথ্য, মাসে মাসে হিসাব, আদায়ের ইতিহাস আর রশিদ।",
            "বর্ডারের WhatsApp আর Facebook icon পাশাপাশি সবসময় দেখা যাবে (তালিকার কার্ডে, ফ্ল্যাট/রুম page-এ আর বিস্তারিত page-এ) — নম্বর/link লেখা থাকবে না, শুধু icon-এ চাপ দিলেই সরাসরি তাঁর WhatsApp chat বা Facebook খুলবে। নম্বর/link না থাকলে বা চিহ্নমাত্র থাকলে icon ধূসর থাকবে আর পাশে “নেই” লেখা থাকবে, তখন তথ্য বদলান থেকে যোগ করুন।",
            "“ফ্ল্যাট/রুম অনুযায়ী” tab-এ তলা → ফ্ল্যাট → রুম সাজানো অবস্থায় কে কোথায় আছেন দেখা যাবে।",
          ],
        },
        {
          heading: "তথ্য বদল, চেক-আউট ও মোছা",
          steps: [
            "বর্ডারের বিস্তারিত page থেকে “তথ্য বদলান” দিয়ে নাম, ফ্ল্যাট/রুম, ভাড়া, মোবাইল ইত্যাদি বদলানো যাবে। ফ্ল্যাট/রুম বদলালে username-ও সেই অনুযায়ী বদলে যাবে — বর্ডারকে নতুন username জানিয়ে দিন। ভাড়া বদলালে নতুন ভাড়া শুধু চলতি/সর্বশেষ মাসের হিসাবে বসবে — যেমন February পর্যন্ত ৳২,৩০০, March-এ ৳২,৪০০ করলে February ও আগের মাস ৳২,৩০০-ই থাকবে, আগের মাস খোলা থাকলেও বদলাবে না। সর্বশেষ মাস লক থাকলে নতুন ভাড়া পরের মাস থেকে আসবে।",
            "বর্ডার চলে গেলে “চেক-আউট” করুন — তিনি মূল তালিকা ও খালি সিটের হিসাবে থাকবেন না, কিন্তু পুরোনো হিসাব থেকে যাবে। চেক-আউট করা বর্ডাররা বর্ডার তালিকার নিচে আলাদা “বিদায়ী বর্ডার” section-এ নিজস্ব ক্রমিক নম্বরসহ থাকবেন (নাম, ফ্ল্যাট/রুম, চলে যাওয়ার তারিখ ও সর্বশেষ বকেয়া/অগ্রিমসহ); ফ্ল্যাট/রুম page আর PDF-তেও একই আলাদা section থাকবে, আর খুঁজলেও তাঁদের ওই section-এই পাওয়া যাবে। চেক-আউট করা বর্ডার পোর্টালে ঢুকতে পারবেন না। বকেয়া বা অগ্রিম বাকি থাকলে চেক-আউটের সময় সর্বশেষ মাসের হিসাব ধরে সতর্কতা আসবে।",
            "ভুল করে যোগ করা বর্ডার মুছে ফেলা যাবে — তবে মুছলে তাঁর হিসাব, আদায়ের রেকর্ড আর অভিযোগও সঙ্গে মুছে যাবে, তাই আসল বর্ডারের ক্ষেত্রে মোছার বদলে চেক-আউটই ব্যবহার করুন।",
          ],
        },
      ],
    },
    {
      icon: ClipboardList, title: "মাসিক হিসাব", tile: "from-amber-500 to-orange-600",
      intro: "প্রতি মাসের হিসাব এক জায়গায় — ভাড়া, ওয়াইফাই আর ডাইনিং মিলিয়ে কার কত বকেয়া, তা নিজে থেকে হিসাব হয়।",
      items: [
        {
          heading: "হিসাবের নিয়ম",
          steps: [
            "বকেয়া = পূর্বের বকেয়া + রানিং মাসের ভাড়া + ওয়াইফাই বিল + ডাইনিং চার্জ − আদায়।",
            "ডাইনিং চার্জ = মিল সংখ্যা × মিল রেট। সব জায়গায় এই গুণটা লেখা থাকবে, যাতে অঙ্কের উৎস বোঝা যায়।",
            "আদায় ধার্যের চেয়ে বেশি হলে বাড়তি টাকা অগ্রিম হিসেবে দেখাবে, পরের মাসে তা নিজে থেকে হিসাবের মধ্যে আসবে।",
            "ওয়াইফাই ভাড়ার বাইরে আলাদা বিল — সাধারণত ৳১০০। বিদ্যুৎ/গ্যাস/পানি ভাড়ার মধ্যেই ধরা।",
          ],
        },
        {
          heading: "মাসের সেটিংস বসানো",
          steps: [
            "“মাসিক হিসাব” page-এ ওপরে মাস বেছে নিন।",
            "“মাসের সেটিংস”-এ মিল রেট আর ওয়াইফাই বিল বসিয়ে save করুন — save হলেই সবার হিসাবে সঙ্গে সঙ্গে যোগ হয়ে যাবে।",
            "জমা দেওয়ার শেষ তারিখ থাকলে বসান — বর্ডাররা পোর্টালে তা দেখতে পাবেন।",
            "মিল রেট বসানো না থাকলে page-এ সতর্কতা দেখাবে; ডাইনিং চার্জ তখন হিসাব হবে না।",
          ],
        },
        {
          heading: "Auto মিল ও পোর্টাল থেকে মিল বন্ধ (দুপুর / রাত)",
          steps: [
            "মিল auto চালু থাকে — ডাইনিং চালু থাকা প্রত্যেক বর্ডারের প্রতিদিন দুপুর + রাত (২ মিল) নিজে থেকে হিসাবে জমে। Admin/Moderator site খুললেই আজ পর্যন্তের auto মিল জমে যায়; বর্ডার পোর্টালে ঢুকলেও তাঁরটা জমে। বর্ডারকে প্রতিদিন মিল দিতে হয় না।",
            "বর্ডার পোর্টালে “মিল — দুপুর / রাত” অংশে তারিখ বেছে শুধু বন্ধ করতে পারেন — দুপুর single, রাত single, বা দুটোই; আবার চালুও করতে পারেন। আজকের আর সামনের তারিখে আগাম বন্ধ করা যায়, বিগত তারিখ বদলানো যায় না।",
            "বন্ধ/চালুর বদলটুকুই (delta) ওই মাসের হিসাবের মিল সংখ্যায় যোগ/বিয়োগ হয় — approve লাগে না। ডাইনিং চার্জ = মিল সংখ্যা × মিল রেট আগের মতোই। Admin Log-এ প্রতিটি বন্ধ/চালু বর্ডারের নাম, তারিখ আর কোন বেলা বন্ধ তা যাবে।",
            "মিল সংখ্যা হাতে বদলানোও যাবে আগের মতোই — অতিরিক্ত/guest মিল হাতে বসালে পরের auto মিল বা বন্ধ/চালুতে শুধু ওই বদলটুকু যোগ/বিয়োগ হবে, হাতে বসানো অঙ্ক মুছে যাবে না।",
            "সামনের তারিখে আগাম বন্ধ করে রাখলে ওই দিন এলে কম মিলটাই হিসাবে জমবে। মাসের হিসাব শুরু হওয়ার আগেই বন্ধ জমা থাকলে নতুন মাস শুরু করলেই আজ পর্যন্তের মোট মিল সংখ্যায় বসে যাবে।",
            "মাস লক থাকলে বা বর্ডারের ডাইনিং বন্ধ থাকলে পোর্টাল থেকে মিল বন্ধ/চালু করা যাবে না — কারণটা পোর্টালেই দেখাবে। ভুল বন্ধ হলে মিল সংখ্যা হাতে ঠিক করে দিন।",
          ],
        },
        {
          heading: "মিল লিস্ট (তারিখ অনুযায়ী)",
          steps: [
            "“মিল লিস্ট” tab-এ গেলে এক মাসের পুরো মিলের ছবি একসঙ্গে দেখা যাবে — সারিতে প্রত্যেক বর্ডার (ক্রমিক, নাম, User ID, ফ্ল্যাট/রুম), column-এ তারিখ ১ থেকে মাসের শেষ তারিখ, ঘরে ঘরে ওই দিনের মিল সংখ্যা। সবার শেষে মোট মিল আর ডাইনিং চার্জ (মোট মিল × মিল রেট), নিচে প্রতিদিনের মোটসহ মোট সারি।",
            "ওপরে মাস বেছে বিগত বা সামনের মাসের লিস্টও দেখা যাবে — প্রতি মাসের লিস্ট আলাদা করে তৈরি হয়, মাস বদলালেই তারিখের column ওই মাসের দিন সংখ্যা অনুযায়ী সাজবে। চলতি মাসে আজকের তারিখের column-টা আলাদা রঙে দেখাবে।",
            "মিল auto চালু বলে ঘরে সাধারণত ২ মিল থাকবে। লাল করে “দুপুর বন্ধ”/“রাত বন্ধ” থাকলে ওই বেলার মিল বর্ডার বন্ধ করেছেন, “০” মানে দুটোই বন্ধ। “—” মানে ওই দিন মিলের হিসাব নেই (auto চালুর আগের দিন বা ডাইনিং বন্ধ)। আজকের পরের দিনের ঘর ফাঁকা (—) থাকবে, শুধু আগাম বন্ধ করা থাকলে বন্ধের চিহ্ন দেখাবে। মোট মিল ও ডাইনিং চার্জ আজ পর্যন্তের হিসাব। বিদায়ী বর্ডারের ওই মাসে মিল/হিসাব থাকলে তিনিও লিস্টে থাকবেন, নামের নিচে “বিদায়ী” লেখা থাকবে।",
            "মোট মিলের নিচে লাল করে “হিসাবে X মিল” থাকলে বুঝবেন মাসিক হিসাবের মিল সংখ্যা (হাতে বসানো/ঠিক করাসহ) পোর্টালের মোটের সঙ্গে মিলছে না — table-এর নিচের card-এ কয়জনের অমিল আছে তাও দেখাবে। মাস শেষে মাসিক হিসাব page থেকে মিল সংখ্যা মিলিয়ে নিন।",
            "মিল রেট এই page থেকেই বসানো/বদলানো যাবে — ওপরে “মিল রেট (টাকা)” ঘরে ওই মাসের রেট লিখে “রেট সংরক্ষণ করুন” চাপুন। Admin/Moderator সবাই পারবেন। হিসাব থাকলে সবার ডাইনিং চার্জ বদলাবে বলে একবার নিশ্চিত করতে হবে; রেট বদলালেই ডাইনিং চার্জ সঙ্গে সঙ্গে নতুন রেটে হিসাব হবে আর Admin Log-এ নামসহ যাবে। মাস লক থাকলে রেট বদলানো যাবে না — আগে মাসিক হিসাব থেকে আনলক করুন। ওই মাসের হিসাব শুরু না হয়ে থাকলে রেটের ঘর আসবে না, আগে ওইখানকার বাটন দিয়ে মাসের হিসাব শুরু করে নিন।",
            "“PDF ডাউনলোড” বাটন মিল table-এর নিচে থাকবে — ওখানে চাপলেই পুরো লিস্টের PDF নামবে, মাসের নাম শিরোনামে, তারিখের সব column আর মোট সারিসহ। মোট মিল, মোট ডাইনিং চার্জ আর হিসাবের সঙ্গে অমিলের card-ও table-এর নিচে; page-এর ওপরে শুধু মাস আর মিল রেট।",
          ],
        },
        {
          heading: "বিগত মাসের হিসাব দেখা (মাস সিলেক্টর)",
          steps: [
            "বর্ডার তালিকা, ফ্ল্যাট/রুম, মিল লিস্ট আর খরচ page-এর ওপরে “মাস” dropdown আছে — সিলেক্টরে বিগত ১২ মাস, চলতি মাস আর সামনের ২৪ মাস সবসময় থাকে, চলতি মাসটা সবার আগে। যে মাসে হিসাব নেই, সেটা বাছলে “অমুক মাসের কোনো হিসাব নেই” বার্তা আসবে আর ওপরের সংখ্যাগুলো (মোট বর্ডার, ফ্ল্যাট, বকেয়া, আদায়) ০ দেখাবে। ব্যতিক্রম: “মাসিক হিসাব” page-এর মাস সিলেক্টরে শুধু তৈরি হওয়া মাসগুলোই থাকে (হিসাব নেই এমন মাস ওখানে আসে না); আর “চিঠি বক্স”, “নোটিশ” ও “Admin Log”-এ “সব মাস”-ই default, মাস বাছলে শুধু ওই মাসেরগুলো দেখাবে।",
            "“বর্ডার তালিকা” আর “ফ্ল্যাট/রুম অনুযায়ী” page-এ মাস বদলালে প্রতি বর্ডারের আদায় আর বকেয়া/অগ্রিম ওই মাসের হিসাব অনুযায়ী দেখাবে। Default সর্বশেষ মাস।",
            "“খরচ” page-এ মাস বাছলে ওই মাসের খরচ, মোট আদায় আর বাকি (আয় − খরচ) দেখাবে। “মিল লিস্ট” page-এ মাস বাছলে ওই মাসের তারিখ অনুযায়ী মিলের লিস্ট দেখাবে। “চিঠি বক্স”, “নোটিশ” আর “Admin Log” page-এ মাস বাছলে শুধু ওই মাসেরগুলো দেখাবে; “সব মাস” বাছলে সব একসঙ্গে। চিঠি বক্সে default “সব মাস”, যাতে অপেক্ষমাণ চিঠি আড়ালে না পড়ে।",
            "PDF download-ও বেছে নেওয়া মাসেরই হবে — file-এর নামেও ওই মাস থাকবে।",
            "বিগত মাসের হিসাব শুধু দেখার জন্য। লক করা মাসের হিসাব বদলানো যাবে না — বদলাতে হলে আগে আনলক করতে হবে।",
          ],
        },
        {
          heading: "প্রত্যেক বর্ডারের হিসাব ঠিক করা",
          steps: [
            "মিল auto চালু থাকে (দুপুর+রাত) বলে মিল সংখ্যা নিজে থেকেই জমে — হাতে বসাতে হবে না। অতিরিক্ত/guest মিল বা ভুল ঠিক করতে তালিকার সারিতে মিল সংখ্যা হাতে বদলে দিন, ডাইনিং চার্জ নিজে হিসাব হয়ে যাবে; পরের auto মিলে হাতে বসানো অঙ্ক মুছবে না।",
            "কোনো মাসে কারো ডাইনিং বন্ধ থাকলে সারিতে “এই মাসে ডাইনিং বন্ধ আছে — চালু করুন” badge আসবে; চাপ দিলে ওই মাসের ডাইনিংই চালু হবে। ওয়াইফাই বন্ধ থাকলেও সারি থেকেই চালু করা যাবে। মাসের ওয়াইফাই অঙ্ক বদলালে হাতে বসানো আলাদা ওয়াইফাই অঙ্ক, বিদায়ী বা মুছে যাওয়া বর্ডারের হিসাব বদলাবে না — শুধু সাধারণ অঙ্কে থাকা সক্রিয় বর্ডারদেরটাই বদলাবে।",
            "পূর্বের বকেয়া আগের মাসের হিসাব থেকে নিজে আসে — হাতে বদলানো যায় না। মাঝে মাস বাদ গেলেও বা পুরনো মাস পরে যোগ হলেও শৃঙ্খল নিজে মিলে যাবে। শুধু প্রথম মাসের শুরুর বকেয়া হাতে বসানো যাবে। মন্তব্য বদলানো যাবে।",
            "তলা বা ফ্ল্যাট অনুযায়ী ছেঁকে শুধু সেই অংশের হিসাবও দেখা যাবে।",
            "Page-এর ওপরে মোট ধার্য, মোট আদায় আর মোট বকেয়া এক নজরে থাকবে।",
          ],
        },
      ],
    },
    {
      icon: HandCoins, title: "আদায় ও রশিদ", tile: "from-emerald-500 to-green-600",
      items: [
        {
          heading: "টাকা আদায় নেওয়া",
          steps: [
            "মাসিক হিসাবের সারি থেকে বা বর্ডারের বিস্তারিত page থেকে “আদায়” চাপুন।",
            "টাকার পরিমাণ, তারিখ আর মাধ্যম বসান — ক্যাশ, বিকাশ বা নগদ (Nagad)। বিকাশ/নগদ হলে TrxID বসিয়ে রাখুন।",
            "একবারে পুরোটা না দিলে কিস্তিতে নিন — প্রতিটি কিস্তি আলাদা আদায় হিসেবে জমা হবে, বকেয়া প্রতিবার কমে যাবে।",
            "আদায় বসালেই রশিদ তৈরি হবে। রশিদে “গ্রহণ করেছেন” হিসেবে যিনি login করে টাকা নিলেন, তাঁর নামই আসবে।",
          ],
        },
        {
          heading: "রশিদ পাঠানো ও স্বাক্ষর",
          steps: [
            "রশিদের “ছবি ডাউনলোড (PNG)” বাটনে ফটো কার্ডের ছবি নামবে — print নয়, সরাসরি ছবি।",
            "“শেয়ার করুন” চাপলে ওই ছবিটাই WhatsApp ইত্যাদিতে পাঠানো যাবে। যেখানে ছবি share চলে না, সেখানে ছবি download হয়ে যাবে।",
            "আগের রশিদ আবার লাগলে বর্ডারের বিস্তারিত page-এর আদায়ের ইতিহাস থেকে খুলুন।",
            "দরকার হলে মাসিক হিসাবের সারিতে স্বাক্ষর বসানো যাবে — নাম টাইপ করলেই স্বাক্ষর হিসেবে থাকবে, রশিদ/হিসাবেও দেখাবে।",
          ],
        },
        {
          heading: "বকেয়া তাগাদা (WhatsApp photo card)",
          steps: [
            "যাঁর বকেয়া আছে, বর্ডার তালিকার কার্ডে, table-এ আর তাঁর বিস্তারিত page-এ সবুজ “তাগাদা পাঠান” বাটন থাকবে। বকেয়া না থাকলে বাটন দেখাবে না। তাগাদা সবসময় চলতি বা সর্বশেষ অতীত মাসের বকেয়া ধরে যাবে — তালিকায় ভবিষ্যৎ মাস বেছে থাকলেও ওই মাসের হিসাব ধরে যাবে না; বিদায়ী বর্ডারের ক্ষেত্রেও সর্বশেষ অতীত মাসের বকেয়া ধরে যাবে। বর্ডারের বিস্তারিত page আর পোর্টালেও বর্তমান বকেয়া একই নিয়মে চলতি/সর্বশেষ অতীত মাস থেকেই দেখাবে।",
            "বাটনে চাপ দিলেই সুন্দর photo card তৈরি হবে — স্মার্ট ব্যাচেলর হোমের নাম, বর্ডারের নাম, ফ্ল্যাট/রুম, মাস, বড় করে বকেয়ার পরিমাণ, ভাড়া/ওয়াইফাই/ডাইনিং/আদায়ের ছোট হিসাব, ভদ্র ভাষায় পরিশোধের অনুরোধ, আর সেটিংসে থাকলে যোগাযোগের নম্বর ও ঠিকানা।",
            "ফোনে share sheet খুলবে — WhatsApp বেছে নিলেই কার্ডের ছবি সরাসরি যাবে, সঙ্গে তৈরি message-ও থাকবে। যেখানে ছবি share চলে না (যেমন laptop), সেখানে কার্ডের ছবি download হবে আর বর্ডারের WhatsApp chat খুলবে তৈরি messageসহ — download হওয়া ছবিটা attach করে পাঠিয়ে দিন।",
            "বর্ডারের WhatsApp নম্বর দেওয়া না থাকলে শুধু কার্ডের ছবি download হবে — তথ্য বদলান থেকে নম্বর যোগ করলে সরাসরি তাঁর chat খুলবে।",
            "তাগাদা পাঠালে Admin Log-এ entry যাবে — কে পাঠালেন, কোন বর্ডারকে, কোন মাসের কত বকেয়া। শেয়ার বাতিল করলে কোনো entry যাবে না।",
          ],
        },
      ],
    },
    {
      icon: ShoppingBasket, title: "খরচের হিসাব", tile: "from-rose-500 to-red-600",
      intro: "বাসার খরচ — বাজার, গ্যাস, মেরামত — এক জায়গায় তোলা থাকবে, মাস শেষে আয় থেকে খরচ বাদ দিয়ে বাকি টাকাও দেখা যাবে।",
      items: [
        {
          heading: "খরচ যোগ করা",
          steps: [
            "“খরচ” tab-এ যান। ওপরে মাস বেছে নিন — default চলতি মাস, বিগত বা সামনের মাসের খরচও মাস বদলে দেখা যাবে।",
            "“খরচ যোগ করুন” ঘরে তারিখ, খাত (বাজার, গ্যাস, মেরামত, বিদ্যুৎ, পানি, ওয়াইফাই বা অন্যান্য), টাকার পরিমাণ আর বিবরণ বসিয়ে যোগ করুন। বাংলা সংখ্যায় টাকা লিখলেও চলবে।",
            "“খরচ করেছেন” ঘরে login করা ব্যক্তির নাম নিজে থেকে বসবে — যিনি খরচটা তুললেন, তাঁর নামই থাকবে।",
            "খরচ অন্য মাসের তারিখে বসালে page নিজে সেই মাসে গিয়ে খরচটা দেখাবে।",
          ],
        },
        {
          heading: "আয় − খরচ = বাকি",
          steps: [
            "Page-এর ওপরে তিনটা সংখ্যা থাকবে — ওই মাসের মোট আদায় (আয়), মোট খরচ, আর বাকি (আয় − খরচ)। খরচ আয়ের চেয়ে বেশি হলে বাকি লাল রঙে ঋণাত্মক দেখাবে।",
            "আয় ধরা হয় ওই মাসের হিসাবের (মাসিক হিসাব page-এর) মোট আদায় থেকে — ওই মাসের হিসাব শুরু না হলে আয় ৳০ দেখাবে।",
            "খাত অনুযায়ী মোটও আলাদা করে দেখা যাবে — কোন খাতে কত খরচ হলো এক নজরে বোঝা যাবে।",
          ],
        },
        {
          heading: "খরচ বদল, মোছা ও PDF",
          steps: [
            "তালিকার প্রতিটি খরচের পাশে বদল (কলম) আর মোছার (ঝুড়ি) বাটন আছে। বদলালে “খরচ করেছেন”-এর নাম আগেরটাই থাকবে; কে বদলালেন তা Admin Log-এ নামসহ লেখা থাকবে।",
            "খরচ যোগ, বদল আর মোছা — সবই Admin Log-এ যিনি করলেন তাঁর নামসহ যাবে।",
            "“PDF ডাউনলোড” চাপলে বেছে নেওয়া মাসের খরচের PDF নামবে — তারিখ, খাত, বিবরণ, কে খরচ করেছেন, পরিমাণ, শেষে মোট খরচ, মোট আদায় আর বাকি (আয় − খরচ)সহ।",
            "খরচের তথ্য হিসাবের সঙ্গেই auto online save হয়, backup ফাইলেও থাকে — আলাদা করে কিছু করতে হয় না।",
          ],
        },
      ],
    },
    {
      icon: CalendarDays, title: "নতুন মাস ও মাস লক", tile: "from-sky-500 to-blue-600",
      items: [
        {
          heading: "নতুন মাস শুরু করা",
          steps: [
            "মাস শেষ হলে “মাসিক হিসাব” page থেকে নতুন মাস শুরু করুন। চলতি মাসের হিসাব শুরু না থাকলে ওপরে সতর্কবার্তা আসবে — ওখান থেকেই এক চাপে চলতি মাস শুরু করা যাবে।",
            "প্রত্যেক সক্রিয় বর্ডারের পূর্বের বকেয়া/অগ্রিম নতুন মাসে নিজে থেকে চলে আসবে — হাতে টানতে হবে না।",
            "মিল রেট আর ওয়াইফাই আগের মাসেরটাই বসবে; নতুন মাসে বদলাতে চাইলে মাসের সেটিংস থেকে বদলে নিন।",
            "“নতুন মাস শুরু করুন” চাপলেই আগের মাস auto লক হয়ে যাবে — দরকার হলে পরে আনলক করা যাবে।",
            "মাঝখানের কোনো মাস হাতে যোগ করতে চাইলে সেটাও করা যাবে।",
          ],
        },
        {
          heading: "মাস লক করা",
          steps: [
            "মাসের হিসাব চূড়ান্ত হলে সেই মাস লক করে দিন — লক করা মাসের হিসাব, আদায় (রশিদ থেকে মোছাসহ) বা সেটিংস আর বদলানো যাবে না। লক মাসে পূর্বের বকেয়ার অমিল থাকলে ওপরে সতর্কতা আসবে; আনলক করলেই শৃঙ্খল নিজে মিলে যাবে।",
            "ভুল ধরা পড়লে আনলক করে ঠিক করে আবার লক করুন।",
            "নতুন মাস শুরু করলেই আগের মাস নিজে থেকে লক হয়ে যায়, আলাদা করে লক করতে হয় না।",
          ],
        },
      ],
    },
    {
      icon: Bell, title: "নোটিশ ও চিঠি বক্স", tile: "from-rose-500 to-red-600",
      items: [
        {
          heading: "নোটিশ দেওয়া",
          steps: [
            "“নোটিশ” tab থেকে শিরোনাম লিখে প্রকাশ করুন — বিস্তারিত লেখা ঐচ্ছিক, শুধু শিরোনাম দিয়েও নোটিশ প্রকাশ করা যাবে। নোটিশগুলো তারিখ অনুযায়ী নতুনটা সবার ওপরে সাজানো থাকে।",
            "প্রকাশ হলেই সব বর্ডার পোর্টালে নোটিশটা দেখতে পাবেন।",
            "মেয়াদ শেষ হলে নোটিশ মুছে ফেলুন।",
          ],
        },
        {
          heading: "অভিযোগের জবাব দেওয়া",
          steps: [
            "বর্ডাররা পোর্টাল থেকে অভিযোগ পাঠালে “চিঠি বক্স” tab-এ আসবে; badge-এ শুধু অপেক্ষমাণ ও এখনো না-দেখা অভিযোগ, Send Money Request আর registration request-এর সংখ্যা দেখা যাবে — দেখা হয়ে গেলে বা সিদ্ধান্ত হয়ে গেলে তা badge-এ থাকবে না। Admin panel-এ চিঠি বক্স খুলে দেখলেই ওই চিঠিগুলো দেখা হয়ে badge সরে যাবে; নতুন চিঠি এলে আবার badge আসবে, আর সমাধান/চলমান অভিযোগ আবার “অপেক্ষমাণ” করলেও badge ফিরে আসবে।",
            "অভিযোগ খুলে অবস্থা বদলান — অপেক্ষমাণ, চলমান বা সমাধান হয়েছে।",
            "অফিসের মন্তব্য লিখে দিলে বর্ডার পোর্টালে তা দেখতে পাবেন।",
          ],
        },
        {
          heading: "Registration request approve করা",
          steps: [
            "নতুন বর্ডার বর্ডার পোর্টালের ভিতর থেকে “স্মার্ট হোমে যোগ দিন” দিয়ে নিজের সব তথ্য (নাম, WhatsApp, Facebook, NID, ফ্ল্যাট, রুম, ভাড়া, যোগদানের তারিখ, জরুরি যোগাযোগ, জামানত, মন্তব্য) পাঠালে request “চিঠি বক্স” tab-এ সবার ওপরে আলাদা টিল (সবুজাভ নীল) রঙের কার্ডে আসবে, অপেক্ষমাণগুলো সবার আগে থাকবে। Registration-এ কোনো ঘর skip করা যায় না — শুধু ছবি ঐচ্ছিক, বাকি সব ঘরে আসল তথ্য দিয়েই পাঠাতে হয়। (Admin panel-এর “বর্ডার যোগ করুন” form-এ skip-এর চিহ্ন দেওয়ার নিয়ম আগের মতোই আছে।)",
            "তথ্য যাচাই করে “Approve করুন” চাপুন — তিনি বর্ডার তালিকায় যোগ হবেন, তাঁর User ID তৈরি হবে আর চলতি খোলা মাসের হিসাবে তাঁর entry বসে যাবে।",
            "Approve-এর পরপরই “WhatsApp-এ User ID পাঠান” ধাপ আসবে — বর্ডার পোর্টালের common PIN বসিয়ে বাটন চাপলেই তাঁর WhatsApp chat খুলবে তৈরি messageসহ (স্বাগতম, User ID, login PIN, পোর্টালের link)। Phone-এ WhatsApp app খুলবে, message-টা পাঠিয়ে দিলেই হবে। PIN শুধু ওই message-এই যায় — website-এ কোথাও সংরক্ষণ বা log হয় না।",
            "তখন পাঠাতে না পারলে পরে চিঠি বক্স tab-এর অনুমোদিত কার্ড থেকেও “WhatsApp-এ User ID পাঠান” বাটনে আবার পাঠানো যাবে। WhatsApp নম্বর না থাকলে message copy করে অন্য উপায়ে পাঠান।",
            "তথ্য ঠিক না হলে “বাতিল করুন” — তিনি বর্ডার তালিকায় যোগ হবেন না, পরে ঠিক তথ্য দিয়ে আবার registration করা যাবে।",
            "একই NID বা WhatsApp নম্বরে আগেই সক্রিয় বর্ডার বা অপেক্ষমাণ request থাকলে duplicate registration আটকে যাবে, কার্ডেও সতর্কতা দেখা যাবে। চলে যাওয়া (বিদায়ী) বর্ডার আবার registration করতে পারবেন — তাঁর পুরনো অনুমোদিত request ফিরে আসা আটকাবে না।",
          ],
        },
        {
          heading: "Send Money Request approve করা",
          steps: [
            "বর্ডার বিকাশ/নগদে টাকা পাঠিয়ে পোর্টাল থেকে Send Money Request পাঠালে তা “চিঠি বক্স” tab-এ আলাদা সবুজ কার্ডে আসবে — registration কার্ডগুলোর পরে, অভিযোগের কার্ডগুলোর আগে। কার্ডে বর্ডারের নাম, username, ফ্ল্যাট/রুম, পরিমাণ, মাধ্যম, transaction ID, পাঠানো নম্বর আর সময় থাকবে। অপেক্ষমাণ request সবার আগে থাকবে।",
            "প্রথমে নিজের বিকাশ/নগদে transaction ID-টা মিলিয়ে নিন — কার্ডে ID-র পাশের copy বাটনে ID copy করা যাবে। পরিমাণ আর পাঠানো নম্বরও মিলিয়ে দেখুন।",
            "সব ঠিক থাকলে “Approve করুন” চাপুন — টাকাটা সর্বশেষ খোলা মাসের হিসাবে ওই বর্ডারের আদায় হিসেবে যোগ হবে, মাধ্যম ও transaction IDসহ রশিদ তৈরি হবে, আর কে approve করলেন তা Admin Log-এ নামসহ যাবে। বর্ডার পোর্টালে “অনুমোদিত” ও রশিদ নম্বর দেখতে পাবেন।",
            "টাকা না এসে থাকলে বা ID মিল না হলে “বাতিল করুন” — হিসাবে কোনো টাকা যোগ হবে না, বর্ডার পোর্টালে “বাতিল” দেখতে পাবেন। বাতিলের পর ঠিক ID দিয়ে আবার request পাঠানো যাবে।",
            "একই transaction ID দুইবার approve করা যাবে না — ID আগেই কোনো আদায়/request-এ ব্যবহার হয়ে থাকলে কার্ডে লাল সতর্কতা আসবে আর approve বাটন বন্ধ থাকবে; তখন যাচাই করে request বাতিল করুন।",
            "সব মাস লক থাকলে approve হবে না — আগে চলতি মাস আনলক করুন বা নতুন মাস শুরু করুন।",
          ],
        },
      ],
    },
    {
      icon: BedDouble, title: "খালি সিট ও পাবলিক তথ্য", tile: "from-teal-500 to-emerald-600",
      items: [
        {
          heading: "খালি সিট auto হিসাব",
          steps: [
            "সেটিংসে পুরো বাসার মোট সিট সংখ্যা একবার বসান।",
            "খালি সিট = মোট সিট − সক্রিয় বর্ডার — বর্ডার যোগ বা চেক-আউট হলেই সংখ্যা নিজে বদলে যাবে, হাতে লিখতে হবে না।",
            "খালি সিটের সংখ্যা প্রথম পেজে সবাই দেখতে পাবেন; Admin dashboard-এও মোট সিট, সক্রিয় বর্ডার আর খালি সিট একসঙ্গে থাকবে।",
            "মোট সিট না বসালে সংখ্যা দেখাবে না — শুধু যোগাযোগ করতে বলা হবে। বর্ডার মোট সিটের চেয়ে বেশি হয়ে গেলে dashboard-এ সতর্কতা আসবে, তখন মোট সিট ঠিক করুন।",
          ],
        },
        {
          heading: "ঠিকানা ও যোগাযোগের তথ্য",
          steps: [
            "সেটিংসে বাসার ঠিকানা, ফোন নম্বর আর WhatsApp নম্বর বসান — এগুলো প্রথম পেজে দেখা যাবে।",
            "যা বসাবেন না, তা দেখাবেও না — ভুল বা বানানো তথ্য বসাবেন না।",
          ],
        },
      ],
    },
    {
      icon: FileText, title: "PDF download ও backup", tile: "from-violet-500 to-purple-600",
      items: [
        {
          heading: "PDF download",
          steps: [
            "বেশিরভাগ page-এর ওপরে “PDF ডাউনলোড” বাটন আছে — বর্ডার তালিকা, ফ্ল্যাট/রুম, মাসিক হিসাব, খরচ, নোটিশ, চিঠি বক্স, Admin Log। ব্যতিক্রম মিল লিস্ট: ওই page-এর PDF বাটন আর মোট মিল/ডাইনিং চার্জের card মিল table-এর নিচে থাকে, ওপরে শুধু মাস আর মিল রেট; PDF-টা landscape আকারে তারিখের সব columnসহ আসে। “সব মাস” বেছে নোটিশ, চিঠি বক্স বা Admin Log-এর PDF নামালে file-এর নামেও “সব-মাস” লেখা থাকবে।",
            "PDF-এ শুধু প্রয়োজনীয় তথ্য সাজানো থাকবে; তথ্য বেশি হলে একাধিক পেজ হবে, প্রতি পেজে শিরোনাম আর পেজ নম্বর থাকবে। ফোনেও খুলবে, print-ও করা যাবে।",
            "বর্ডার তালিকার PDF-এ প্রতি বর্ডারের বেছে নেওয়া মাসের আদায় আর বকেয়া/অগ্রিম থাকবে — বকেয়া/অগ্রিমে শুধু টাকার অঙ্ক, লাল অঙ্ক মানেই বকেয়া, সবুজ অঙ্ক মানেই অগ্রিম, পরিশোধিত হলে “পরিশোধিত” লেখা থাকবে। শেষে মোট সারিতে মোট বর্ডার কয়জন, মোট আদায় আর মোট বকেয়া থাকবে। বিগত মাসের PDF লাগলে আগে ওপরে মাস বেছে তারপর download করুন।",
            "মাসিক হিসাব page থেকে ওই মাসের সম্পূর্ণ হিসাবের PDF download বা share করা যাবে — ছাঁকনি দেওয়া থাকলেও পুরো মাসের হিসাবই যাবে।",
            "মাস শেষে client-কে পাঠানোর জন্য “বর্ডার তালিকা” page-এর ওপরে “মাস-শেষ Summary PDF” বাটন আছে — আগে ওপরে মাস বেছে নিন, তারপর বাটনে চাপ দিলে ওই মাসের এক PDF নামবে: আয় (মোট আদায়), মোট খরচ, বাকি (আয় − খরচ), মোট বকেয়া ও কয়জনের, মোট অগ্রিম, মোট বর্ডার, ফ্ল্যাট, খালি সিট, আদায়ের মাধ্যম ভাগ (ক্যাশ, বিকাশ, নগদ), খরচের খাত ভাগ, আর বকেয়াদার তালিকা বড় থেকে ছোট সাজানো। বকেয়া লাল, অগ্রিম সবুজ অঙ্কে থাকবে। যে মাসে হিসাব শুরু হয়নি, সেই মাসের summary-তে হিসাবের সংখ্যাগুলো ০ আর “হিসাব নেই” লেখা থাকবে — তবে ওই মাসে খরচ তোলা থাকলে মোট খরচ, খরচের খাত ভাগ আর বাকি (আয় − খরচ) খরচ page-এর মতোই দেখাবে।",
          ],
        },
        {
          heading: "Backup রাখা ও ফিরিয়ে আনা",
          steps: [
            "সেটিংস থেকে সপ্তাহে বা মাসে একবার, বিশেষ করে মাসের হিসাব শেষ হলে, backup ফাইল download করে নিজের কাছে রাখুন।",
            "Backup না রাখলেও সবাই হিসাব দেখতে পাবেন — হিসাব online-এই থাকে। Backup শুধু বাড়তি নিরাপত্তা, ভুল করে তথ্য নষ্ট হলে ফিরিয়ে আনার জন্য।",
            "Backup ফাইলে হিসাবের সব তথ্য থাকে — অন্য কাউকে পাঠাবেন না।",
            "ফিরিয়ে আনতে সেটিংস থেকে backup ফাইল বেছে দিন। ফিরিয়ে আনলে বর্তমান হিসাবের জায়গায় backup-এর হিসাব বসবে, তাই নিশ্চিত হয়ে তবেই করুন।",
            "Backup ফিরিয়ে আনলে বর্ডার পোর্টালের PIN বদলায় না — PIN database-এ আলাদা থাকে, এখনকার PIN-ই চলবে। PIN বদলাতে হলে সেটিংসের PIN ঘর থেকে আলাদা করে বদলাতে হবে।",
          ],
        },
      ],
    },
    {
      icon: KeyRound, title: "বর্ডার PIN ও পোর্টাল", tile: "from-sky-500 to-blue-600",
      items: [
        {
          heading: "PIN সেট ও বদল",
          steps: [
            "সেটিংস থেকে বর্ডার পোর্টালের common PIN বসান — ৪ থেকে ৮ সংখ্যা। সব বর্ডার একই PIN দিয়ে নিজের হিসাব দেখবেন।",
            "PIN set থাকলে সেটিংসের PIN ঘরেই বর্তমান PIN-এর অঙ্ক হালকা লেখায় (watermark) দেখা যাবে — তখন নতুন করে PIN set করার দরকার নেই, আরেকজন Admin এসেও দেখে বুঝতে পারবেন PIN কী set করা আছে। এই অঙ্ক শুধু login করা Admin/Moderator-ই দেখতে পাবেন; প্রথম পেজে, পোর্টালে, backup ফাইলে, PDF-এ বা Admin Log-এ PIN কখনো যাবে না। পুরনো নিয়মে set করা PIN-এর অঙ্ক দেখা যাবে না — একবার নতুন করে set করলেই তারপর থেকে অঙ্ক দেখাবে। PIN set না থাকলে “PIN set করা নেই” দেখাবে, পোর্টাল চালু হবে না, বর্ডাররা ঢুকতে পারবেন না।",
            "PIN বদলাতে গেলে আগে সতর্কবার্তা আসবে — আগের PIN বদলে যাবে, সব বর্ডারকে নতুন PIN জানাতে হবে। নিশ্চিত করলেই কেবল বদলাবে; আগের PIN আর চলবে না।",
            "বর্ডারকে তাঁর username আর PIN জানিয়ে দিলেই তিনি পোর্টালে নিজের হিসাব ও নোটিশ দেখতে, মিল দিতে, Send Money Request ও অভিযোগ পাঠাতে পারবেন।",
          ],
        },
        {
          heading: "নিরাপত্তা",
          steps: [
            "বারবার ভুল username/PIN দিলে পোর্টালে ঢোকা কিছুক্ষণের জন্য বন্ধ হয়ে যায় — এটা নিরাপত্তার জন্য।",
            "বর্ডারদের নামের তালিকা পোর্টালে কোথাও দেখা যায় না; প্রত্যেকে শুধু নিজের হিসাবই দেখেন।",
          ],
        },
      ],
    },
    {
      icon: ShieldCheck, title: "Admin যোগ করুন ও ব্যবস্থাপনা", tile: "from-amber-500 to-orange-600",
      intro: "এই অংশ শুধু Admin-দের জন্য। Moderator-রা এই ব্যবস্থাপনা দেখতে পাবেন না।",
      items: [
        {
          heading: "নতুন Admin/Moderator যোগ করা",
          steps: [
            "সেটিংস → অ্যাডমিন ব্যবস্থাপনা → “Admin যোগ করুন” box-এ যান।",
            "Name, Email, Login Password আর Role (Admin বা Moderator) বসিয়ে “Add” চাপুন। Name বাধ্যতামূলক — নাম ছাড়া নিয়োগ হবে না। Password কমপক্ষে ৬ অক্ষর, আপনিই বসিয়ে দেবেন।",
            "তারপর email আর password তাঁকে বুঝিয়ে দিন — তিনি শুধু login করবেন, নিজে account খুলতে হবে না।",
            "ওই email-এ আগেই account থাকলে (যেমন আগের চেষ্টায় account তৈরি হয়ে নিয়োগ আটকে ছিল) “Add” আবার চাপলেই নিয়োগ শেষ হয়ে যাবে — তবে password বদলাবে না, আগের password দিয়েই login হবে; password ভুলে গেলে তিনি login page-এ “Password ভুলে গেছেন? Reset করুন” দিয়ে নিজে বসিয়ে নেবেন। আর email-টা আগেই Admin/Moderator তালিকায় থাকলে নিয়োগ থেমে যাবে — তখন তালিকা থেকে ভূমিকা বদল বা চালু/বন্ধ করুন, বিদ্যমান সদস্যের password এখান থেকে কখনো বদলাবে না।",
          ],
        },
        {
          heading: "ভূমিকা বদল ও বন্ধ করা",
          steps: [
            "অ্যাডমিন ব্যবস্থাপনার তালিকা থেকে কারো Role বদলানো যাবে — Moderator থেকে Admin বা উল্টোটা।",
            "কাউকে বন্ধ (Deactivate) করলে তিনি আর login করে হিসাব দেখতে পারবেন না; দরকার হলে আবার চালু (Activate) করা যাবে। বন্ধ থাকা অবস্থায় তাঁর নাম বা ভূমিকা বদলে Save করলেও তিনি নিজে থেকে চালু হবেন না — চালু করতে আলাদা করে Activate চাপতে হবে।",
            "দায়িত্ব হস্তান্তরের সময় নতুন দায়িত্বপ্রাপ্তকে Admin করে email ও password বুঝিয়ে দিন; তিনি চাইলে আগের Admin-কে বন্ধ করে দিতে পারবেন।",
            "শেষ সক্রিয় Admin-কে বন্ধ বা Moderator করা যাবে না।",
          ],
        },
      ],
    },
    {
      icon: ScrollText, title: "Admin Log ও auto save", tile: "from-violet-500 to-purple-600",
      items: [
        {
          heading: "Auto online save",
          steps: [
            "যেকোনো তথ্য বসালেই তা auto online save হয়ে যায় — আলাদা করে save চাপতে হয় না। ওপরে “অনলাইনে সংরক্ষিত ✓” দেখালে বুঝবেন save হয়ে গেছে।",
            "সব Admin/Moderator একই হিসাব দেখেন — একজন বদলালে অন্যরা নিজের phone বা laptop থেকে login করলেই বদলানো হিসাব দেখতে পাবেন।",
            "দুজন একসঙ্গে বদলালে দুজনের বদল মিলিয়ে (merge) সংরক্ষণ হবে — কারো বদল হারাবে না। একই জায়গায় দুজনেই বদলে থাকলে যিনি পরে সংরক্ষণ করলেন তাঁরটা থাকবে, বার্তায় তা জানিয়ে দেওয়া হবে; Admin Log দেখে নিন। Internet না থাকলে সর্বোচ্চ ৩ বার নিজে চেষ্টা হবে, তারপর থেমে বার্তা আসবে — তখন “আবার সংরক্ষণ করুন” চাপুন অথবা “আমার বদলের backup” download করে রাখুন। বদল সংরক্ষণ না হওয়া পর্যন্ত page বন্ধ করবেন না।",
          ],
        },
        {
          heading: "Admin Log",
          steps: [
            "কে কখন কী বদলালেন — বর্ডার যোগ, আদায়, সেটিংস, নিয়োগ — সব “Admin Log” tab-এ লেখা থাকে, যিনি বদলেছেন তাঁর নামসহ। শুধু “Admin/Moderator” নয়, সরাসরি তাঁর নামই আসবে।",
            "কোনো অঙ্ক নিয়ে প্রশ্ন উঠলে Admin Log দেখে বোঝা যাবে কোন Admin বা Moderator কখন বদলেছেন।",
            "Admin Log-এর PDF-ও download করা যাবে — PDF-এও প্রতি বদলের পাশে নাম থাকবে। মাস বেছে বিগত মাসের log-ও দেখা যাবে।",
            "Admin Log-এ সর্বশেষ ১,০০০টি পরিবর্তন থাকে — তার চেয়ে পুরনো পরিবর্তন নিজে নিজে সরে যায়। পুরনো log দরকার হলে মাঝে মাঝে PDF download করে রাখুন।",
          ],
        },
        {
          heading: "আসল তথ্য বসানো",
          steps: [
            "নমুনা বর্ডারদের তথ্য edit করেই আসল তথ্য বসানো যাবে — বর্ডার তালিকা থেকে বর্ডার বেছে “তথ্য বদলান”-এ গিয়ে নাম, ফ্ল্যাট, রুম, ভাড়া, মোবাইলসহ সব আসল তথ্য বসিয়ে দিন।",
            "নাম, ফ্ল্যাট বা রুম বদলালে বর্ডারের username নিজে নিজে বদলে যাবে (নামের শেষ অংশ + ফ্ল্যাট + রুম) — নতুন username-টা বর্ডারকে জানিয়ে দিন, পোর্টালে ঢুকতে ওটাই লাগবে।",
            "আসল তথ্য বসানোর পর মাসিক হিসাব, আদায় আর বকেয়া মিলিয়ে দেখে নিন, যাতে নমুনা হিসাব আসল হিসাবে মিশে না থাকে।",
          ],
        },
      ],
    },
  ];
  return (
    <GuideBookView
      title="Admin গাইডলাইন"
      subtitle="Admin ও Moderator-দের ব্যবহারবিধি — category অনুযায়ী, ধাপে ধাপে। শুধু login-এর ভিতরেই দেখা যায়।"
      categories={categories}
    />
  );
}

function PortalView({ state, boarderId, onLogin, onLogout, paidOf, diningOf, dueOf, onTicket, onMoneyRequest, onMeal, showToast, cloudMode, pinSet, onCloudLogin, onRegister }: any) {
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [category, setCategory] = useState("রক্ষণাবেক্ষণ");
  const [description, setDescription] = useState("");
  const [mrAmount, setMrAmount] = useState("");
  const [mrMethod, setMrMethod] = useState<"bkash" | "nagad">("bkash");
  const [mrTrxId, setMrTrxId] = useState("");
  const [mrSender, setMrSender] = useState("");
  const [mrNote, setMrNote] = useState("");
  const [mrBusy, setMrBusy] = useState(false);
  const [mealDate, setMealDate] = useState(todayISO());
  const [mealBusy, setMealBusy] = useState(false);
  const [ticketBusy, setTicketBusy] = useState(false);
  const me: Boarder | undefined = state.boarders.find((b: Boarder) => b.id === boarderId);

  // pinSet null = public তথ্য এখনো আসেনি/আসতে ব্যর্থ — তখনও
  // login form খোলা থাকবে, PIN যাচাই database-ই করবে। শুধু
  // নিশ্চিতভাবে PIN সেট না থাকলেই (false) পোর্টাল বন্ধ দেখাবে।
  if (cloudMode ? pinSet === false && !me : !state.settings.pin) {
    return (
      <EmptyState icon={KeyRound} title="বর্ডার পোর্টাল"
        text="পোর্টাল এখনো চালু হয়নি। অনুগ্রহ করে অফিসে যোগাযোগ করুন।" />
    );
  }

  if (!me) {
    return (
      <div className="animate-rise mx-auto max-w-md overflow-hidden rounded-[28px] border border-white/70 bg-white/95 shadow-[0_24px_56px_-22px_rgba(8,47,73,0.45)] ring-1 ring-slate-900/[0.04]">
        <div className="relative overflow-hidden bg-gradient-to-br from-[#07263d] via-[#0a4a56] to-[#0e7c6b] px-5 py-4 text-white sm:px-6">
          <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-50" />
          <span aria-hidden className="pointer-events-none absolute -left-10 -top-14 h-40 w-40 rounded-full bg-amber-400/30 blur-3xl" />
          <div className="relative flex items-center gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 shadow-xl shadow-orange-600/40 ring-2 ring-white/30">
              <UserRound size={24} />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-bold leading-tight">বর্ডার পোর্টাল</h1>
              <p className="mt-0.5 text-[13px] leading-snug text-teal-50/95">Username আর PIN দিয়ে নিজের হিসাব দেখুন।</p>
            </div>
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <form className="space-y-3" onSubmit={async (e) => {
            e.preventDefault();
            if (!username.trim()) { showToast("Username লিখুন।"); return; }
            if (cloudMode) {
              const ok = await onCloudLogin(username.trim(), enDigits(pin.trim()));
              if (!ok) showToast("Username বা PIN ঠিক হয়নি, বা বারবার ভুল চেষ্টায় কিছুক্ষণ বন্ধ আছে। পরে আবার চেষ্টা করুন।");
              return;
            }
            const found = findBoarderByUsername(state.boarders, username);
            if (!found || enDigits(pin.trim()) !== state.settings.pin) {
              showToast("Username বা PIN ঠিক হয়নি। আবার চেষ্টা করুন।");
              return;
            }
            onLogin(found.id);
          }}>
            <label className="block">
              <span className={labelClsCompact}>Username</span>
              <input className={inputClsCompact} value={username} autoComplete="username"
                placeholder="যেমন উদ্দিন603B"
                onChange={(e) => setUsername(e.target.value)} />
            </label>
            <label className="block">
              <span className={labelClsCompact}>PIN</span>
              <input className={inputClsCompact} type="password" inputMode="numeric" value={pin}
                autoComplete="current-password"
                onChange={(e) => setPin(e.target.value)} />
            </label>
            <button type="submit" className={`${btnAccent} min-h-[44px] w-full`}>
              আমার হিসাব দেখুন <ArrowRight size={17} />
            </button>
            <p className="text-center text-[13px] leading-snug text-slate-500">
              Username না জানলে Admin-এর কাছ থেকে জেনে নিন।
            </p>
          </form>
          <div className="mt-4 border-t border-dashed border-slate-200 pt-4 text-center">
            <p className="text-sm font-medium text-slate-600">নতুন বর্ডার? এখনো User ID নেই?</p>
            <button type="button" onClick={onRegister}
              className="mt-2 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 px-4 py-2.5 font-bold text-white shadow-lg shadow-emerald-700/25 transition hover:brightness-110 active:scale-[0.98]">
              <ClipboardList size={17} /> স্মার্ট হোমে যোগ দিন
            </button>
            <p className="mt-2 text-[13px] leading-snug text-slate-500">
              Registration approve হলে WhatsApp-এ User ID ও login PIN পাঠানো হবে।
            </p>
          </div>
        </div>
      </div>
    );
  }

  const myEntries = state.entries
    .filter((e: BillingEntry) => e.boarderId === me.id)
    .sort((a: BillingEntry, b: BillingEntry) => {
      const ma = state.months.find((m: BillingMonth) => m.id === a.monthId);
      const mb = state.months.find((m: BillingMonth) => m.id === b.monthId);
      return (mb?.year || 0) - (ma?.year || 0) || (mb?.month || 0) - (ma?.month || 0);
    });
  const myPayments = state.payments
    .filter((p: Payment) => p.boarderId === me.id)
    .sort((a: Payment, b: Payment) => b.date.localeCompare(a.date));
  const totalPaid = myPayments.reduce((s: number, p: Payment) => s + p.amount, 0);
  // বর্তমান বকেয়া চলতি/সর্বশেষ অতীত মাস থেকে, ভবিষ্যৎ মাস থেকে নয়
  const portalNow = new Date();
  const portalCurOrder = portalNow.getFullYear() * 12 + (portalNow.getMonth() + 1);
  const currentEntry = myEntries.find((e: BillingEntry) => {
    const m = state.months.find((x: BillingMonth) => x.id === e.monthId);
    return m && monthOrderOf(m) <= portalCurOrder;
  });
  const currentDue = currentEntry ? dueOf(currentEntry) : 0;
  const myFloor = floorOf(me.flatNumber);
  const myTickets = state.tickets.filter((t: Ticket) => t.boarderId === me.id);
  const myMoneyRequests = ((state.moneyRequests || []) as MoneyRequest[])
    .filter((r) => r.boarderId === me.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // মিল auto চালু (মালিকের নির্দেশ 2026-12-30): প্রতিদিন দুপুর+রাত
  // নিজে থেকে হিসাবে জমে, বর্ডার শুধু তারিখ বেছে দুপুর/রাত আলাদা
  // বন্ধ বা আবার চালু করেন। বিগত তারিখ বদলানো যায় না।
  const today = todayISO();
  const [todayY, todayM] = today.split("-").map(Number);
  const myMeals = ((state.mealEntries || []) as MealEntry[])
    .filter((x) => x.boarderId === me.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const selMealDate = mealDate >= today ? mealDate : today;
  const selMeal = myMeals.find((x) => x.date === selMealDate);
  const selLunch = selMeal?.lunch !== false;
  const selDinner = selMeal?.dinner !== false;
  const [selY, selM] = selMealDate.split("-").map(Number);
  const selMonth = state.months.find(
    (m: BillingMonth) => m.year === selY && m.month === selM);
  const selEntry = selMonth
    ? state.entries.find((e: BillingEntry) =>
        e.monthId === selMonth.id && e.boarderId === me.id)
    : undefined;
  const selLocked = Boolean(selMonth?.locked);
  const selDiningOff = !me.dining || selEntry?.diningEnabled === false;
  const thisMonthMeals = myMeals.filter((x) =>
    x.date.startsWith(`${todayY}-${String(todayM).padStart(2, "0")}-`));
  // চলতি মাসে আজ পর্যন্ত পোর্টালের মোট: জমা entry + auto দিন
  // যেগুলোর entry এখনো তৈরি হয়নি (প্রতিদিন ২ মিল)।
  const thisMonthMealTotal = (() => {
    let total = thisMonthMeals
      .filter((x) => x.date <= today)
      .reduce((sum, x) => sum + x.count, 0);
    // লক মাসে বা এই মাসে ডাইনিং বন্ধ থাকলে entry-না-থাকা দিনে
    // ভুয়া ২ মিল যোগ হবে না
    const mm = state.months.find(
      (m: BillingMonth) => m.year === todayY && m.month === todayM);
    const meEntry = mm ? state.entries.find((e: BillingEntry) =>
      e.monthId === mm.id && e.boarderId === me.id) : undefined;
    if (me.dining && meEntry?.diningEnabled !== false &&
        !mm?.locked && today >= AUTO_MEAL_START) {
      const join = /^\d{4}-\d{2}-\d{2}$/.test(me.joinDate || "")
        ? me.joinDate : "";
      const autoFrom = /^\d{4}-\d{2}-\d{2}$/.test(me.mealAutoFrom || "")
        ? me.mealAutoFrom! : "";
      const from = [AUTO_MEAL_START, join, autoFrom,
        `${todayY}-${String(todayM).padStart(2, "0")}-01`]
        .sort().pop()!;
      for (let d = from; d <= today; d = addDaysISO(d, 1)) {
        if (!thisMonthMeals.some((x) => x.date === d)) total += 2;
      }
    }
    return total;
  })();
  const upcomingOffMeals = myMeals
    .filter((x) => x.date >= today && mealOffLabel(x))
    .sort((a, b) => a.date.localeCompare(b.date));
  const mealMonth = state.months.find(
    (m: BillingMonth) => m.year === todayY && m.month === todayM);
  // হিসাবে মোট মিল (entry-র mealCount — হাতে বসানো/ঠিক করাসহ):
  // ডাইনিং চার্জ এই সংখ্যা দিয়েই হয়, তাই কার্ডে পোর্টালের
  // মোটের পাশাপাশি এটাও দেখাতে হবে, নইলে হিসাবে ২৪ মিলের
  // চার্জ আর কার্ডে ০ মিল দেখে অসঙ্গতি মনে হবে।
  const mealEntry = mealMonth
    ? state.entries.find((e: BillingEntry) =>
        e.monthId === mealMonth.id && e.boarderId === me.id)
    : undefined;
  const accountMealTotal = mealEntry ? mealEntry.mealCount : null;

  return (
    <div className="animate-rise space-y-3 sm:space-y-4">
      <div className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#07263d] via-[#0a4a56] to-[#0e7c6b] p-4 text-white shadow-[0_24px_52px_-22px_rgba(6,60,60,0.65)] sm:rounded-[28px] sm:p-7">
        <span aria-hidden className="hero-pattern pointer-events-none absolute inset-0 opacity-40" />
        <span aria-hidden className="animate-float pointer-events-none absolute -right-14 -top-20 h-56 w-56 rounded-full bg-amber-400/25 blur-3xl" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <Avatar name={me.name} photo={me.photo} size="lg" />
            <div>
              <p className="text-sm font-bold text-amber-300">আসসালামু আলাইকুম</p>
              <h1 className="text-[22px] font-bold leading-tight sm:text-3xl">{me.name}</h1>
              <p className="mt-1.5 flex flex-wrap gap-1.5">
                <span className="glass rounded-full px-2.5 py-0.5 text-[13px] font-bold">{me.code}</span>
                {me.flatNumber && <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[13px] font-bold text-amber-950">ফ্ল্যাট {me.flatNumber}</span>}
                {me.flatNumber && <span className="glass rounded-full px-2.5 py-0.5 text-[13px] font-bold">রুম {me.roomName}{myFloor > 0 ? ` · ${floorLabel(myFloor)}` : ""}</span>}
                <span className="glass rounded-full px-2.5 py-0.5 text-[13px] font-bold">মাসিক ভাড়া {money(me.rent)}</span>
              </p>
            </div>
          </div>
          <button className="glass inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 py-2 font-bold transition hover:bg-white/25 active:scale-[0.97]" onClick={() => {
            // Logout-এ সব form-এর লেখা মুছে যাবে — পরের জন login
            // করে আগের জনের টাকার তথ্য/অভিযোগ/মিল পছন্দ দেখবেন না।
            setUsername(""); setPin("");
            setCategory("রক্ষণাবেক্ষণ"); setDescription("");
            setMrAmount(""); setMrMethod("bkash"); setMrTrxId("");
            setMrSender(""); setMrNote(""); setMrBusy(false);
            setMealDate(todayISO()); setMealBusy(false);
            onLogout();
          }}>
            <LogOut size={16} /> লগআউট
          </button>
        </div>
      </div>

      <div className="stagger grid grid-cols-2 gap-2 sm:gap-3">
        <StatCard icon={HandCoins} label="মোট পরিশোধ করেছেন" value={money(totalPaid)}
          tile="from-emerald-500 to-green-600 shadow-emerald-500/35" glow="bg-emerald-300/30" />
        <StatCard icon={currentDue > 0 ? AlertTriangle : BadgeCheck}
          label={currentDue < 0 ? "আপনার অগ্রিম আছে" : "বর্তমান বকেয়া"} value={money(currentDue)}
          sub={currentDue > 0 ? "জমা দেওয়ার অনুরোধ রইল" : "হিসাব পরিষ্কার আছে"}
          tile={currentDue > 0 ? "from-rose-500 to-red-600 shadow-red-500/35" : "from-teal-500 to-emerald-600 shadow-emerald-600/35"}
          glow={currentDue > 0 ? "bg-rose-300/30" : "bg-emerald-300/30"} />
      </div>

      {currentEntry && (() => {
        const e = currentEntry;
        const m = state.months.find((x: BillingMonth) => x.id === e.monthId);
        const due = dueOf(e);
        return (
          <div className={cardCls}>
            <h2 className="mb-2 flex items-center gap-2.5 text-lg font-bold text-slate-900">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow"><CalendarDays size={18} /></span>
              {(m && (m.year !== new Date().getFullYear() || m.month !== new Date().getMonth() + 1) ? "সর্বশেষ মাসের হিসাব" : "এই মাসের হিসাব")}{m ? ` — ${monthLabel(m.year, m.month)}` : ""}
            </h2>
            {m?.dueDate && due > 0 && (
              <p className="mb-3 font-medium text-red-700">জমা দেওয়ার শেষ তারিখ: {fmtDate(m.dueDate)}</p>
            )}
            <dl className="space-y-1.5 text-[15px]">
              {[
                [e.previousDue < 0 ? "পূর্বের অগ্রিম" : "পূর্বের বকেয়া", money(e.previousDue)],
                ["রানিং মাসের ভাড়া", money(e.runningRent)],
                ["ওয়াইফাই বিল", money(e.wifiBill)],
                [`ডাইনিং চার্জ (${diningBreakdown(e, m?.mealRate || 0)})`, money(diningOf(e))],
                ["আপনি দিয়েছেন", money(paidOf(e))],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-dashed border-slate-200 pb-1.5">
                  <dt className="text-slate-600">{k}</dt><dd className="font-semibold text-slate-900">{v}</dd>
                </div>
              ))}
              <div className="flex justify-between pt-1 text-lg font-bold">
                <dt>{due < 0 ? "আপনার অগ্রিম" : "বাকি আছে"}</dt>
                <dd className={due > 0 ? "text-red-700" : "text-emerald-700"}>{money(due)}</dd>
              </div>
            </dl>
            {(state.settings.phone || state.settings.whatsapp) && (
              <div className="mt-4 flex flex-wrap gap-2">
                {state.settings.phone && (
                  <a href={`tel:${state.settings.phone}`} className={`${btnGhost} flex-1`}>
                    <Phone size={16} /> অফিসে কল করুন
                  </a>
                )}
                {state.settings.whatsapp && (
                  <a href={waLink(state.settings.whatsapp)} target="_blank" rel="noreferrer" className={`${btnGhost} flex-1`}>
                    <MessageCircle size={16} /> WhatsApp
                  </a>
                )}
              </div>
            )}
          </div>
        );
      })()}

      <div className={cardCls}>
        <h2 className="mb-1 flex items-center gap-2.5 text-lg font-bold text-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-600 text-white shadow"><UtensilsCrossed size={18} /></span>
          মিল — দুপুর / রাত
        </h2>
        {!me.dining ? (
          <p className="text-[15px] leading-relaxed text-slate-600">
            আপনার ডাইনিং বন্ধ আছে, তাই মিল বন্ধ/চালু করা যাবে না। ডাইনিং চালু করতে অফিসে যোগাযোগ করুন।
          </p>
        ) : (
          <>
            <p className="mb-4 text-[15px] leading-relaxed text-slate-600">
              মিল <b className="text-slate-900">auto চালু</b> থাকে — প্রতিদিন দুপুর+রাত নিজে থেকে জমে।
              <br />
              যেদিন খাবেন না, তারিখ বেছে শুধু সেই বেলার মিল বন্ধ করে দিন।
            </p>
            <label className="mb-3 block max-w-xs">
              <span className={labelClsCompact}>কোন তারিখের মিল?</span>
              <input className={inputClsCompact} type="date" value={selMealDate}
                min={today} max={addDaysISO(today, 62)}
                onChange={(e) => setMealDate(e.target.value || today)} />
            </label>
            {selLocked ? (
              <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-[15px] font-medium text-amber-900 ring-1 ring-amber-200">
                {monthLabel(selY, selM)} মাসের হিসাব লক করা আছে, তাই এই তারিখের মিল
                বন্ধ/চালু করা যাবে না। দরকার হলে অফিসে জানান।
              </p>
            ) : selDiningOff ? (
              <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-[15px] font-medium text-amber-900 ring-1 ring-amber-200">
                এই মাসে আপনার ডাইনিং বন্ধ আছে, তাই মিল বন্ধ/চালু করা যাবে না।
                অফিসে যোগাযোগ করুন।
              </p>
            ) : (
              <>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {([
                    { label: "দুপুরের মিল", on: selLunch,
                      toggle: () => onMeal(selMealDate, !selLunch, selDinner) },
                    { label: "রাতের মিল", on: selDinner,
                      toggle: () => onMeal(selMealDate, selLunch, !selDinner) },
                  ]).map((t) => (
                    <button key={t.label} type="button" disabled={mealBusy}
                      onClick={async () => {
                        setMealBusy(true);
                        await t.toggle();
                        setMealBusy(false);
                      }}
                      className={`min-h-[48px] rounded-xl px-3.5 py-2 text-left transition active:scale-[0.98] disabled:opacity-50 ${
                        t.on
                          ? "bg-gradient-to-r from-orange-500 to-amber-600 text-white shadow-lg shadow-orange-500/30"
                          : "border border-slate-300 bg-slate-50 text-slate-500 shadow-sm"}`}>
                      <span className="block text-[16px] font-bold">{t.label}</span>
                      <span className="block text-sm font-medium opacity-90">
                        {t.on ? "চালু আছে — বন্ধ করতে চাপুন" : "বন্ধ আছে — চালু করতে চাপুন"}
                      </span>
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-[15px] font-medium text-emerald-800">
                  {fmtDate(selMealDate)}{selMealDate === today ? " (আজ)" : ""} —{" "}
                  {!selLunch && !selDinner ? "দুপুর+রাত দুটোই বন্ধ"
                    : !selLunch ? "দুপুর বন্ধ, রাত চালু"
                    : !selDinner ? "রাত বন্ধ, দুপুর চালু"
                    : "দুপুর+রাত দুটোই চালু"}{" "}
                  ({bnNum((selLunch ? 1 : 0) + (selDinner ? 1 : 0))} মিল)
                  {mealBusy ? " · জমা হচ্ছে…" : ""}
                </p>
              </>
            )}
            {upcomingOffMeals.length > 0 && (
              <div className="mt-4">
                <p className="mb-1.5 text-sm font-bold text-slate-700">
                  সামনে যেসব মিল বন্ধ করা আছে
                </p>
                <ul className="grid gap-1.5 sm:grid-cols-2">
                  {upcomingOffMeals.map((x) => (
                    <li key={x.id}>
                      <button type="button" onClick={() => setMealDate(x.date)}
                        className="flex w-full items-center justify-between rounded-xl bg-rose-50 px-3.5 py-2 text-[15px] ring-1 ring-rose-100 transition hover:bg-rose-100 active:scale-[0.98]">
                        <span className="text-slate-700">
                          {fmtDate(x.date)}{x.date === today ? " (আজ)" : ""}
                        </span>
                        <b className="text-rose-800">{mealOffLabel(x)}</b>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
        <p className="mt-4 border-t border-dashed border-slate-200 pt-3 text-[15px] leading-relaxed text-slate-700">
          {accountMealTotal !== null ? (
            <>
              {monthLabel(todayY, todayM)} মাসে হিসাবে মোট{" "}
              <b className="text-slate-900">{bnNum(accountMealTotal)} মিল</b>
              {" "}· auto/পোর্টাল <b className="text-slate-900">{bnNum(thisMonthMealTotal)} মিল</b>
              {mealMonth && (mealEntry?.diningEnabled === false
                ? <> · ডাইনিং বন্ধ, তাই ডাইনিং চার্জ নেই</>
                : <> · ডাইনিং চার্জ <b className="text-slate-900">{money(accountMealTotal * mealMonth.mealRate)}</b> ({bnNum(accountMealTotal)} মিল × {money(mealMonth.mealRate)})</>)}
              {accountMealTotal !== thisMonthMealTotal &&
                <span className="block text-sm text-slate-500">
                  হিসাবে মিল সংখ্যাটা অফিস থেকে হাতে বসানো/ঠিক করা থাকতে পারে —
                  ডাইনিং চার্জ হিসাবের মোট মিল দিয়েই হয়। অমিল থাকলে অফিসে জানান।
                </span>}
            </>
          ) : (
            <>
              {monthLabel(todayY, todayM)} মাসে auto/পোর্টাল মোট{" "}
              <b className="text-slate-900">{bnNum(thisMonthMealTotal)} মিল</b>
              {mealMonth && thisMonthMealTotal > 0 &&
                <> · ডাইনিং চার্জ প্রায় <b className="text-slate-900">{money(thisMonthMealTotal * mealMonth.mealRate)}</b> ({bnNum(thisMonthMealTotal)} মিল × {money(mealMonth.mealRate)})</>}
              <span className="block text-sm text-slate-500">
                এই মাসের হিসাবে মিল এখনো বসেনি — হিসাব শুরু হলে
                auto/পোর্টালের মোট মিল হিসাবেই বসে যাবে।
              </span>
            </>
          )}
        </p>
        {thisMonthMeals.length > 0 && (
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {thisMonthMeals.map((x) => (
              <li key={x.id} className="flex items-center justify-between rounded-xl bg-orange-50/80 px-3.5 py-2 text-[15px] ring-1 ring-orange-100">
                <span className="text-slate-700">{fmtDate(x.date)}{x.date === today ? " (আজ)" : ""}{mealOffLabel(x) ? ` · ${mealOffLabel(x)}` : ""}</span>
                <b className="text-orange-900">{bnNum(x.count)} মিল</b>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={cardCls}>
        <h2 className="mb-1 flex items-center gap-2.5 text-lg font-bold text-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-green-600 text-white shadow"><HandCoins size={18} /></span>
          Send Money Request
        </h2>
        <p className="mb-4 text-[15px] leading-relaxed text-slate-600">
          বিকাশ/নগদে টাকা পাঠিয়ে থাকলে এখান থেকে transaction ID দিয়ে Admin-দের জানান।
          Admin যাচাই করে approve করলেই টাকাটা আপনার হিসাবে যোগ হবে ও রশিদ তৈরি হবে।
        </p>
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault();
          const amount = Math.floor(Number(
            mrAmount.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))
              .replace(/[^0-9.]/g, "")) || 0);
          if (amount <= 0) { showToast("টাকার পরিমাণ ঠিকমতো বসান।"); return; }
          if (mrTrxId.trim().length < 4) { showToast("Transaction ID ঠিকমতো বসান — বিকাশ/নগদের message-এ ID-টা পাবেন।"); return; }
          if (digitsOf(mrSender).length < 6) { showToast("যে নম্বর থেকে টাকা পাঠিয়েছেন সেই নম্বরটা বসান।"); return; }
          setMrBusy(true);
          const ok = await onMoneyRequest(amount, mrMethod, mrTrxId.trim(), enDigits(mrSender.trim()), mrNote.trim());
          setMrBusy(false);
          if (ok) { setMrAmount(""); setMrTrxId(""); setMrSender(""); setMrNote(""); }
        }}>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            <Field label="টাকার পরিমাণ (৳)">
              <input className={inputCls} inputMode="numeric" value={mrAmount}
                placeholder="যেমন ২,৫০০" onChange={(e) => setMrAmount(e.target.value)} />
            </Field>
            <Field label="মাধ্যম">
              <select className={inputCls} value={mrMethod}
                onChange={(e) => setMrMethod(e.target.value as "bkash" | "nagad")}>
                <option value="bkash">বিকাশ</option>
                <option value="nagad">নগদ (Nagad)</option>
              </select>
            </Field>
            <Field label="Transaction ID">
              <input className={inputCls} value={mrTrxId}
                placeholder="বিকাশ/নগদের message-এর ID"
                onChange={(e) => setMrTrxId(e.target.value)} />
            </Field>
            <Field label="পাঠানো নম্বর">
              <input className={inputCls} inputMode="tel" value={mrSender}
                placeholder="যে নম্বর থেকে পাঠিয়েছেন"
                onChange={(e) => setMrSender(e.target.value)} />
            </Field>
          </div>
          <Field label="মন্তব্য (চাইলে)">
            <input className={inputCls} value={mrNote}
              placeholder="যেমন এই মাসের ভাড়া"
              onChange={(e) => setMrNote(e.target.value)} />
          </Field>
          <button type="submit" className={btnPrimary} disabled={mrBusy}>
            {mrBusy ? "পাঠানো হচ্ছে…" : <>Send Money Request পাঠান <ArrowRight size={16} /></>}
          </button>
        </form>
        {myMoneyRequests.length > 0 && (
          <ul className="mt-5 space-y-3">
            {myMoneyRequests.map((r: MoneyRequest) => (
              <li key={r.id} className="rounded-xl border border-slate-200 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b className="text-slate-900">{money(r.amount)} · {methodLabel(r.method)}</b>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                    r.status === "approved" ? "bg-emerald-100 text-emerald-800"
                    : r.status === "rejected" ? "bg-slate-200 text-slate-700"
                    : "bg-amber-100 text-amber-800"}`}>
                    {MONEY_REQUEST_STATUS[r.status]}
                  </span>
                </div>
                <p className="mt-1 text-slate-700">
                  Transaction ID: <b className="font-mono">{r.trxId}</b> · পাঠানো নম্বর {r.senderNumber}
                  {r.note && ` · ${r.note}`}
                </p>
                <p className="text-sm text-slate-500">
                  {fmtDateTime(r.createdAt)}
                  {r.status === "approved" && r.receiptNo && ` · রশিদ ${r.receiptNo} — টাকা হিসাবে যোগ হয়েছে`}
                  {r.status === "rejected" && " · Admin বাতিল করেছেন — দরকার হলে অফিসে যোগাযোগ করুন"}
                  {r.status === "pending" && " · Admin-এর যাচাইয়ের অপেক্ষায়"}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className={cardCls}>
        <h2 className="mb-3 flex items-center gap-2.5 text-lg font-bold text-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow"><ClipboardList size={18} /></span>
          মাসে মাসে হিসাব
        </h2>
        {myEntries.length === 0 ? (
          <p className="text-slate-600">এখনো কোনো মাসের হিসাব তৈরি হয়নি।</p>
        ) : (
          <MonthlyEntries entries={myEntries} state={state} paidOf={paidOf}
            diningOf={diningOf} dueOf={dueOf} />
        )}
      </div>

      <div className={cardCls}>
        <h2 className="mb-3 flex items-center gap-2.5 text-lg font-bold text-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-green-600 text-white shadow"><Receipt size={18} /></span>
          আমার পরিশোধের তালিকা
        </h2>
        {myPayments.length === 0 ? (
          <p className="text-slate-600">এখনো কোনো পরিশোধের রেকর্ড নেই।</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {myPayments.map((p: Payment) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-slate-700">
                  {fmtDate(p.date)} · {methodLabel(p.method)}
                  {p.trxId && ` · TrxID ${p.trxId}`}
                  <span className="block text-sm text-slate-500">রশিদ {p.receiptNo} · গ্রহণ করেছেন {p.receivedBy}</span>
                </span>
                <b className="text-emerald-700">{money(p.amount)}</b>
              </li>
            ))}
          </ul>
        )}
      </div>

      {(
        <div className={cardCls}>
          <h2 className="mb-3 flex items-center gap-2.5 text-lg font-bold text-slate-900">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow"><Bell size={18} /></span>
            নোটিশ
          </h2>
          {state.notices.length === 0 ? (
            <p className="text-slate-600">এখন কোনো নোটিশ নেই। অফিস থেকে ঘোষণা দিলে এখানে দেখা যাবে।</p>
          ) : (
          <div className="space-y-3">
            {[...state.notices]
              .sort((a: any, b: any) => String(b.createdAt).localeCompare(String(a.createdAt)))
              .map((n: any) => (
              <div key={n.id} className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50/70 p-4 pl-5 ring-1 ring-amber-100">
                <span aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-amber-400 to-orange-600" />
                <b className="text-slate-900">{n.title}</b>
                <p className="text-sm text-slate-500">{fmtDateTime(n.createdAt)}</p>
                {n.body && <p className="mt-1 whitespace-pre-wrap text-slate-700">{n.body}</p>}
              </div>
            ))}
          </div>
          )}
        </div>
      )}

      <div className={cardCls}>
        <h2 className="mb-3 flex items-center gap-2.5 text-lg font-bold text-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-red-600 text-white shadow"><Mailbox size={18} /></span>
          চিঠি বক্স
        </h2>
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault();
          if (!description.trim() || ticketBusy) return;
          setTicketBusy(true);
          const ok = await onTicket(category, description.trim());
          setTicketBusy(false);
          if (ok !== false) setDescription("");
        }}>
          <Field label="বিষয়">
            <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option>রক্ষণাবেক্ষণ</option>
              <option>ওয়াইফাই</option>
              <option>ডাইনিং</option>
              <option>অন্যান্য</option>
            </select>
          </Field>
          <Field label="বিস্তারিত লিখুন">
            <textarea className={inputCls} rows={3} value={description} required
              onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <button type="submit" disabled={ticketBusy} className={btnAccent}>{ticketBusy ? "পাঠানো হচ্ছে…" : "পাঠান"} <ArrowRight size={16} /></button>
        </form>
        {myTickets.length > 0 && (
          <ul className="mt-5 space-y-3">
            {myTickets.map((t: Ticket) => (
              <li key={t.id} className="rounded-xl border border-slate-200 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b className="text-slate-900">{t.category}</b>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                    t.status === "resolved" ? "bg-emerald-100 text-emerald-800"
                    : t.status === "ongoing" ? "bg-sky-100 text-sky-800"
                    : "bg-amber-100 text-amber-800"}`}>
                    {TICKET_STATUS[t.status]}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-slate-700">{t.description}</p>
                <p className="text-sm text-slate-500">{fmtDateTime(t.createdAt)}</p>
                {t.editorNote && <p className="mt-1 text-sm text-teal-900">অফিসের মন্তব্য: {t.editorNote}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="flex items-center gap-1.5 text-sm text-slate-500">
        <CheckCircle2 size={15} /> এখানে শুধু আপনার নিজের হিসাবই দেখা যায়।
      </p>
    </div>
  );
}
