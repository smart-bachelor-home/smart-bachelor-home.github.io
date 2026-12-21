export type Actor = "Super Admin" | "Editor 1" | "Editor 2";

export interface Settings {
  address: string;
  phone: string;
  whatsapp: string;
  pin: string; // common boarder PIN, set by Super Admin (empty = not set yet)
}

export interface Room {
  id: string;
  number: string;
  name: string;
  type: string;
  wholeRoom: boolean;
  attachedBath: boolean;
  balcony: boolean;
  furnished: string;
  notes: string;
  archived: boolean;
}

export interface Seat {
  id: string;
  roomId: string;
  label: string;
  rent: number;
  boarderId: string | null;
}

export interface Boarder {
  id: string;
  code: string;
  name: string;
  mobile: string;
  emergency: string;
  joinDate: string;
  leaveDate: string;
  rent: number;
  wifi: boolean;
  dining: boolean;
  deposit: number;
  status: "active" | "left";
  remarks: string;
  roomId: string | null;
  seatId: string | null;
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
  roomSnapshot: string;
  seatSnapshot: string;
  previousDue: number;
  runningRent: number;
  wifiBill: number;
  mealCount: number;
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
  roomNumber: string;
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
  rooms: Room[];
  seats: Seat[];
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
