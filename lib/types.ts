export type Actor = "Super Admin" | "Editor 1" | "Editor 2";

export interface Settings {
  address: string;
  phone: string;
  whatsapp: string;
  pin: string; // common boarder PIN, set by Super Admin (empty = not set yet).
  // In cloud mode the PIN itself never leaves the database (bcrypt hash);
  // pinSet only records that one exists so the UI can show its status.
  pinSet?: boolean;
  vacancyInfo: string; // editor-written public vacancy note (empty = ask to contact)
}

/** Boarder-centric model: a boarder carries their flat number (e.g. 603)
 *  and room name inside the flat (A/B/C). Floor → flat → room → boarder
 *  arrangement is derived from these two fields; there is no separate
 *  room/seat inventory to maintain. */
export interface Boarder {
  id: string;
  code: string;
  name: string;
  mobile: string;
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
  audit: AuditEntry[];
  boarderCounter: number;
  receiptCounter: number;
}
