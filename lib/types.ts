/** মাত্র দুইটা ভূমিকা, সংখ্যা নির্দিষ্ট নয়: Admin ও Moderator দুজনেই
 *  হিসাবের সব কাজ পারবেন; শুধু Admin নতুন Admin/Moderator নিয়োগ,
 *  ভূমিকা বদল ও কাউকে বন্ধ/চালু করতে পারবেন। */
export type Actor = "Admin" | "Moderator";

export interface Settings {
  address: string;
  phone: string;
  whatsapp: string;
  pin: string; // common boarder PIN, set by Admin/Moderator (empty = not set yet).
  // In cloud mode the PIN itself never leaves the database (bcrypt hash);
  // pinSet only records that one exists so the UI can show its status.
  pinSet?: boolean;
  // পুরো বাসার মোট সিট (Admin/Moderator একবার বসান)। খালি সিট =
  // মোট সিট − সক্রিয় বর্ডার, সবসময় auto হিসাব। 0 = এখনো বসানো হয়নি,
  // তখন public page-এ সংখ্যা দেখায় না (invented সংখ্যা নয়)।
  totalSeats: number;
}

/** Boarder-centric model: a boarder carries their flat number (e.g. 603)
 *  and room name inside the flat (A/B/C). Floor → flat → room → boarder
 *  arrangement is derived from these two fields; there is no separate
 *  room/seat inventory to maintain. */
export interface Boarder {
  id: string;
  code: string;
  name: string;
  mobile: string; // WhatsApp নম্বর
  // Facebook profile link (মালিকের নির্দেশ 2026-12-25) — icon-এ
  // click করলেই তাঁর Facebook খুলবে। পুরনো তথ্যে না থাকলে ""।
  facebook: string;
  // NID নম্বর — পরে লোকটাকে ধরার জন্য রেখে দেওয়া (2026-12-25)।
  nid: string;
  // বর্ডারের ছবি (মালিকের নির্দেশ 2026-12-26): ছোট করে বানানো
  // JPEG data URL (সর্বোচ্চ ~২০০px), যাতে app_state ভারী না হয়।
  // পুরনো তথ্যে না থাকলে "" — তখন নামের প্রথম অক্ষর দেখায়।
  photo: string;
  emergency: string;
  joinDate: string;
  leaveDate: string;
  flatNumber: string;
  roomName: string;
  rent: number;
  wifi: boolean;
  dining: boolean;
  deposit: number;
  status: "active" | "left";
  remarks: string;
}

export interface BillingMonth {
  id: string;
  year: number;
  month: number; // 1-12
  mealRate: number;
  wifiAmount: number;
  dueDate: string;
  locked: boolean;
}

export interface BillingEntry {
  id: string;
  monthId: string;
  boarderId: string;
  flatSnapshot: string;
  roomSnapshot: string;
  previousDue: number;
  runningRent: number;
  wifiBill: number;
  mealCount: number;
  /** Snapshot of the boarder's dining toggle for this month.
   *  Undefined on legacy entries = dining charge applies. */
  diningEnabled?: boolean;
  remarks: string;
  signature: string;
  signerRole: string;
  signedAt: string;
}

export interface Payment {
  id: string;
  monthId: string;
  boarderId: string;
  date: string;
  amount: number;
  method: "cash" | "bkash" | "nagad";
  trxId: string;
  receivedBy: string;
  receiptNo: string;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  createdBy: string;
}

export interface Ticket {
  id: string;
  boarderId: string;
  locationSnapshot: string;
  category: string;
  description: string;
  status: "pending" | "ongoing" | "resolved";
  editorNote: string;
  createdAt: string;
  updatedAt: string;
}

/** বাসার খরচ (মালিকের সিদ্ধান্ত 2026-12-25): বাজার, গ্যাস, মেরামত
 *  ইত্যাদি। তারিখ অনুযায়ী মাসে পড়ে; আয় (ওই মাসের আদায়) থেকে
 *  খরচ বাদ দিয়ে বাকি দেখানো হয়। */
export interface Expense {
  id: string;
  date: string; // YYYY-MM-DD
  category: string; // বাজার / গ্যাস / মেরামত / বিদ্যুৎ / পানি / ওয়াইফাই / অন্যান্য
  description: string;
  amount: number;
  spentBy: string; // login করা ব্যক্তির নাম (auto)
  createdAt: string;
  updatedAt: string;
}

/** Send Money Request (মালিকের নির্দেশ 2026-12-26): বর্ডার বিকাশ/নগদে
 *  টাকা পাঠিয়ে transaction ID দিয়ে পোর্টাল থেকে request পাঠান;
 *  Admin/Moderator ID মিলিয়ে approve করলে আদায় হিসেবে যোগ হয় ও
 *  রশিদ তৈরি হয়, বাতিল করলে হিসাব বদলায় না। একই transaction ID
 *  দুইবার approve করা যায় না। */
export interface MoneyRequest {
  id: string;
  boarderId: string;
  locationSnapshot: string;
  amount: number;
  method: "bkash" | "nagad";
  trxId: string;
  senderNumber: string; // যে নম্বর থেকে টাকা পাঠিয়েছেন
  note: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  updatedAt: string;
  reviewedBy: string; // approve/বাতিল যিনি করলেন তাঁর নাম
  reviewedAt: string;
  receiptNo: string; // approve হলে তৈরি রশিদের নম্বর
  monthId: string; // approve হলে কোন মাসের হিসাবে যোগ হলো
}

/** পোর্টাল থেকে দেওয়া প্রতিদিনের মিল (মালিকের নির্দেশ 2026-12-26):
 *  বর্ডার নিজে পোর্টালে আজকের মিল সংখ্যা (০–৩) দেন, একই দিনে
 *  বদলানো যায়। জমা/বদলের পরিমাণটুকু (delta) ওই মাসের হিসাবের
 *  মিল সংখ্যায় auto যোগ/বিয়োগ হয় — Admin হাতে মিল সংখ্যা ঠিক
 *  করে দিলেও পরের মিলে তা মুছে যায় না। মাসের হিসাব তখনো শুরু
 *  না হলে মিল জমা থাকে, হিসাব শুরু হলে মোটটা বসে যায়। */
export interface MealEntry {
  id: string;
  boarderId: string;
  date: string; // YYYY-MM-DD
  count: number; // 0-3
  createdAt: string;
  updatedAt: string;
}

/** বর্ডার registration request (মালিকের নির্দেশ 2026-12-26): নতুন
 *  বর্ডার নিজে public page থেকে admin-এর "বর্ডার যোগ করুন"
 *  form-এর সব ঘর পূরণ করে request পাঠান; request চিঠি বক্সে
 *  box-এ আসে। Admin/Moderator approve করলে বর্ডার তালিকায়
 *  যোগ হয় ও WhatsApp-এ তাঁর User ID + common PIN পাঠানোর
 *  ধাপ আসে (PIN কোথাও সংরক্ষণ হয় না), বাতিল করলে যোগ হয় না। */
export interface RegistrationRequest {
  id: string;
  name: string;
  mobile: string; // WhatsApp নম্বর
  facebook: string;
  nid: string;
  photo: string;
  emergency: string;
  joinDate: string;
  flatNumber: string;
  roomName: string;
  rent: number;
  wifi: boolean;
  dining: boolean;
  deposit: number;
  remarks: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  updatedAt: string;
  reviewedBy: string;
  reviewedAt: string;
  boarderId: string; // approve হলে তৈরি বর্ডারের id
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  summary: string;
  oldValue: string;
  newValue: string;
}

export interface AppState {
  version: number;
  settings: Settings;
  boarders: Boarder[];
  months: BillingMonth[];
  entries: BillingEntry[];
  payments: Payment[];
  notices: Notice[];
  tickets: Ticket[];
  expenses: Expense[];
  moneyRequests: MoneyRequest[];
  mealEntries: MealEntry[];
  registrationRequests: RegistrationRequest[];
  audit: AuditEntry[];
  boarderCounter: number;
  receiptCounter: number;
}
