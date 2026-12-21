"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BedDouble, Bell, Building2, CalendarDays, CheckCircle2, ClipboardList,
  Download, FileText, Home, KeyRound, LayoutDashboard, LogOut, MapPin,
  MessageCircle, Pencil, Phone, Plus, Printer, Receipt, ScrollText,
  Settings as SettingsIcon, Share2, ShieldCheck, Trash2, UserRound,
  Users, UtensilsCrossed, Wifi, Wrench, X,
} from "lucide-react";
import type {
  Actor, AppState, AuditEntry, BillingEntry, BillingMonth, Boarder,
  Payment, Room, Seat, Ticket,
} from "@/lib/types";
import {
  bnNum, floorLabel, floorOf, fmtDate, fmtDateTime, money, monthLabel,
  todayISO, uid,
} from "@/lib/utils";

const STORAGE_KEY = "smart-bachelor-home-v1";
const ACTORS: Actor[] = ["Super Admin", "Editor 1", "Editor 2"];

function initialState(): AppState {
  const now = new Date();
  return {
    version: 1,
    settings: { address: "", phone: "", whatsapp: "", pin: "" },
    rooms: [], seats: [], boarders: [],
    months: [{
      id: uid(), year: now.getFullYear(), month: now.getMonth() + 1,
      mealRate: 0, wifiAmount: 0, dueDate: "", locked: false,
    }],
    entries: [], payments: [], notices: [], tickets: [], audit: [],
    boarderCounter: 0, receiptCounter: 0,
  };
}

type View = "home" | "editor" | "portal";
type Tab = "overview" | "rooms" | "boarders" | "ledger" | "notices" | "tickets" | "audit" | "settings";

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-[15px] outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-100";
const labelCls = "mb-1 block text-sm font-medium text-slate-700";
const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-teal-800 px-4 py-2.5 font-semibold text-white transition hover:bg-teal-900 disabled:opacity-50";
const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50";
const cardCls = "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {children}
    </label>
  );
}

function Modal({ title, onClose, children, wide }: {
  title: string; onClose: () => void; children: React.ReactNode; wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
      <div className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">{title}</h3>
          <button onClick={onClose} aria-label="বন্ধ করুন" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>
        {children}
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
  const [toast, setToast] = useState("");
  const [monthId, setMonthId] = useState<string>("");
  const [portalBoarderId, setPortalBoarderId] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AppState;
        if (parsed && parsed.version === 1) setState(parsed);
      }
    } catch { /* keep zero state */ }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state, loaded]);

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
      if (audit) {
        const entry: AuditEntry = {
          id: uid(), at: new Date().toISOString(),
          actor: audit.actorName || actor || "—",
          summary: audit.summary,
          oldValue: audit.oldValue || "", newValue: audit.newValue || "",
        };
        next.audit = [entry, ...next.audit].slice(0, 1000);
      }
      return next;
    });
  };

  const month: BillingMonth | undefined =
    state.months.find((m) => m.id === monthId) || state.months[0];
  const activeRooms = state.rooms.filter((r) => !r.archived);
  const activeBoarders = state.boarders.filter((b) => b.status === "active");
  const roomById = (id: string | null) => state.rooms.find((r) => r.id === id);
  const boarderById = (id: string | null) => state.boarders.find((b) => b.id === id);
  const seatsOfRoom = (roomId: string) => state.seats.filter((s) => s.roomId === roomId);
  const vacantSeats = state.seats.filter(
    (s) => !s.boarderId && activeRooms.some((r) => r.id === s.roomId)
  );

  const paidOf = (entry: BillingEntry) =>
    state.payments
      .filter((p) => p.monthId === entry.monthId && p.boarderId === entry.boarderId)
      .reduce((sum, p) => sum + p.amount, 0);
  const diningOf = (entry: BillingEntry) => {
    const m = state.months.find((x) => x.id === entry.monthId);
    return entry.mealCount * (m ? m.mealRate : 0);
  };
  const dueOf = (entry: BillingEntry) =>
    entry.previousDue + entry.runningRent + entry.wifiBill + diningOf(entry) - paidOf(entry);

  /** Ensure every active boarder has a ledger entry for the given month. */
  const ensureEntries = (s: AppState, m: BillingMonth): AppState => {
    const prevMonths = s.months
      .filter((x) => x.year < m.year || (x.year === m.year && x.month < m.month))
      .sort((a, b) => b.year - a.year || b.month - a.month);
    for (const b of s.boarders.filter((x) => x.status === "active")) {
      if (s.entries.some((e) => e.monthId === m.id && e.boarderId === b.id)) continue;
      let previousDue = 0;
      if (prevMonths.length) {
        const prevEntry = s.entries.find(
          (e) => e.monthId === prevMonths[0].id && e.boarderId === b.id
        );
        if (prevEntry) {
          const paid = s.payments
            .filter((p) => p.monthId === prevEntry.monthId && p.boarderId === b.id)
            .reduce((sum, p) => sum + p.amount, 0);
          previousDue =
            prevEntry.previousDue + prevEntry.runningRent + prevEntry.wifiBill +
            prevEntry.mealCount * prevMonths[0].mealRate - paid;
        }
      }
      const room = s.rooms.find((r) => r.id === b.roomId);
      const seat = s.seats.find((x) => x.id === b.seatId);
      s.entries.push({
        id: uid(), monthId: m.id, boarderId: b.id,
        roomSnapshot: room ? room.number : "", seatSnapshot: seat ? seat.label : "",
        previousDue, runningRent: b.rent,
        wifiBill: b.wifi ? m.wifiAmount : 0, mealCount: 0, remarks: "",
        signature: "", signerRole: "", signedAt: "",
      });
    }
    return s;
  };

  // ---------- Room / seat / boarder actions ----------
  const [roomModal, setRoomModal] = useState<Room | "new" | null>(null);
  const [roomDetailId, setRoomDetailId] = useState<string | null>(null);
  const [boarderModal, setBoarderModal] = useState<Boarder | "new" | null>(null);
  const [boarderPresetSeat, setBoarderPresetSeat] = useState<string | null>(null);

  const saveRoom = (room: Room) => {
    const duplicate = state.rooms.some(
      (r) => r.id !== room.id && !r.archived && r.number.trim() === room.number.trim()
    );
    if (duplicate) { showToast(`রুম নম্বর ${room.number} আগেই আছে। অন্য নম্বর দিন।`); return; }
    const existing = state.rooms.find((r) => r.id === room.id);
    commit((s) => {
      if (existing) s.rooms = s.rooms.map((r) => (r.id === room.id ? room : r));
      else s.rooms.push(room);
      return s;
    }, {
      summary: existing ? `রুম ${room.number} হালনাগাদ` : `নতুন রুম ${room.number} যোগ (${floorLabel(floorOf(room.number))})`,
      oldValue: existing ? `${existing.number} · ${existing.type}` : "",
      newValue: `${room.number} · ${room.type}`,
    });
    setRoomModal(null);
    showToast(existing ? "রুম হালনাগাদ হয়েছে।" : `রুম ${room.number} যোগ হয়েছে — ${floorLabel(floorOf(room.number))}।`);
  };

  const archiveRoom = (room: Room) => {
    if (actor !== "Super Admin") { showToast("শুধু Super Admin রুম মুছতে/আর্কাইভ করতে পারবেন।"); return; }
    if (seatsOfRoom(room.id).some((s) => s.boarderId)) {
      showToast("এই রুমে বর্ডার আছে। আগে বর্ডার সরান।"); return;
    }
    if (!confirm(`রুম ${room.number} আর্কাইভ করবেন?`)) return;
    commit((s) => {
      s.rooms = s.rooms.map((r) => (r.id === room.id ? { ...r, archived: true } : r));
      return s;
    }, { summary: `রুম ${room.number} আর্কাইভ` });
    setRoomDetailId(null);
  };

  const addSeat = (room: Room, rent: number) => {
    const existing = seatsOfRoom(room.id);
    const seat: Seat = {
      id: uid(), roomId: room.id, label: `সিট-${existing.length + 1}`,
      rent, boarderId: null,
    };
    commit((s) => { s.seats.push(seat); return s; },
      { summary: `রুম ${room.number}-এ ${seat.label} যোগ`, newValue: money(rent) });
    showToast(`${seat.label} যোগ হয়েছে।`);
  };

  const updateSeat = (seat: Seat, label: string, rent: number) => {
    commit((s) => {
      s.seats = s.seats.map((x) => (x.id === seat.id ? { ...x, label, rent } : x));
      if (seat.boarderId) {
        s.boarders = s.boarders.map((b) =>
          b.id === seat.boarderId ? { ...b, rent } : b);
        if (month) {
          s.entries = s.entries.map((e) =>
            e.monthId === month.id && e.boarderId === seat.boarderId && !month.locked
              ? { ...e, runningRent: rent } : e);
        }
      }
      return s;
    }, {
      summary: `${label}-এর ভাড়া হালনাগাদ`,
      oldValue: money(seat.rent), newValue: money(rent),
    });
  };

  const removeSeat = (seat: Seat) => {
    if (seat.boarderId) { showToast("এই সিটে বর্ডার আছে। আগে বর্ডার সরান।"); return; }
    if (!confirm(`${seat.label} সরিয়ে ফেলবেন?`)) return;
    commit((s) => { s.seats = s.seats.filter((x) => x.id !== seat.id); return s; },
      { summary: `${seat.label} সরানো হয়েছে` });
  };

  const saveBoarder = (b: Boarder) => {
    const existing = state.boarders.find((x) => x.id === b.id);
    commit((s) => {
      if (!existing) {
        s.boarderCounter += 1;
        b.code = `SBH-${String(s.boarderCounter).padStart(4, "0")}`;
        s.boarders.push(b);
      } else {
        s.boarders = s.boarders.map((x) => (x.id === b.id ? b : x));
      }
      // seat assignment
      s.seats = s.seats.map((seat) => {
        if (seat.boarderId === b.id && seat.id !== b.seatId) return { ...seat, boarderId: null };
        if (seat.id === b.seatId) return { ...seat, boarderId: b.id, rent: b.rent };
        return seat;
      });
      if (month && b.status === "active") {
        s = ensureEntries(s, month);
        if (!month.locked) {
          s.entries = s.entries.map((e) =>
            e.monthId === month.id && e.boarderId === b.id
              ? {
                  ...e, runningRent: b.rent,
                  wifiBill: b.wifi ? month.wifiAmount : 0,
                  roomSnapshot: s.rooms.find((r) => r.id === b.roomId)?.number || e.roomSnapshot,
                  seatSnapshot: s.seats.find((x) => x.id === b.seatId)?.label || e.seatSnapshot,
                }
              : e);
        }
      }
      return s;
    }, {
      summary: existing ? `বর্ডার ${b.name} হালনাগাদ` : `নতুন বর্ডার ${b.name} যোগ`,
      oldValue: existing ? `ভাড়া ${money(existing.rent)}` : "",
      newValue: `ভাড়া ${money(b.rent)}`,
    });
    setBoarderModal(null); setBoarderPresetSeat(null);
    showToast(existing ? "বর্ডারের তথ্য হালনাগাদ হয়েছে।" : "নতুন বর্ডার যোগ হয়েছে।");
  };

  const checkoutBoarder = (b: Boarder) => {
    if (!confirm(`${b.name} চেক-আউট করবেন? পুরোনো হিসাব থেকে যাবে।`)) return;
    commit((s) => {
      s.boarders = s.boarders.map((x) =>
        x.id === b.id ? { ...x, status: "left" as const, leaveDate: todayISO(), seatId: null, roomId: null } : x);
      s.seats = s.seats.map((seat) =>
        seat.boarderId === b.id ? { ...seat, boarderId: null } : seat);
      return s;
    }, { summary: `বর্ডার ${b.name} চেক-আউট` });
    showToast("চেক-আউট সম্পন্ন হয়েছে। সিট খালি হয়েছে।");
  };

  const deleteBoarder = (b: Boarder) => {
    if (actor !== "Super Admin") { showToast("শুধু Super Admin বর্ডার মুছতে পারবেন।"); return; }
    if (!confirm(`${b.name}-এর সব তথ্য মুছে ফেলবেন?`)) return;
    commit((s) => {
      s.boarders = s.boarders.filter((x) => x.id !== b.id);
      s.entries = s.entries.filter((e) => e.boarderId !== b.id);
      s.payments = s.payments.filter((p) => p.boarderId !== b.id);
      s.seats = s.seats.map((seat) =>
        seat.boarderId === b.id ? { ...seat, boarderId: null } : seat);
      return s;
    }, { summary: `বর্ডার ${b.name} মুছে ফেলা হয়েছে` });
  };

  // ---------- Billing actions ----------
  const [ledgerFloor, setLedgerFloor] = useState<string>("all");
  const [ledgerRoom, setLedgerRoom] = useState<string>("all");
  const [paymentFor, setPaymentFor] = useState<BillingEntry | null>(null);
  const [signatureFor, setSignatureFor] = useState<BillingEntry | null>(null);
  const [receipt, setReceipt] = useState<Payment | null>(null);

  const updateEntry = (entry: BillingEntry, patch: Partial<BillingEntry>, summary: string) => {
    if (!month || month.locked) { showToast("এই মাস লক করা আছে।"); return; }
    commit((s) => {
      s.entries = s.entries.map((e) => (e.id === entry.id ? { ...e, ...patch } : e));
      return s;
    }, { summary });
  };

  const saveMonthSettings = (patch: Partial<BillingMonth>) => {
    if (!month) return;
    if (month.locked && patch.locked === undefined) { showToast("এই মাস লক করা আছে।"); return; }
    commit((s) => {
      s.months = s.months.map((m) => (m.id === month.id ? { ...m, ...patch } : m));
      if (patch.wifiAmount !== undefined) {
        s.entries = s.entries.map((e) => {
          if (e.monthId !== month.id) return e;
          const b = s.boarders.find((x) => x.id === e.boarderId);
          return { ...e, wifiBill: b && b.wifi ? patch.wifiAmount! : 0 };
        });
      }
      return s;
    }, {
      summary: `${monthLabel(month.year, month.month)} সেটিংস হালনাগাদ`,
      oldValue: `মিল রেট ${money(month.mealRate)} · ওয়াইফাই ${money(month.wifiAmount)}`,
      newValue: `মিল রেট ${money(patch.mealRate ?? month.mealRate)} · ওয়াইফাই ${money(patch.wifiAmount ?? month.wifiAmount)}`,
    });
    showToast("সেটিংস সংরক্ষিত হয়েছে।");
  };

  const rollover = () => {
    if (!month) return;
    const nextYear = month.month === 12 ? month.year + 1 : month.year;
    const nextMonthNum = month.month === 12 ? 1 : month.month + 1;
    const existing = state.months.find((m) => m.year === nextYear && m.month === nextMonthNum);
    if (existing) { setMonthId(existing.id); showToast("ওই মাস আগেই তৈরি আছে।"); return; }
    const nm: BillingMonth = {
      id: uid(), year: nextYear, month: nextMonthNum,
      mealRate: month.mealRate, wifiAmount: month.wifiAmount, dueDate: "", locked: false,
    };
    commit((s) => {
      s.months.push(nm);
      return ensureEntries(s, nm);
    }, { summary: `নতুন মাস শুরু: ${monthLabel(nextYear, nextMonthNum)}` });
    setMonthId(nm.id);
    showToast(`${monthLabel(nextYear, nextMonthNum)} শুরু হয়েছে। পূর্বের বকেয়া আনা হয়েছে।`);
  };

  const addMonthManual = (year: number, monthNum: number) => {
    const existing = state.months.find((m) => m.year === year && m.month === monthNum);
    if (existing) { setMonthId(existing.id); return; }
    const nm: BillingMonth = {
      id: uid(), year, month: monthNum, mealRate: 0, wifiAmount: 0, dueDate: "", locked: false,
    };
    commit((s) => { s.months.push(nm); return ensureEntries(s, nm); },
      { summary: `মাস যোগ: ${monthLabel(year, monthNum)}` });
    setMonthId(nm.id);
  };

  const toggleLock = () => {
    if (!month) return;
    if (month.locked && actor !== "Super Admin") {
      showToast("শুধু Super Admin মাস আনলক করতে পারবেন।"); return;
    }
    commit((s) => {
      s.months = s.months.map((m) => (m.id === month.id ? { ...m, locked: !m.locked } : m));
      return s;
    }, { summary: `${monthLabel(month.year, month.month)} ${month.locked ? "আনলক" : "লক"} করা হয়েছে` });
  };

  const addPayment = (entry: BillingEntry, amount: number, method: Payment["method"], trxId: string, date: string) => {
    if (!month || month.locked) { showToast("এই মাস লক করা আছে।"); return; }
    let created: Payment | null = null;
    commit((s) => {
      s.receiptCounter += 1;
      created = {
        id: uid(), monthId: month.id, boarderId: entry.boarderId, date,
        amount, method, trxId, receivedBy: actor || "—",
        receiptNo: `SBH-${month.year}${String(month.month).padStart(2, "0")}-${String(s.receiptCounter).padStart(3, "0")}`,
      };
      s.payments.push(created);
      return s;
    }, {
      summary: `আদায়: ${boarderById(entry.boarderId)?.name || ""} ${money(amount)}`,
      newValue: method === "cash" ? "নগদ" : method === "bkash" ? "বিকাশ" : "নগদ (Nagad)",
    });
    setPaymentFor(null);
    setTimeout(() => { if (created) setReceipt(created); }, 50);
    showToast("আদায় সংরক্ষিত হয়েছে। রশিদ তৈরি।");
  };

  const deletePayment = (p: Payment) => {
    if (actor !== "Super Admin") { showToast("শুধু Super Admin আদায় মুছতে পারবেন।"); return; }
    if (!confirm("এই আদায়ের রেকর্ড মুছে ফেলবেন?")) return;
    commit((s) => { s.payments = s.payments.filter((x) => x.id !== p.id); return s; },
      { summary: `আদায় মুছা: ${p.receiptNo} ${money(p.amount)}` });
    setReceipt(null);
  };

  // ---------- Ledger rows / export / share ----------
  const ledgerRows = useMemo(() => {
    if (!month) return [] as BillingEntry[];
    return state.entries
      .filter((e) => e.monthId === month.id)
      .filter((e) => ledgerRoom === "all" || e.roomSnapshot === ledgerRoom)
      .filter((e) => ledgerFloor === "all" || floorOf(e.roomSnapshot) === Number(ledgerFloor))
      .sort((a, b) =>
        a.roomSnapshot.localeCompare(b.roomSnapshot, undefined, { numeric: true }) ||
        a.seatSnapshot.localeCompare(b.seatSnapshot, undefined, { numeric: true }));
  }, [state.entries, month, ledgerRoom, ledgerFloor]);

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
  const kpi = {
    totalSeats: state.seats.filter((s) => activeRooms.some((r) => r.id === s.roomId)).length,
    vacant: vacantSeats.length,
    running: allMonthRows.reduce((s, e) => s + e.runningRent, 0),
    wifi: allMonthRows.reduce((s, e) => s + e.wifiBill, 0),
    dining: allMonthRows.reduce((s, e) => s + diningOf(e), 0),
    paid: allMonthRows.reduce((s, e) => s + paidOf(e), 0),
    due: allMonthRows.reduce((s, e) => s + dueOf(e), 0),
  };

  const ledgerCSV = (): string => {
    if (!month) return "";
    const head = ["ক্রম", "নাম", "আইডি", "বাসা নম্বর", "সিট", "পূর্বের বকেয়া", "রানিং মাস", "ওয়াইফাই বিল", "মিল সংখ্যা", "ডাইনিং চার্জ", "আদায় পরিমাণ", "বর্তমান বকেয়া", "মন্তব্য", "স্বাক্ষর"];
    const lines = ledgerRows.map((e, i) => {
      const b = boarderById(e.boarderId);
      return [i + 1, b?.name || "", b?.code || "", e.roomSnapshot, e.seatSnapshot,
        e.previousDue, e.runningRent, e.wifiBill, e.mealCount, diningOf(e),
        paidOf(e), dueOf(e), e.remarks, e.signature]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",");
    });
    return "\uFEFF" + [head.join(","), ...lines].join("\n");
  };

  const downloadCSV = () => {
    if (!month) return;
    const blob = new Blob([ledgerCSV()], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `smart-bachelor-home-${month.year}-${String(month.month).padStart(2, "0")}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast("Excel/CSV ফাইল ডাউনলোড হয়েছে।");
  };

  const printLedger = () => {
    if (!month) return;
    const w = window.open("", "_blank");
    if (!w) { showToast("পপ-আপ ব্লক হয়েছে। ব্রাউজারে পপ-আপ অনুমতি দিন।"); return; }
    const rows = ledgerRows.map((e, i) => {
      const b = boarderById(e.boarderId);
      const due = dueOf(e);
      return `<tr><td>${i + 1}</td><td>${b?.name || ""}<br><small>${b?.code || ""}</small></td>
        <td>${e.roomSnapshot}<br><small>${e.seatSnapshot}</small></td>
        <td>${e.previousDue}</td><td>${e.runningRent}</td><td>${e.wifiBill}</td>
        <td>${e.mealCount}</td><td>${diningOf(e)}</td><td>${paidOf(e)}</td>
        <td>${due < 0 ? `অগ্রিম ${Math.abs(due)}` : due}</td><td>${e.remarks}</td>
        <td>${e.signature ? `<span class="sig">${e.signature}</span><br><small>${e.signerRole} · ${fmtDate(e.signedAt.slice(0, 10))}</small>` : ""}</td></tr>`;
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
      <p class="sub">মাসিক হিসাব — ${monthLabel(month.year, month.month)}${state.settings.address ? " · " + state.settings.address : ""}</p>
      <table><thead><tr><th>ক্রম</th><th>নাম</th><th>বাসা নম্বর</th><th>পূর্বের বকেয়া</th>
      <th>রানিং মাস</th><th>ওয়াইফাই বিল</th><th>মিল সংখ্যা</th><th>ডাইনিং চার্জ</th>
      <th>আদায় পরিমাণ</th><th>বর্তমান বকেয়া</th><th>মন্তব্য</th><th>স্বাক্ষর</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><td colspan="3">মোট</td><td>${totals.previous}</td><td>${totals.running}</td>
      <td>${totals.wifi}</td><td>${totals.meals}</td><td>${totals.dining}</td>
      <td>${totals.paid}</td><td>${totals.due}</td><td colspan="2"></td></tr></tfoot></table>
      <script>window.onload=()=>window.print()<\/script></body></html>`);
    w.document.close();
  };

  const shareText = (): string => {
    if (!month) return "";
    const lines = ledgerRows.map((e) => {
      const b = boarderById(e.boarderId);
      const due = dueOf(e);
      return `${b?.name || ""} (${e.roomSnapshot}) — আদায় ${money(paidOf(e))}, ${due < 0 ? `অগ্রিম ${money(due)}` : `বকেয়া ${money(due)}`}`;
    });
    return `স্মার্ট ব্যাচেলর হোম\nমাসিক হিসাব — ${monthLabel(month.year, month.month)}\n` +
      `মোট আদায় ${money(totals.paid)} · মোট বকেয়া ${money(totals.due)}\n\n${lines.join("\n")}`;
  };

  const shareLedger = async () => {
    const text = shareText();
    try {
      const file = new File([ledgerCSV()], "smart-bachelor-home-hisab.csv", { type: "text/csv" });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.share && nav.canShare && nav.canShare({ files: [file] })) {
        await nav.share({ title: "স্মার্ট ব্যাচেলর হোম — মাসিক হিসাব", text, files: [file] });
        return;
      }
      if (nav.share) { await nav.share({ title: "স্মার্ট ব্যাচেলর হোম — মাসিক হিসাব", text }); return; }
      throw new Error("no-share");
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(text);
        showToast("শেয়ার অপশন পাওয়া যায়নি — হিসাব কপি হয়েছে, যেখানে খুশি পেস্ট করুন।");
      } catch { showToast("শেয়ার করা যায়নি। ডাউনলোড করে পাঠান।"); }
    }
  };

  const floors = useMemo(() => {
    const set = new Set(activeRooms.map((r) => floorOf(r.number)));
    return [...set].sort((a, b) => b - a);
  }, [activeRooms]);


  const header = (
    <header className="no-print sticky top-0 z-40 bg-[#0b3b4f] text-white shadow">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <button onClick={() => { setView("home"); }} className="flex items-center gap-2.5 text-left">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
            <Building2 size={22} />
          </span>
          <span>
            <span className="block text-lg font-bold leading-tight">স্মার্ট ব্যাচেলর হোম</span>
            <span className="block text-xs text-teal-100">পরিচালিত ব্যাচেলর আবাসন</span>
          </span>
        </button>
        <div className="flex gap-2">
          <button onClick={() => setView("portal")} className="rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold hover:bg-white/20">
            বর্ডার পোর্টাল
          </button>
          <button onClick={() => setView("editor")} className="rounded-lg bg-white px-3 py-2 text-sm font-bold text-[#0b3b4f] hover:bg-teal-50">
            এডিটর লগইন
          </button>
        </div>
      </div>
    </header>
  );

  const toastEl = toast ? (
    <div className="no-print fixed bottom-5 left-1/2 z-[60] w-[92%] max-w-md -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-3 text-center font-medium text-white shadow-xl">
      {toast}
    </div>
  ) : null;

  // ---------- Public landing ----------
  if (view === "home") {
    const facilities = [
      { icon: BedDouble, title: "থাকার ব্যবস্থা", text: "পরিষ্কার ও আরামদায়ক সিট ও রুম, একক ও শেয়ার — দুই ধরনের ব্যবস্থাই রয়েছে।" },
      { icon: UtensilsCrossed, title: "ডাইনিং ব্যবস্থা", text: "প্রতিদিনের খাবারের ব্যবস্থা, মিল অনুযায়ী স্বচ্ছ হিসাব।" },
      { icon: Wifi, title: "হাই-স্পিড ওয়াইফাই", text: "পড়াশোনা ও কাজের জন্য দ্রুতগতির ইন্টারনেট সংযোগ।" },
      { icon: ShieldCheck, title: "নিরাপত্তা ও পরিচ্ছন্নতা", text: "নিরাপদ পরিবেশ ও নিয়মিত পরিচ্ছন্নতা বজায় রাখা হয়।" },
    ];
    return (
      <div className="min-h-screen">
        {header}
        <main className="mx-auto max-w-6xl px-4 pb-16">
          <section className="py-10 text-center sm:py-14">
            <h1 className="text-3xl font-bold text-[#10243e] sm:text-4xl">স্মার্ট ব্যাচেলর হোমে স্বাগতম</h1>
            <p className="mx-auto mt-3 max-w-2xl text-slate-600">
              থাকা, খাওয়া আর ওয়াইফাই — সব সুবিধা এক ঠিকানায়। মাসিক হিসাব সম্পূর্ণ স্বচ্ছ,
              প্রত্যেক বর্ডার নিজের হিসাব নিজেই দেখতে পারেন।
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button className={btnPrimary} onClick={() => setView("portal")}>
                <UserRound size={18} /> বর্ডার পোর্টাল
              </button>
              <button className={btnGhost} onClick={() => setView("editor")}>
                <KeyRound size={18} /> এডিটর লগইন
              </button>
            </div>
          </section>

          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {facilities.map((f) => (
              <div key={f.title} className={cardCls}>
                <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-800">
                  <f.icon size={22} />
                </span>
                <h2 className="font-bold text-slate-900">{f.title}</h2>
                <p className="mt-1 text-sm text-slate-600">{f.text}</p>
              </div>
            ))}
          </section>

          <section className={`${cardCls} mt-6`}>
            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-slate-900">
              <BedDouble size={20} className="text-teal-800" /> খালি সিট
            </h2>
            {activeRooms.length === 0 ? (
              <p className="text-slate-600">রুমের তথ্য শীঘ্রই যোগ করা হবে। বিস্তারিত জানতে যোগাযোগ করুন।</p>
            ) : vacantSeats.length === 0 ? (
              <p className="text-slate-600">এই মুহূর্তে কোনো সিট খালি নেই।</p>
            ) : (
              <div className="space-y-4">
                {floors.map((floor) => {
                  const floorVacant = vacantSeats.filter(
                    (s) => floorOf(roomById(s.roomId)?.number || "") === floor);
                  if (!floorVacant.length) return null;
                  return (
                    <div key={floor}>
                      <h3 className="mb-2 font-semibold text-slate-800">{floorLabel(floor)}</h3>
                      <div className="flex flex-wrap gap-2">
                        {floorVacant.map((s) => (
                          <span key={s.id} className="rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">
                            রুম {roomById(s.roomId)?.number} · {s.label} খালি
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className={`${cardCls} mt-6`}>
            <h2 className="mb-3 text-lg font-bold text-slate-900">যোগাযোগ</h2>
            <div className="space-y-2 text-slate-700">
              {state.settings.address && (
                <p className="flex items-center gap-2"><MapPin size={18} className="text-teal-800" /> {state.settings.address}</p>
              )}
              {state.settings.phone && (
                <p className="flex items-center gap-2"><Phone size={18} className="text-teal-800" />
                  <a className="font-semibold text-teal-900" href={`tel:${state.settings.phone}`}>{state.settings.phone}</a></p>
              )}
              {state.settings.whatsapp && (
                <p className="flex items-center gap-2"><MessageCircle size={18} className="text-teal-800" />
                  <a className="font-semibold text-teal-900" target="_blank" rel="noreferrer"
                     href={`https://wa.me/${state.settings.whatsapp.replace(/\D/g, "")}`}>
                    WhatsApp: {state.settings.whatsapp}</a></p>
              )}
              {!state.settings.address && !state.settings.phone && !state.settings.whatsapp && (
                <p className="text-slate-600">যোগাযোগের তথ্য শীঘ্রই যোগ করা হবে।</p>
              )}
            </div>
          </section>
        </main>
        <footer className="border-t border-slate-200 py-6 text-center text-sm text-slate-500">
          স্মার্ট ব্যাচেলর হোম
        </footer>
        {toastEl}
      </div>
    );
  }

  // ---------- Boarder portal ----------
  if (view === "portal") {
    return (
      <div className="min-h-screen">
        {header}
        <main className="mx-auto max-w-4xl px-4 py-8 pb-16">
          <PortalView
            state={state} boarderId={portalBoarderId}
            onLogin={(id: string) => setPortalBoarderId(id)}
            onLogout={() => setPortalBoarderId(null)}
            paidOf={paidOf} diningOf={diningOf} dueOf={dueOf}
            onTicket={(category: string, description: string) => {
              const b = boarderById(portalBoarderId);
              if (!b) return;
              const t: Ticket = {
                id: uid(), boarderId: b.id,
                roomNumber: roomById(b.roomId)?.number || "",
                category, description, status: "pending", editorNote: "",
                createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
              };
              commit((s) => { s.tickets.unshift(t); return s; },
                { summary: `অভিযোগ/অনুরোধ: ${b.name} (${category})`, actorName: b.name });
              showToast("আপনার অনুরোধ পাঠানো হয়েছে।");
            }}
            showToast={showToast}
          />
        </main>
        {toastEl}
      </div>
    );
  }

  // ---------- Editor ----------
  if (!actor) {
    return (
      <div className="min-h-screen">
        {header}
        <main className="mx-auto max-w-md px-4 py-12">
          <div className={cardCls}>
            <h1 className="mb-1 text-xl font-bold text-slate-900">এডিটর লগইন</h1>
            <p className="mb-5 text-sm text-slate-600">আপনার ভূমিকা বেছে নিন। কে কী বদলালেন, তা হিসাবের খাতায় লেখা থাকবে।</p>
            <div className="space-y-3">
              {ACTORS.map((a) => (
                <button key={a} className="flex w-full items-center justify-between rounded-xl border border-slate-200 px-4 py-3.5 text-left font-semibold text-slate-800 transition hover:border-teal-700 hover:bg-teal-50"
                  onClick={() => { setActor(a); setTab("overview"); }}>
                  {a}
                  <ShieldCheck size={20} className="text-teal-800" />
                </button>
              ))}
            </div>
          </div>
        </main>
        {toastEl}
      </div>
    );
  }

  const tabs: { id: Tab; label: string; icon: typeof Home }[] = [
    { id: "overview", label: "ড্যাশবোর্ড", icon: LayoutDashboard },
    { id: "rooms", label: "রুম", icon: Building2 },
    { id: "boarders", label: "বর্ডার", icon: Users },
    { id: "ledger", label: "মাসিক হিসাব", icon: ClipboardList },
    { id: "notices", label: "নোটিশ", icon: Bell },
    { id: "tickets", label: "অভিযোগ", icon: Wrench },
    { id: "audit", label: "পরিবর্তনের খাতা", icon: ScrollText },
    { id: "settings", label: "সেটিংস", icon: SettingsIcon },
  ];

  return (
    <div className="min-h-screen">
      {header}
      <div className="no-print border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-2.5">
          <p className="text-sm text-slate-600">লগইন করেছেন: <b className="text-slate-900">{actor}</b></p>
          <button className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
            onClick={() => { setActor(null); setView("home"); }}>
            <LogOut size={16} /> লগআউট
          </button>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2">
          {tabs.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition ${
                tab === t.id ? "bg-teal-800 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
              <t.icon size={16} /> {t.label}
            </button>
          ))}
        </nav>
      </div>

      <main className="mx-auto max-w-6xl px-4 py-6 pb-16">
        {tab === "overview" && (
          <Overview
            state={state} month={month} kpi={kpi} floors={floors}
            activeRooms={activeRooms} seatsOfRoom={seatsOfRoom}
            boarderById={boarderById} dueOf={dueOf}
            onAddRoom={() => setRoomModal("new")}
            onOpenRoom={(id: string) => { setRoomDetailId(id); setTab("rooms"); }}
            goLedger={() => setTab("ledger")}
          />
        )}
        {tab === "rooms" && (
          <RoomsView
            state={state} actor={actor} floors={floors} activeRooms={activeRooms}
            seatsOfRoom={seatsOfRoom} boarderById={boarderById}
            detailId={roomDetailId} setDetailId={setRoomDetailId}
            onAddRoom={() => setRoomModal("new")}
            onEditRoom={(r: Room) => setRoomModal(r)}
            onArchiveRoom={archiveRoom}
            onAddSeat={addSeat} onUpdateSeat={updateSeat} onRemoveSeat={removeSeat}
            onAddBoarderToSeat={(seatId: string) => { setBoarderPresetSeat(seatId); setBoarderModal("new"); }}
            goLedgerRoom={(roomNumber: string) => { setLedgerRoom(roomNumber); setLedgerFloor("all"); setTab("ledger"); }}
          />
        )}
        {tab === "boarders" && (
          <BoardersView
            state={state} actor={actor} roomById={roomById}
            onAdd={() => { setBoarderPresetSeat(null); setBoarderModal("new"); }}
            onEdit={(b: Boarder) => setBoarderModal(b)}
            onCheckout={checkoutBoarder} onDelete={deleteBoarder}
          />
        )}
        {tab === "ledger" && month && (
          <LedgerView
            state={state} actor={actor} month={month} rows={ledgerRows} totals={totals}
            floors={floors} activeRooms={activeRooms}
            ledgerFloor={ledgerFloor} setLedgerFloor={setLedgerFloor}
            ledgerRoom={ledgerRoom} setLedgerRoom={setLedgerRoom}
            setMonthId={setMonthId} boarderById={boarderById}
            paidOf={paidOf} diningOf={diningOf} dueOf={dueOf}
            onUpdateEntry={updateEntry}
            onSaveSettings={saveMonthSettings}
            onRollover={rollover} onAddMonth={addMonthManual} onToggleLock={toggleLock}
            onPayment={(e: BillingEntry) => setPaymentFor(e)}
            onSignature={(e: BillingEntry) => setSignatureFor(e)}
            onDownload={printLedger} onCSV={downloadCSV} onShare={shareLedger}
            paymentsOf={(e: BillingEntry) => state.payments.filter((p) => p.monthId === e.monthId && p.boarderId === e.boarderId)}
            onReceipt={(p: Payment) => setReceipt(p)}
          />
        )}
        {tab === "notices" && (
          <NoticesView state={state} actor={actor}
            onAdd={(title: string, body: string) => {
              commit((s) => {
                s.notices.unshift({ id: uid(), title, body, createdAt: new Date().toISOString(), createdBy: actor });
                return s;
              }, { summary: `নোটিশ প্রকাশ: ${title}` });
              showToast("নোটিশ প্রকাশ হয়েছে।");
            }}
            onDelete={(id: string) => {
              if (actor !== "Super Admin") { showToast("শুধু Super Admin নোটিশ মুছতে পারবেন।"); return; }
              commit((s) => { s.notices = s.notices.filter((n) => n.id !== id); return s; },
                { summary: "নোটিশ মুছে ফেলা হয়েছে" });
            }}
          />
        )}
        {tab === "tickets" && (
          <TicketsView state={state} boarderById={boarderById}
            onUpdate={(t: Ticket, status: Ticket["status"], note: string) => {
              commit((s) => {
                s.tickets = s.tickets.map((x) => x.id === t.id
                  ? { ...x, status, editorNote: note, updatedAt: new Date().toISOString() } : x);
                return s;
              }, { summary: `অভিযোগের অবস্থা: ${boarderById(t.boarderId)?.name || ""} → ${status === "pending" ? "অপেক্ষমাণ" : status === "ongoing" ? "চলমান" : "সমাধান হয়েছে"}` });
              showToast("অবস্থা হালনাগাদ হয়েছে।");
            }}
          />
        )}
        {tab === "audit" && (
          <div className={cardCls}>
            <h2 className="mb-4 text-lg font-bold text-slate-900">পরিবর্তনের খাতা</h2>
            {state.audit.length === 0 ? (
              <p className="text-slate-600">এখনো কোনো পরিবর্তন হয়নি।</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {state.audit.map((a) => (
                  <li key={a.id} className="py-3">
                    <p className="font-medium text-slate-900">{a.summary}</p>
                    <p className="text-sm text-slate-500">
                      {a.actor} · {fmtDateTime(a.at)}
                      {(a.oldValue || a.newValue) && <> · {a.oldValue || "—"} → {a.newValue || "—"}</>}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {tab === "settings" && (
          <SettingsView
            state={state} actor={actor} showToast={showToast}
            onSave={(patch: Partial<AppState["settings"]>, summary: string) => {
              commit((s) => { s.settings = { ...s.settings, ...patch }; return s; }, { summary });
              showToast("সেটিংস সংরক্ষিত হয়েছে।");
            }}
            onImport={(imported: AppState) => {
              setState(imported);
              showToast("ব্যাকআপ থেকে তথ্য ফিরিয়ে আনা হয়েছে।");
            }}
          />
        )}
      </main>

      {roomModal && (
        <RoomForm
          initial={roomModal === "new" ? null : roomModal}
          onClose={() => setRoomModal(null)} onSave={saveRoom}
        />
      )}
      {boarderModal && (
        <BoarderForm
          initial={boarderModal === "new" ? null : boarderModal}
          state={state} presetSeatId={boarderPresetSeat}
          onClose={() => { setBoarderModal(null); setBoarderPresetSeat(null); }}
          onSave={saveBoarder}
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
          entry={signatureFor} actor={actor}
          boarder={boarderById(signatureFor.boarderId)}
          onClose={() => setSignatureFor(null)}
          onSave={(signature) => {
            updateEntry(signatureFor, {
              signature, signerRole: signature ? actor : "",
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

function Overview({ state, month, kpi, floors, activeRooms, seatsOfRoom, boarderById, dueOf, onAddRoom, onOpenRoom, goLedger }: any) {
  const cards = [
    { label: "মোট সিট", value: bnNum(kpi.totalSeats) },
    { label: "খালি সিট", value: bnNum(kpi.vacant) },
    { label: "মোট রানিং ভাড়া", value: money(kpi.running) },
    { label: "মোট ওয়াইফাই বিল", value: money(kpi.wifi) },
    { label: "মোট ডাইনিং চার্জ", value: money(kpi.dining) },
    { label: "মোট আদায়", value: money(kpi.paid) },
    { label: "মোট বর্তমান বকেয়া", value: money(kpi.due) },
  ];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">ড্যাশবোর্ড</h1>
          {month && <p className="text-slate-600">{monthLabel(month.year, month.month)}-এর হিসাব</p>}
        </div>
        <div className="flex gap-2">
          <button className={btnGhost} onClick={goLedger}><ClipboardList size={18} /> মাসিক হিসাব</button>
          <button className={btnPrimary} onClick={onAddRoom}><Plus size={18} /> নতুন রুম যোগ করুন</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className={cardCls}>
            <p className="text-sm text-slate-500">{c.label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{c.value}</p>
          </div>
        ))}
      </div>

      {activeRooms.length === 0 ? (
        <div className={`${cardCls} py-12 text-center`}>
          <Building2 size={40} className="mx-auto text-teal-800" />
          <h2 className="mt-3 text-lg font-bold text-slate-900">এখনো কোনো রুম যোগ করা হয়নি</h2>
          <p className="mx-auto mt-1 max-w-md text-slate-600">
            প্রথমে রুম যোগ করুন, তারপর রুমের ভিতরে সিট যোগ করে বর্ডার বসান।
            হিসাব শূন্য থেকে শুরু হবে।
          </p>
          <button className={`${btnPrimary} mt-5`} onClick={onAddRoom}>
            <Plus size={18} /> নতুন রুম যোগ করুন
          </button>
        </div>
      ) : (
        floors.map((floor: number) => (
          <section key={floor}>
            <h2 className="mb-3 text-lg font-bold text-slate-900">{floorLabel(floor)}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {activeRooms
                .filter((r: Room) => floorOf(r.number) === floor)
                .sort((a: Room, b: Room) => a.number.localeCompare(b.number, undefined, { numeric: true }))
                .map((room: Room) => {
                  const seats = seatsOfRoom(room.id);
                  const occupied = seats.filter((s: Seat) => s.boarderId);
                  const roomDue = month
                    ? state.entries
                        .filter((e: BillingEntry) => e.monthId === month.id && e.roomSnapshot === room.number)
                        .reduce((sum: number, e: BillingEntry) => sum + Math.max(dueOf(e), 0), 0)
                    : 0;
                  return (
                    <button key={room.id} onClick={() => onOpenRoom(room.id)}
                      className={`${cardCls} text-left transition hover:border-teal-700`}>
                      <div className="flex items-center justify-between">
                        <span className="rounded-lg bg-[#0b3b4f] px-3 py-1 text-lg font-bold text-white">{room.number}</span>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${roomDue > 0 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
                          {roomDue > 0 ? `বকেয়া ${money(roomDue)}` : "সব পরিশোধিত"}
                        </span>
                      </div>
                      <p className="mt-2 font-medium text-slate-800">
                        {room.name || room.type} · {bnNum(occupied.length)}/{bnNum(seats.length)} সিট পূর্ণ
                        {seats.length - occupied.length > 0 && ` · ${bnNum(seats.length - occupied.length)}টি সিট খালি`}
                      </p>
                      <ul className="mt-2 space-y-0.5 text-sm text-slate-600">
                        {occupied.map((s: Seat) => (
                          <li key={s.id}>{boarderById(s.boarderId)?.name} <span className="text-slate-400">({boarderById(s.boarderId)?.code})</span></li>
                        ))}
                        {occupied.length === 0 && <li>কোনো বর্ডার নেই</li>}
                      </ul>
                    </button>
                  );
                })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function RoomsView({ state, actor, floors, activeRooms, seatsOfRoom, boarderById, detailId, setDetailId, onAddRoom, onEditRoom, onArchiveRoom, onAddSeat, onUpdateSeat, onRemoveSeat, onAddBoarderToSeat, goLedgerRoom }: any) {
  const detail: Room | undefined = activeRooms.find((r: Room) => r.id === detailId);
  const [seatRent, setSeatRent] = useState("0");
  const [editingSeat, setEditingSeat] = useState<Seat | null>(null);

  if (detail) {
    const seats = seatsOfRoom(detail.id);
    return (
      <div className="space-y-5">
        <button className="font-semibold text-teal-900" onClick={() => setDetailId(null)}>← সব রুম</button>
        <div className={cardCls}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">
                রুম {detail.number} <span className="text-base font-semibold text-slate-500">· {floorLabel(floorOf(detail.number))}</span>
              </h1>
              <p className="mt-1 text-slate-600">
                {detail.name || detail.type} · {detail.wholeRoom ? "পুরো রুম একজন" : "শেয়ার সিট"}
                {detail.attachedBath && " · অ্যাটাচড বাথরুম"}
                {detail.balcony && " · বারান্দা"}
                {detail.furnished && ` · ${detail.furnished}`}
              </p>
              {detail.notes && <p className="mt-1 text-sm text-slate-500">{detail.notes}</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={btnGhost} onClick={() => goLedgerRoom(detail.number)}>
                <ClipboardList size={16} /> এই রুমের হিসাব
              </button>
              <button className={btnGhost} onClick={() => onEditRoom(detail)}>
                <Pencil size={16} /> রুম বদলান
              </button>
              {actor === "Super Admin" && (
                <button className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2.5 font-semibold text-red-700 hover:bg-red-50"
                  onClick={() => onArchiveRoom(detail)}>
                  <Trash2 size={16} /> আর্কাইভ
                </button>
              )}
            </div>
          </div>

          <h2 className="mb-3 mt-6 font-bold text-slate-900">
            সিটসমূহ ({bnNum(seats.filter((s: Seat) => s.boarderId).length)}/{bnNum(seats.length)} পূর্ণ)
          </h2>
          {seats.length === 0 ? (
            <p className="text-slate-600">এই রুমে এখনো কোনো সিট যোগ করা হয়নি। নিচ থেকে সিট যোগ করুন।</p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {seats.map((seat: Seat) => {
                const b = boarderById(seat.boarderId);
                return (
                  <div key={seat.id} className="rounded-xl border border-slate-200 p-4">
                    <div className="flex items-center justify-between">
                      <b className="text-slate-900">{seat.label}</b>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${b ? "bg-teal-50 text-teal-800" : "bg-emerald-50 text-emerald-800"}`}>
                        {b ? "পূর্ণ" : "খালি"}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">
                      {b ? `${b.name} (${b.code})` : "কোনো বর্ডার নেই"} · ভাড়া {money(seat.rent)}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {!b && (
                        <button className="rounded-lg bg-teal-800 px-3 py-1.5 text-sm font-semibold text-white"
                          onClick={() => onAddBoarderToSeat(seat.id)}>
                          নতুন বর্ডার যুক্ত করুন
                        </button>
                      )}
                      <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700"
                        onClick={() => setEditingSeat(seat)}>
                        সিট বদলান
                      </button>
                      {!b && (
                        <button className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-700"
                          onClick={() => onRemoveSeat(seat)}>
                          সরান
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-end gap-3 rounded-xl bg-teal-50 p-4">
            <Field label="নতুন সিটের ভাড়া (টাকা)">
              <input className={inputCls} type="number" min="0" value={seatRent}
                onChange={(e) => setSeatRent(e.target.value)} />
            </Field>
            <button className={btnPrimary}
              onClick={() => { onAddSeat(detail, Math.max(0, Number(seatRent) || 0)); }}>
              <Plus size={18} /> নতুন সিট যোগ করুন
            </button>
          </div>
        </div>

        {editingSeat && (
          <SeatForm seat={editingSeat} onClose={() => setEditingSeat(null)}
            onSave={(label, rent) => { onUpdateSeat(editingSeat, label, rent); setEditingSeat(null); }} />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">রুমসমূহ</h1>
        <button className={btnPrimary} onClick={onAddRoom}><Plus size={18} /> নতুন রুম যোগ করুন</button>
      </div>
      {activeRooms.length === 0 ? (
        <div className={`${cardCls} py-12 text-center`}>
          <Building2 size={40} className="mx-auto text-teal-800" />
          <h2 className="mt-3 text-lg font-bold text-slate-900">এখনো কোনো রুম নেই</h2>
          <p className="mt-1 text-slate-600">রুম নম্বর বসালেই তলা নিজে থেকে বোঝা যাবে — যেমন 603 মানে ৬ষ্ঠ তলা।</p>
          <button className={`${btnPrimary} mt-5`} onClick={onAddRoom}><Plus size={18} /> নতুন রুম যোগ করুন</button>
        </div>
      ) : (
        floors.map((floor: number) => (
          <section key={floor}>
            <h2 className="mb-3 text-lg font-bold text-slate-900">{floorLabel(floor)}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {activeRooms
                .filter((r: Room) => floorOf(r.number) === floor)
                .sort((a: Room, b: Room) => a.number.localeCompare(b.number, undefined, { numeric: true }))
                .map((room: Room) => {
                  const seats = seatsOfRoom(room.id);
                  const occupied = seats.filter((s: Seat) => s.boarderId).length;
                  return (
                    <button key={room.id} onClick={() => setDetailId(room.id)}
                      className={`${cardCls} text-left transition hover:border-teal-700`}>
                      <span className="rounded-lg bg-[#0b3b4f] px-3 py-1 text-lg font-bold text-white">{room.number}</span>
                      <p className="mt-2 font-medium text-slate-800">{room.name || room.type}</p>
                      <p className="text-sm text-slate-600">
                        {bnNum(occupied)}/{bnNum(seats.length)} সিট পূর্ণ
                        {seats.length - occupied > 0 && ` · ${bnNum(seats.length - occupied)}টি খালি`}
                      </p>
                    </button>
                  );
                })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

function BoardersView({ state, actor, roomById, onAdd, onEdit, onCheckout, onDelete }: any) {
  const [showLeft, setShowLeft] = useState(false);
  const list = state.boarders.filter((b: Boarder) => showLeft || b.status === "active");
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">বর্ডারগণ</h1>
        <div className="flex gap-2">
          <button className={btnGhost} onClick={() => setShowLeft(!showLeft)}>
            {showLeft ? "শুধু বর্তমান বর্ডার" : "চলে যাওয়া বর্ডারও দেখান"}
          </button>
          <button className={btnPrimary} onClick={onAdd}><Plus size={18} /> নতুন বর্ডার যোগ করুন</button>
        </div>
      </div>
      {list.length === 0 ? (
        <div className={`${cardCls} py-12 text-center`}>
          <Users size={40} className="mx-auto text-teal-800" />
          <h2 className="mt-3 text-lg font-bold text-slate-900">এখনো কোনো বর্ডার যোগ করা হয়নি</h2>
          <p className="mt-1 text-slate-600">রুম ও সিট যোগ করার পর বর্ডার বসান। প্রত্যেকের ভাড়া আলাদা করে বসানো যাবে।</p>
          <button className={`${btnPrimary} mt-5`} onClick={onAdd}><Plus size={18} /> নতুন বর্ডার যোগ করুন</button>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((b: Boarder) => (
            <div key={b.id} className={cardCls}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <b className="text-slate-900">{b.name}</b>
                  <p className="text-sm text-slate-500">{b.code}
                    {b.roomId && ` · রুম ${roomById(b.roomId)?.number || ""}`}
                    {b.status === "left" && " · চলে গেছেন"}
                  </p>
                </div>
                <span className="rounded-full bg-teal-50 px-2.5 py-1 text-sm font-bold text-teal-900">{money(b.rent)}</span>
              </div>
              <p className="mt-2 text-sm text-slate-600">
                {b.mobile && <>মোবাইল: {b.mobile}<br /></>}
                যোগদান: {fmtDate(b.joinDate)}
                {b.wifi && " · ওয়াইফাই"}
                {b.dining && " · ডাইনিং"}
                {b.deposit > 0 && ` · জামানত ${money(b.deposit)}`}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700"
                  onClick={() => onEdit(b)}>বদলান</button>
                {b.status === "active" && (
                  <button className="rounded-lg border border-amber-300 px-3 py-1.5 text-sm font-semibold text-amber-800"
                    onClick={() => onCheckout(b)}>চেক-আউট</button>
                )}
                {actor === "Super Admin" && (
                  <button className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-700"
                    onClick={() => onDelete(b)}>মুছুন</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function LedgerView({ state, actor, month, rows, totals, floors, activeRooms, ledgerFloor, setLedgerFloor, ledgerRoom, setLedgerRoom, setMonthId, boarderById, paidOf, diningOf, dueOf, onUpdateEntry, onSaveSettings, onRollover, onAddMonth, onToggleLock, onPayment, onSignature, onDownload, onCSV, onShare, paymentsOf, onReceipt }: any) {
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

  const sortedMonths = [...state.months].sort((a: BillingMonth, b: BillingMonth) => b.year - a.year || b.month - a.month);
  const numCell = (entry: BillingEntry, field: "previousDue" | "runningRent" | "wifiBill" | "mealCount") => (
    <input
      type="number" min={field === "previousDue" ? undefined : 0}
      className="w-20 rounded-md border border-slate-200 px-2 py-1 text-right outline-none focus:border-teal-700 disabled:bg-slate-50"
      defaultValue={entry[field]} disabled={month.locked}
      key={`${entry.id}-${field}-${entry[field]}`}
      onBlur={(e) => {
        const v = Number(e.target.value) || 0;
        if (v !== entry[field]) {
          onUpdateEntry(entry, { [field]: v },
            `${boarderById(entry.boarderId)?.name || ""} — ${field === "mealCount" ? "মিল সংখ্যা" : field === "runningRent" ? "রানিং মাস" : field === "wifiBill" ? "ওয়াইফাই বিল" : "পূর্বের বকেয়া"} ${entry[field]} → ${v}`);
        }
      }}
    />
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">মাসিক হিসাব</h1>
          <p className="text-slate-600">
            {monthLabel(month.year, month.month)}
            {month.locked && <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-800">লক করা</span>}
            {month.dueDate && <> · জমার শেষ তারিখ {fmtDate(month.dueDate)}</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={btnPrimary} onClick={onDownload}><Download size={17} /> ডাউনলোড</button>
          <button className={btnPrimary} onClick={onShare}><Share2 size={17} /> শেয়ার করুন</button>
          <button className={btnGhost} onClick={onCSV}><FileText size={17} /> Excel/CSV</button>
          <button className={btnGhost} onClick={onDownload}><Printer size={17} /> প্রিন্ট</button>
        </div>
      </div>

      <div className={cardCls}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="মাস বেছে নিন">
            <select className={inputCls} value={month.id} onChange={(e) => setMonthId(e.target.value)}>
              {sortedMonths.map((m: BillingMonth) => (
                <option key={m.id} value={m.id}>{monthLabel(m.year, m.month)}{m.locked ? " (লক)" : ""}</option>
              ))}
            </select>
          </Field>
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
        <div className="mt-4 flex flex-wrap gap-2">
          <button className={btnPrimary} disabled={month.locked}
            onClick={() => onSaveSettings({
              mealRate: Math.max(0, Number(mealRate) || 0),
              wifiAmount: Math.max(0, Number(wifiAmount) || 0),
              dueDate,
            })}>
            সেটিংস সংরক্ষণ করুন
          </button>
          <button className={btnGhost} onClick={onRollover}>
            <CalendarDays size={16} /> নতুন মাস শুরু করুন
          </button>
          <button className={btnGhost} onClick={onToggleLock}>
            {month.locked ? "মাস আনলক করুন" : "মাস লক করুন"}
          </button>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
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
          <div className="ml-auto flex gap-3">
            <Field label="তলা">
              <select className={inputCls} value={ledgerFloor}
                onChange={(e) => { setLedgerFloor(e.target.value); setLedgerRoom("all"); }}>
                <option value="all">সব তলা</option>
                {floors.map((f: number) => <option key={f} value={f}>{floorLabel(f)}</option>)}
              </select>
            </Field>
            <Field label="রুম">
              <select className={inputCls} value={ledgerRoom} onChange={(e) => setLedgerRoom(e.target.value)}>
                <option value="all">সব রুম</option>
                {[...activeRooms]
                  .sort((a: Room, b: Room) => floorOf(b.number) - floorOf(a.number) || a.number.localeCompare(b.number, undefined, { numeric: true }))
                  .map((r: Room) => <option key={r.id} value={r.number}>রুম {r.number}</option>)}
              </select>
            </Field>
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className={`${cardCls} py-12 text-center`}>
          <ClipboardList size={40} className="mx-auto text-teal-800" />
          <h2 className="mt-3 text-lg font-bold text-slate-900">এই মাসে এখনো কোনো হিসাব নেই</h2>
          <p className="mt-1 text-slate-600">বর্ডার যোগ করলেই তাদের হিসাব এখানে আসবে। সব অঙ্ক শূন্য থেকে শুরু হবে।</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[1180px] border-collapse text-[15px]">
            <thead>
              <tr className="bg-[#0b3b4f] text-left text-white">
                {["ক্রম", "নাম", "বাসা নম্বর", "পূর্বের বকেয়া", "রানিং মাস", "ওয়াইফাই বিল", "মিল সংখ্যা", "ডাইনিং চার্জ", "আদায় পরিমাণ", "বর্তমান বকেয়া", "মন্তব্য", "স্বাক্ষর"].map((h) => (
                  <th key={h} className="px-3 py-3 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((e: BillingEntry, i: number) => {
                const b = boarderById(e.boarderId);
                const due = dueOf(e);
                const pays = paymentsOf(e);
                return (
                  <tr key={e.id} className="border-t border-slate-100 align-top hover:bg-slate-50">
                    <td className="px-3 py-2.5">{bnNum(i + 1)}</td>
                    <td className="px-3 py-2.5">
                      <b className="text-slate-900">{b?.name || "—"}</b>
                      <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">{b?.code}</span>
                    </td>
                    <td className="px-3 py-2.5">{e.roomSnapshot}<br /><span className="text-sm text-slate-500">{e.seatSnapshot}</span></td>
                    <td className="px-3 py-2.5">{numCell(e, "previousDue")}</td>
                    <td className="px-3 py-2.5">{numCell(e, "runningRent")}</td>
                    <td className="px-3 py-2.5">{numCell(e, "wifiBill")}</td>
                    <td className="px-3 py-2.5">{numCell(e, "mealCount")}</td>
                    <td className="px-3 py-2.5 font-medium">{money(diningOf(e))}</td>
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
                          className="mt-1 block rounded-md bg-teal-800 px-2 py-1 text-xs font-bold text-white">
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
              <tr className="border-t-2 border-slate-200 bg-teal-50 font-bold text-slate-900">
                <td className="px-3 py-3" colSpan={3}>মোট</td>
                <td className="px-3 py-3">{money(totals.previous)}</td>
                <td className="px-3 py-3">{money(totals.running)}</td>
                <td className="px-3 py-3">{money(totals.wifi)}</td>
                <td className="px-3 py-3">{bnNum(totals.meals)}</td>
                <td className="px-3 py-3">{money(totals.dining)}</td>
                <td className="px-3 py-3">{money(totals.paid)}</td>
                <td className="px-3 py-3">{money(totals.due)}</td>
                <td colSpan={2}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="text-sm text-slate-500">
        হিসাবের নিয়ম: বর্তমান বকেয়া = পূর্বের বকেয়া + রানিং মাস + ওয়াইফাই বিল + ডাইনিং চার্জ − আদায় পরিমাণ।
        ডাইনিং চার্জ = মিল সংখ্যা × মিল রেট।
      </p>
    </div>
  );
}

function RoomForm({ initial, onClose, onSave }: { initial: Room | null; onClose: () => void; onSave: (r: Room) => void }) {
  const [number, setNumber] = useState(initial?.number || "");
  const [name, setName] = useState(initial?.name || "");
  const [type, setType] = useState(initial?.type || "সাধারণ রুম");
  const [wholeRoom, setWholeRoom] = useState(initial?.wholeRoom || false);
  const [attachedBath, setAttachedBath] = useState(initial?.attachedBath || false);
  const [balcony, setBalcony] = useState(initial?.balcony || false);
  const [furnished, setFurnished] = useState(initial?.furnished || "");
  const [notes, setNotes] = useState(initial?.notes || "");
  const floor = floorOf(number);
  return (
    <Modal title={initial ? `রুম ${initial.number} বদলান` : "নতুন রুম যোগ করুন"} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        if (!number.trim()) return;
        onSave({
          id: initial?.id || uid(), number: number.trim(), name, type, wholeRoom,
          attachedBath, balcony, furnished, notes, archived: false,
        });
      }}>
        <Field label="রুম নম্বর">
          <div className="flex items-center gap-3">
            <input className={inputCls} value={number} required placeholder="যেমন 603"
              onChange={(e) => setNumber(e.target.value)} />
            {floor > 0 && (
              <span className="shrink-0 rounded-lg bg-teal-50 px-3 py-2 font-bold text-teal-900">{floorLabel(floor)}</span>
            )}
          </div>
          <span className="mt-1 block text-sm text-slate-500">প্রথম সংখ্যা থেকেই তলা বোঝা যাবে — 603 মানে ৬ষ্ঠ তলা।</span>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="রুমের নাম (ঐচ্ছিক)">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="রুমের ধরন">
            <input className={inputCls} value={type} onChange={(e) => setType(e.target.value)} />
          </Field>
        </div>
        <div className="space-y-2">
          {[
            { label: "পুরো রুম একজন নেবেন", value: wholeRoom, set: setWholeRoom },
            { label: "অ্যাটাচড বাথরুম আছে", value: attachedBath, set: setAttachedBath },
            { label: "বারান্দা আছে", value: balcony, set: setBalcony },
          ].map((c) => (
            <label key={c.label} className="flex items-center gap-2.5 font-medium text-slate-700">
              <input type="checkbox" className="h-5 w-5 accent-teal-800" checked={c.value}
                onChange={(e) => c.set(e.target.checked)} />
              {c.label}
            </label>
          ))}
        </div>
        <Field label="আসবাবপত্র">
          <input className={inputCls} value={furnished} placeholder="খাট, টেবিল, আলমারি…"
            onChange={(e) => setFurnished(e.target.value)} />
        </Field>
        <Field label="মন্তব্য">
          <textarea className={inputCls} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <div className="flex gap-2 pt-1">
          <button type="submit" className={`${btnPrimary} flex-1`}>সংরক্ষণ করুন</button>
          <button type="button" className={btnGhost} onClick={onClose}>বাতিল</button>
        </div>
      </form>
    </Modal>
  );
}

function SeatForm({ seat, onClose, onSave }: { seat: Seat; onClose: () => void; onSave: (label: string, rent: number) => void }) {
  const [label, setLabel] = useState(seat.label);
  const [rent, setRent] = useState(String(seat.rent));
  return (
    <Modal title="সিটের তথ্য বদলান" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        onSave(label.trim() || seat.label, Math.max(0, Number(rent) || 0));
      }}>
        <Field label="সিটের নাম">
          <input className={inputCls} value={label} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <Field label="এই সিটের মাসিক ভাড়া (টাকা)">
          <input className={inputCls} type="number" min="0" value={rent} onChange={(e) => setRent(e.target.value)} />
        </Field>
        <div className="flex gap-2">
          <button type="submit" className={`${btnPrimary} flex-1`}>সংরক্ষণ করুন</button>
          <button type="button" className={btnGhost} onClick={onClose}>বাতিল</button>
        </div>
      </form>
    </Modal>
  );
}

function BoarderForm({ initial, state, presetSeatId, onClose, onSave }: {
  initial: Boarder | null; state: AppState; presetSeatId: string | null;
  onClose: () => void; onSave: (b: Boarder) => void;
}) {
  const presetSeat = state.seats.find((s) => s.id === presetSeatId);
  const [name, setName] = useState(initial?.name || "");
  const [mobile, setMobile] = useState(initial?.mobile || "");
  const [emergency, setEmergency] = useState(initial?.emergency || "");
  const [joinDate, setJoinDate] = useState(initial?.joinDate || todayISO());
  const [seatId, setSeatId] = useState(initial?.seatId || presetSeatId || "");
  const [rent, setRent] = useState(String(initial?.rent ?? presetSeat?.rent ?? 0));
  const [wifi, setWifi] = useState(initial?.wifi ?? true);
  const [dining, setDining] = useState(initial?.dining ?? true);
  const [deposit, setDeposit] = useState(String(initial?.deposit ?? 0));
  const [remarks, setRemarks] = useState(initial?.remarks || "");

  const seatOptions = state.seats
    .filter((s) => !s.boarderId || s.boarderId === initial?.id)
    .map((s) => ({ seat: s, room: state.rooms.find((r) => r.id === s.roomId) }))
    .filter((x) => x.room && !x.room.archived)
    .sort((a, b) => floorOf(b.room!.number) - floorOf(a.room!.number) ||
      a.room!.number.localeCompare(b.room!.number, undefined, { numeric: true }));

  return (
    <Modal title={initial ? "বর্ডারের তথ্য বদলান" : "নতুন বর্ডার যোগ করুন"} onClose={onClose} wide>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const seat = state.seats.find((s) => s.id === seatId);
        onSave({
          id: initial?.id || uid(), code: initial?.code || "", name: name.trim(),
          mobile, emergency, joinDate, leaveDate: initial?.leaveDate || "",
          rent: Math.max(0, Number(rent) || 0), wifi, dining,
          deposit: Math.max(0, Number(deposit) || 0),
          status: initial?.status || "active", remarks,
          roomId: seat ? seat.roomId : null, seatId: seatId || null,
        });
      }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="নাম">
            <input className={inputCls} value={name} required onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="মোবাইল নম্বর">
            <input className={inputCls} value={mobile} onChange={(e) => setMobile(e.target.value)} />
          </Field>
          <Field label="জরুরি যোগাযোগ (অভিভাবক)">
            <input className={inputCls} value={emergency} onChange={(e) => setEmergency(e.target.value)} />
          </Field>
          <Field label="যোগদানের তারিখ">
            <input className={inputCls} type="date" value={joinDate} onChange={(e) => setJoinDate(e.target.value)} />
          </Field>
          <Field label="রুম ও সিট">
            <select className={inputCls} value={seatId} onChange={(e) => {
              setSeatId(e.target.value);
              const seat = state.seats.find((s) => s.id === e.target.value);
              if (seat && !initial) setRent(String(seat.rent));
            }}>
              <option value="">সিট বেছে নিন</option>
              {seatOptions.map(({ seat, room }) => (
                <option key={seat.id} value={seat.id}>
                  রুম {room!.number} ({floorLabel(floorOf(room!.number))}) · {seat.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="এই বর্ডারের মাসিক ভাড়া (টাকা)">
            <input className={inputCls} type="number" min="0" value={rent} onChange={(e) => setRent(e.target.value)} />
          </Field>
          <Field label="জামানত / অগ্রিম (টাকা)">
            <input className={inputCls} type="number" min="0" value={deposit} onChange={(e) => setDeposit(e.target.value)} />
          </Field>
          <div className="space-y-2 pt-6">
            <label className="flex items-center gap-2.5 font-medium text-slate-700">
              <input type="checkbox" className="h-5 w-5 accent-teal-800" checked={wifi} onChange={(e) => setWifi(e.target.checked)} />
              ওয়াইফাই নেবেন
            </label>
            <label className="flex items-center gap-2.5 font-medium text-slate-700">
              <input type="checkbox" className="h-5 w-5 accent-teal-800" checked={dining} onChange={(e) => setDining(e.target.checked)} />
              ডাইনিং নেবেন
            </label>
          </div>
        </div>
        <Field label="মন্তব্য">
          <textarea className={inputCls} rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </Field>
        <div className="flex gap-2">
          <button type="submit" className={`${btnPrimary} flex-1`}>সংরক্ষণ করুন</button>
          <button type="button" className={btnGhost} onClick={onClose}>বাতিল</button>
        </div>
      </form>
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
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const v = Number(amount) || 0;
        if (v <= 0) return;
        onSave(v, method, trxId.trim(), date);
      }}>
        <p className="rounded-lg bg-teal-50 px-3 py-2 font-medium text-teal-900">
          বর্তমান বকেয়া: {due < 0 ? `অগ্রিম ${money(due)}` : money(due)}
        </p>
        <Field label="আদায়ের পরিমাণ (টাকা)">
          <input className={inputCls} type="number" min="1" required value={amount}
            onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="মাধ্যম">
            <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as Payment["method"])}>
              <option value="cash">নগদ</option>
              <option value="bkash">বিকাশ</option>
              <option value="nagad">নগদ (Nagad)</option>
            </select>
          </Field>
          <Field label="তারিখ">
            <input className={inputCls} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        {method !== "cash" && (
          <Field label="TrxID">
            <input className={inputCls} value={trxId} onChange={(e) => setTrxId(e.target.value)} />
          </Field>
        )}
        <div className="flex gap-2">
          <button type="submit" className={`${btnPrimary} flex-1`}>আদায় সংরক্ষণ করুন</button>
          <button type="button" className={btnGhost} onClick={onClose}>বাতিল</button>
        </div>
      </form>
    </Modal>
  );
}

function SignatureForm({ entry, actor, boarder, onClose, onSave }: {
  entry: BillingEntry; actor: Actor; boarder?: Boarder;
  onClose: () => void; onSave: (signature: string) => void;
}) {
  const [text, setText] = useState(entry.signature || "");
  return (
    <Modal title={`স্বাক্ষর — ${boarder?.name || ""}`} onClose={onClose}>
      <div className="space-y-4">
        <Field label="স্বাক্ষর টাইপ করুন">
          <input className={inputCls} value={text} placeholder="নাম লিখুন"
            onChange={(e) => setText(e.target.value)} />
        </Field>
        <div className="rounded-xl border border-dashed border-slate-300 px-4 py-5 text-center">
          {text ? (
            <>
              <span className="signature-font text-3xl text-slate-900">{text}</span>
              <span className="mt-1 block text-sm text-slate-500">{actor} · {fmtDate(todayISO())}</span>
            </>
          ) : (
            <span className="text-slate-400">টাইপ করলেই এখানে স্বাক্ষরের মতো দেখা যাবে</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={`${btnPrimary} flex-1`} onClick={() => onSave(text.trim())}>স্বাক্ষর সংরক্ষণ করুন</button>
          {entry.signature && (
            <button className="rounded-lg border border-red-200 px-4 py-2.5 font-semibold text-red-700"
              onClick={() => onSave("")}>মুছে ফেলুন</button>
          )}
          <button className={btnGhost} onClick={onClose}>বাতিল</button>
        </div>
      </div>
    </Modal>
  );
}

function ReceiptView({ payment, state, actor, boarder, month, onClose, onDelete, showToast }: any) {
  const entry = state.entries.find(
    (e: BillingEntry) => e.monthId === payment.monthId && e.boarderId === payment.boarderId);
  const methodLabel = payment.method === "cash" ? "নগদ" : payment.method === "bkash" ? "বিকাশ" : "নগদ (Nagad)";
  const receiptText =
    `স্মার্ট ব্যাচেলর হোম\nটাকা প্রাপ্তির রশিদ\nরশিদ নং: ${payment.receiptNo}\n` +
    `নাম: ${boarder?.name || ""} (${boarder?.code || ""})\n` +
    `রুম: ${entry?.roomSnapshot || ""} ${entry?.seatSnapshot || ""}\n` +
    `মাস: ${month ? monthLabel(month.year, month.month) : ""}\n` +
    `পরিমাণ: ${money(payment.amount)} (${methodLabel}${payment.trxId ? ", TrxID " + payment.trxId : ""})\n` +
    `তারিখ: ${fmtDate(payment.date)} · গ্রহণ করেছেন: ${payment.receivedBy}`;

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: "টাকা প্রাপ্তির রশিদ", text: receiptText });
        return;
      }
      throw new Error("no-share");
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(receiptText);
        showToast("শেয়ার অপশন পাওয়া যায়নি — রশিদ কপি হয়েছে।");
      } catch { showToast("শেয়ার করা যায়নি।"); }
    }
  };

  return (
    <Modal title="টাকা প্রাপ্তির রশিদ" onClose={onClose}>
      <div className="print-area rounded-xl border border-slate-200 p-5">
        <h3 className="text-center text-xl font-bold text-slate-900">স্মার্ট ব্যাচেলর হোম</h3>
        <p className="text-center text-slate-500">টাকা প্রাপ্তির রশিদ</p>
        <dl className="mt-4 space-y-2 text-[15px]">
          {[
            ["রশিদ নং", payment.receiptNo],
            ["নাম", `${boarder?.name || ""} (${boarder?.code || ""})`],
            ["রুম", `${entry?.roomSnapshot || "—"} ${entry?.seatSnapshot || ""}`],
            ["মাস", month ? monthLabel(month.year, month.month) : "—"],
            ["পরিমাণ", money(payment.amount)],
            ["মাধ্যম", methodLabel + (payment.trxId ? ` · TrxID ${payment.trxId}` : "")],
            ["তারিখ", fmtDate(payment.date)],
            ["গ্রহণ করেছেন", payment.receivedBy],
          ].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-b border-dashed border-slate-200 pb-1.5">
              <dt className="text-slate-500">{k}</dt>
              <dd className="font-semibold text-slate-900">{v}</dd>
            </div>
          ))}
        </dl>
        {entry?.signature && (
          <p className="mt-4 text-right">
            <span className="signature-font text-2xl text-slate-900">{entry.signature}</span>
            <span className="block text-xs text-slate-500">{entry.signerRole}</span>
          </p>
        )}
      </div>
      <div className="no-print mt-4 flex flex-wrap gap-2">
        <button className={`${btnPrimary} flex-1`} onClick={() => window.print()}>
          <Download size={16} /> ডাউনলোড / প্রিন্ট
        </button>
        <button className={`${btnPrimary} flex-1`} onClick={share}>
          <Share2 size={16} /> শেয়ার করুন
        </button>
        {actor === "Super Admin" && (
          <button className="rounded-lg border border-red-200 px-4 py-2.5 font-semibold text-red-700" onClick={onDelete}>
            মুছুন
          </button>
        )}
      </div>
    </Modal>
  );
}

function NoticesView({ state, actor, onAdd, onDelete }: any) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-slate-900">নোটিশ বোর্ড</h1>
      <form className={cardCls} onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onAdd(title.trim(), body.trim()); setTitle(""); setBody("");
      }}>
        <div className="space-y-4">
          <Field label="নোটিশের শিরোনাম">
            <input className={inputCls} value={title} required onChange={(e) => setTitle(e.target.value)}
              placeholder="যেমন: ভাড়া জমা দেওয়ার শেষ তারিখ" />
          </Field>
          <Field label="বিস্তারিত">
            <textarea className={inputCls} rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <button type="submit" className={btnPrimary}><Bell size={16} /> নোটিশ প্রকাশ করুন</button>
        </div>
      </form>
      {state.notices.length === 0 ? (
        <p className="text-slate-600">এখনো কোনো নোটিশ প্রকাশ করা হয়নি।</p>
      ) : (
        <div className="space-y-3">
          {state.notices.map((n: any) => (
            <div key={n.id} className={cardCls}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <b className="text-slate-900">{n.title}</b>
                  <p className="text-sm text-slate-500">{n.createdBy} · {fmtDateTime(n.createdAt)}</p>
                </div>
                {actor === "Super Admin" && (
                  <button className="text-red-700" aria-label="নোটিশ মুছুন" onClick={() => onDelete(n.id)}>
                    <Trash2 size={18} />
                  </button>
                )}
              </div>
              {n.body && <p className="mt-2 whitespace-pre-wrap text-slate-700">{n.body}</p>}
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

function TicketsView({ state, boarderById, onUpdate }: any) {
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-slate-900">অভিযোগ ও অনুরোধ</h1>
      {state.tickets.length === 0 ? (
        <p className="text-slate-600">এখনো কোনো অভিযোগ বা অনুরোধ আসেনি।</p>
      ) : (
        <div className="space-y-3">
          {state.tickets.map((t: Ticket) => (
            <TicketCard key={t.id} ticket={t} boarder={boarderById(t.boarderId)} onUpdate={onUpdate} />
          ))}
        </div>
      )}
    </div>
  );
}

function TicketCard({ ticket, boarder, onUpdate }: any) {
  const [status, setStatus] = useState<Ticket["status"]>(ticket.status);
  const [note, setNote] = useState(ticket.editorNote || "");
  return (
    <div className={cardCls}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <b className="text-slate-900">{boarder?.name || "বর্ডার"} <span className="font-medium text-slate-500">({boarder?.code}) · রুম {ticket.roomNumber || "—"}</span></b>
          <p className="text-sm text-slate-500">{ticket.category} · {fmtDateTime(ticket.createdAt)}</p>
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
          <Field label="এডিটরের মন্তব্য">
            <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        <button className={btnPrimary} onClick={() => onUpdate(ticket, status, note)}>সংরক্ষণ করুন</button>
      </div>
    </div>
  );
}

function SettingsView({ state, actor, onSave, onImport, showToast }: any) {
  const [address, setAddress] = useState(state.settings.address);
  const [phone, setPhone] = useState(state.settings.phone);
  const [whatsapp, setWhatsapp] = useState(state.settings.whatsapp);
  const [pin, setPin] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `smart-bachelor-home-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    showToast("ব্যাকআপ ফাইল ডাউনলোড হয়েছে।");
  };

  const importBackup = (file: File) => {
    file.text().then((text) => {
      try {
        const parsed = JSON.parse(text);
        if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.rooms)) throw new Error("bad");
        if (confirm("ব্যাকআপ থেকে তথ্য ফিরিয়ে আনলে বর্তমান তথ্য বদলে যাবে। এগিয়ে যাবেন?")) {
          onImport(parsed as AppState);
        }
      } catch { showToast("এই ফাইলটি সঠিক ব্যাকআপ নয়।"); }
    });
  };

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-slate-900">সেটিংস</h1>

      <div className={cardCls}>
        <h2 className="mb-4 font-bold text-slate-900">যোগাযোগের তথ্য</h2>
        <div className="grid gap-4 sm:grid-cols-2">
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
        <button className={`${btnPrimary} mt-4`}
          onClick={() => onSave({ address, phone, whatsapp }, "যোগাযোগের তথ্য হালনাগাদ")}>
          সংরক্ষণ করুন
        </button>
      </div>

      <div className={cardCls}>
        <h2 className="mb-1 font-bold text-slate-900">বর্ডার পোর্টালের PIN</h2>
        <p className="mb-4 text-sm text-slate-600">
          সব বর্ডার একই PIN দিয়ে নিজের হিসাব দেখবেন।
          {state.settings.pin ? " PIN সেট করা আছে।" : " এখনো PIN সেট করা হয়নি — সেট না করলে বর্ডাররা পোর্টালে ঢুকতে পারবেন না।"}
        </p>
        {actor === "Super Admin" ? (
          <div className="flex flex-wrap items-end gap-3">
            <Field label="নতুন PIN">
              <input className={inputCls} type="password" inputMode="numeric" value={pin}
                onChange={(e) => setPin(e.target.value)} placeholder="কমপক্ষে ৪ সংখ্যা" />
            </Field>
            <button className={btnPrimary} onClick={() => {
              if (pin.trim().length < 4) { showToast("PIN কমপক্ষে ৪ সংখ্যার হতে হবে।"); return; }
              onSave({ pin: pin.trim() }, "বর্ডার পোর্টালের PIN বদলানো হয়েছে");
              setPin("");
            }}>
              PIN সেট করুন
            </button>
          </div>
        ) : (
          <p className="text-slate-600">শুধু Super Admin PIN বদলাতে পারবেন।</p>
        )}
      </div>

      <div className={cardCls}>
        <h2 className="mb-1 font-bold text-slate-900">ব্যাকআপ</h2>
        <p className="mb-4 text-sm text-slate-600">
          সব তথ্য এই ব্রাউজারেই সংরক্ষিত থাকে। নিয়মিত ব্যাকআপ ফাইল ডাউনলোড করে রাখুন,
          অন্য কম্পিউটার বা ব্রাউজারে নিতে ব্যাকআপ ফিরিয়ে আনুন।
        </p>
        <div className="flex flex-wrap gap-2">
          <button className={btnPrimary} onClick={exportBackup}>
            <Download size={16} /> ব্যাকআপ ডাউনলোড করুন
          </button>
          <button className={btnGhost} onClick={() => fileRef.current?.click()}>
            ব্যাকআপ ফিরিয়ে আনুন
          </button>
          <input ref={fileRef} type="file" accept="application/json" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) importBackup(f); e.target.value = ""; }} />
        </div>
      </div>
    </div>
  );
}

function PortalView({ state, boarderId, onLogin, onLogout, paidOf, diningOf, dueOf, onTicket, showToast }: any) {
  const [selected, setSelected] = useState("");
  const [pin, setPin] = useState("");
  const [category, setCategory] = useState("রক্ষণাবেক্ষণ");
  const [description, setDescription] = useState("");
  const active = state.boarders.filter((b: Boarder) => b.status === "active");
  const me: Boarder | undefined = state.boarders.find((b: Boarder) => b.id === boarderId);

  if (!state.settings.pin) {
    return (
      <div className={`${cardCls} py-10 text-center`}>
        <KeyRound size={36} className="mx-auto text-teal-800" />
        <h1 className="mt-3 text-xl font-bold text-slate-900">বর্ডার পোর্টাল</h1>
        <p className="mx-auto mt-2 max-w-md text-slate-600">
          পোর্টাল এখনো চালু হয়নি। অনুগ্রহ করে অফিসে যোগাযোগ করুন।
        </p>
      </div>
    );
  }

  if (!me) {
    return (
      <div className={`${cardCls} mx-auto max-w-md`}>
        <h1 className="mb-1 text-xl font-bold text-slate-900">বর্ডার পোর্টাল</h1>
        <p className="mb-5 text-sm text-slate-600">নিজের নাম বেছে PIN দিয়ে নিজের হিসাব দেখুন।</p>
        {active.length === 0 ? (
          <p className="text-slate-600">এখনো কোনো বর্ডার যোগ করা হয়নি।</p>
        ) : (
          <form className="space-y-4" onSubmit={(e) => {
            e.preventDefault();
            if (!selected) { showToast("আগে নিজের নাম বেছে নিন।"); return; }
            if (pin !== state.settings.pin) { showToast("PIN ঠিক হয়নি। আবার চেষ্টা করুন।"); return; }
            onLogin(selected);
          }}>
            <Field label="আপনার নাম">
              <select className={inputCls} value={selected} onChange={(e) => setSelected(e.target.value)}>
                <option value="">নাম বেছে নিন</option>
                {active.map((b: Boarder) => {
                  const room = state.rooms.find((r: Room) => r.id === b.roomId);
                  return (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code}){room ? ` · রুম ${room.number}` : ""}
                    </option>
                  );
                })}
              </select>
            </Field>
            <Field label="PIN">
              <input className={inputCls} type="password" inputMode="numeric" value={pin}
                onChange={(e) => setPin(e.target.value)} />
            </Field>
            <button type="submit" className={`${btnPrimary} w-full`}>আমার হিসাব দেখুন</button>
          </form>
        )}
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
  const currentDue = myEntries.length ? dueOf(myEntries[0]) : 0;
  const room = state.rooms.find((r: Room) => r.id === me.roomId);
  const seat = state.seats.find((s: Seat) => s.id === me.seatId);
  const myTickets = state.tickets.filter((t: Ticket) => t.boarderId === me.id);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{me.name}</h1>
          <p className="text-slate-600">
            {me.code}{room && ` · রুম ${room.number} (${floorLabel(floorOf(room.number))})`}
            {seat && ` · ${seat.label}`} · মাসিক ভাড়া {money(me.rent)}
          </p>
        </div>
        <button className={btnGhost} onClick={onLogout}><LogOut size={16} /> লগআউট</button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className={cardCls}>
          <p className="text-sm text-slate-500">মোট পরিশোধ করেছেন</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{money(totalPaid)}</p>
        </div>
        <div className={cardCls}>
          <p className="text-sm text-slate-500">{currentDue < 0 ? "আপনার অগ্রিম আছে" : "বর্তমান বকেয়া"}</p>
          <p className={`mt-1 text-2xl font-bold ${currentDue > 0 ? "text-red-700" : "text-emerald-700"}`}>
            {money(currentDue)}
          </p>
        </div>
      </div>

      <div className={cardCls}>
        <h2 className="mb-3 font-bold text-slate-900">মাসে মাসে হিসাব</h2>
        {myEntries.length === 0 ? (
          <p className="text-slate-600">এখনো কোনো মাসের হিসাব তৈরি হয়নি।</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-[15px]">
              <thead>
                <tr className="bg-[#0b3b4f] text-left text-white">
                  {["মাস", "পূর্বের বকেয়া", "রানিং মাস", "ওয়াইফাই", "ডাইনিং", "আদায়", "বর্তমান বকেয়া", "স্বাক্ষর"].map((h) => (
                    <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {myEntries.map((e: BillingEntry) => {
                  const m = state.months.find((x: BillingMonth) => x.id === e.monthId);
                  const due = dueOf(e);
                  return (
                    <tr key={e.id} className="border-t border-slate-100">
                      <td className="px-3 py-2.5 font-medium">{m ? monthLabel(m.year, m.month) : "—"}</td>
                      <td className="px-3 py-2.5">{money(e.previousDue)}</td>
                      <td className="px-3 py-2.5">{money(e.runningRent)}</td>
                      <td className="px-3 py-2.5">{money(e.wifiBill)}</td>
                      <td className="px-3 py-2.5">{money(diningOf(e))} <span className="text-sm text-slate-500">({bnNum(e.mealCount)} মিল)</span></td>
                      <td className="px-3 py-2.5">{money(paidOf(e))}</td>
                      <td className={`px-3 py-2.5 font-bold ${due > 0 ? "text-red-700" : "text-emerald-700"}`}>
                        {due < 0 ? `অগ্রিম ${money(due)}` : money(due)}
                      </td>
                      <td className="px-3 py-2.5">
                        {e.signature
                          ? <span className="signature-font text-lg">{e.signature}</span>
                          : <span className="text-slate-400">—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className={cardCls}>
        <h2 className="mb-3 flex items-center gap-2 font-bold text-slate-900">
          <Receipt size={19} className="text-teal-800" /> আমার পরিশোধের তালিকা
        </h2>
        {myPayments.length === 0 ? (
          <p className="text-slate-600">এখনো কোনো পরিশোধের রেকর্ড নেই।</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {myPayments.map((p: Payment) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-slate-700">
                  {fmtDate(p.date)} · {p.method === "cash" ? "নগদ" : p.method === "bkash" ? "বিকাশ" : "নগদ (Nagad)"}
                  {p.trxId && ` · TrxID ${p.trxId}`}
                  <span className="block text-sm text-slate-500">রশিদ {p.receiptNo} · গ্রহণ করেছেন {p.receivedBy}</span>
                </span>
                <b className="text-emerald-700">{money(p.amount)}</b>
              </li>
            ))}
          </ul>
        )}
      </div>

      {state.notices.length > 0 && (
        <div className={cardCls}>
          <h2 className="mb-3 flex items-center gap-2 font-bold text-slate-900">
            <Bell size={19} className="text-teal-800" /> নোটিশ
          </h2>
          <div className="space-y-3">
            {state.notices.map((n: any) => (
              <div key={n.id} className="rounded-xl bg-teal-50 p-3.5">
                <b className="text-slate-900">{n.title}</b>
                <p className="text-sm text-slate-500">{fmtDateTime(n.createdAt)}</p>
                {n.body && <p className="mt-1 whitespace-pre-wrap text-slate-700">{n.body}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={cardCls}>
        <h2 className="mb-3 flex items-center gap-2 font-bold text-slate-900">
          <Wrench size={19} className="text-teal-800" /> অভিযোগ / অনুরোধ
        </h2>
        <form className="space-y-4" onSubmit={(e) => {
          e.preventDefault();
          if (!description.trim()) return;
          onTicket(category, description.trim());
          setDescription("");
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
          <button type="submit" className={btnPrimary}>পাঠান</button>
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
