import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Actor, AppState, RegistrationRequest } from "@/lib/types";

/**
 * Supabase client (browser only).
 *
 * The URL and publishable/anon key are public client values — they identify
 * the project, they do not grant access. All real protection is Row Level
 * Security + the Admin/Moderator allowlist + security-definer RPCs in
 * supabase/schema.sql. The service_role / secret key must NEVER appear here.
 *
 * NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY override the
 * defaults at build time (GitHub Actions variables). Empty/unset values use
 * the defaults; set NEXT_PUBLIC_SUPABASE_URL=off to force local-only mode.
 */
const DEFAULT_URL = "https://ubvwityojujelyjovmpc.supabase.co";
const DEFAULT_ANON_KEY = "sb_publishable_HgdIBKbfAA0dNt7FvbHeFw_UTVlj-tz";

const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const envKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const SUPABASE_URL = !envUrl ? DEFAULT_URL : envUrl === "off" ? "" : envUrl;
export const SUPABASE_ANON_KEY = !envKey ? DEFAULT_ANON_KEY : envKey;

/** Cloud mode is on when a project URL + anon key are configured. */
export const CLOUD_MODE = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}

export interface EditorProfile {
  email: string;
  role: Actor;
  name: string;
}

export interface CloudStateRow {
  data: AppState | null;
  version: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

/** Strip secrets before a state object leaves this browser. The boarder PIN
 *  never travels inside app_state (so never in backup/PDF/log either);
 *  it lives in the database portal_pin row (set_portal_pin RPC) and is
 *  read back only through the editor-only get_portal_pin RPC. */
export function stateForCloud(state: AppState): AppState {
  return {
    ...state,
    settings: { ...state.settings, pin: "", pinSet: Boolean(state.settings.pinSet || state.settings.pin) },
  };
}

/** Map a role label from the database to the two current roles, so a
 *  not-yet-migrated database row still displays correctly. */
export function normalizeRole(role: string): Actor {
  return role === "Admin" || role.startsWith("Super") ? "Admin" : "Moderator";
}

/** Role of the signed-in user, or null when not signed in / not allowlisted. */
export async function fetchEditorProfile(): Promise<EditorProfile | null> {
  const { data, error } = await supabase().rpc("my_editor_profile");
  if (error) throw error;
  if (!data) return null;
  const profile = data as EditorProfile;
  return { ...profile, role: normalizeRole(profile.role) };
}

export async function fetchCloudState(): Promise<CloudStateRow> {
  const { data, error } = await supabase().rpc("get_app_state");
  if (error) throw error;
  const row = data as {
    data: AppState | null; version: number;
    updated_at: string | null; updated_by: string | null;
  };
  return {
    data: row?.data ?? null,
    version: Number(row?.version ?? 0),
    updatedAt: row?.updated_at ?? null,
    updatedBy: row?.updated_by ?? null,
  };
}

export type SaveResult =
  | { ok: true; version: number }
  | { ok: false; conflict: true; version: number };

/** Optimistic-concurrency save: fails with conflict when another admin
 *  saved first, so one Admin/Moderator can never silently overwrite another. */
export async function saveCloudState(
  state: AppState, expectedVersion: number
): Promise<SaveResult> {
  const { data, error } = await supabase().rpc("save_app_state", {
    p_data: stateForCloud(state),
    p_expected_version: expectedVersion,
  });
  if (error) throw error;
  const res = data as { ok: boolean; version: number };
  return res.ok
    ? { ok: true, version: Number(res.version) }
    : { ok: false, conflict: true, version: Number(res.version) };
}

export interface PublicSettings {
  address: string;
  phone: string;
  whatsapp: string;
  /** পুরো বাসার মোট সিট (0 = এখনো বসানো হয়নি)। */
  totalSeats: number;
  /** সক্রিয় বর্ডার সংখ্যা — শুধু সংখ্যা, নাম নয়। খালি সিট =
   *  totalSeats − activeBoarders, public page-এ auto হিসাব। */
  activeBoarders: number;
  pinSet: boolean;
}

export async function fetchPublicSettings(): Promise<PublicSettings | null> {
  const { data, error } = await supabase().rpc("public_settings");
  if (error) throw error;
  return (data as PublicSettings) ?? null;
}

/** Boarder portal login: username (নামের শেষ অংশ + ফ্ল্যাট + রুম) +
 *  common PIN. PIN is verified inside the database; only this boarder's
 *  slice of the accounts comes back. Returns null for a wrong username
 *  or PIN (the caller shows one generic message for both). */
export async function portalLogin(
  username: string, pin: string
): Promise<AppState | null> {
  const { data, error } = await supabase().rpc("portal_login", {
    p_username: username,
    p_pin: pin,
  });
  if (error) throw error;
  return (data as AppState) ?? null;
}

export async function portalSubmitTicket(
  username: string, pin: string, category: string, description: string
): Promise<boolean> {
  const { data, error } = await supabase().rpc("portal_submit_ticket", {
    p_username: username,
    p_pin: pin,
    p_category: category,
    p_description: description,
  });
  if (error) throw error;
  return Boolean(data);
}

/** Portal থেকে Send Money Request: বিকাশ/নগদে টাকা পাঠিয়ে
 *  transaction ID দিয়ে Admin-দের জানানো। PIN database-এ যাচাই হয়,
 *  request সরাসরি online হিসাবের moneyRequests তালিকায় জমা হয়
 *  (অভিযোগের মতোই) — Admin panel-এর চিঠি বক্স page-এ approve-এর
 *  জন্য আসে। ফেরত: "ok" | "duplicate" (একই transaction ID আগেই
 *  আছে) | "invalid" | "auth"। */
export async function portalSubmitMoneyRequest(
  username: string, pin: string,
  amount: number, method: "bkash" | "nagad",
  trxId: string, senderNumber: string, note: string
): Promise<string> {
  const { data, error } = await supabase().rpc("portal_submit_money_request", {
    p_username: username,
    p_pin: pin,
    p_amount: amount,
    p_method: method,
    p_trx_id: trxId,
    p_sender_number: senderNumber,
    p_note: note,
  });
  if (error) throw error;
  return String(data || "");
}

/** Portal থেকে মিল বন্ধ/চালু (মালিকের নির্দেশ 2026-12-30): মিল
 *  auto চালু থাকে (দুপুর+রাত), বর্ডার শুধু দুপুর/রাত আলাদা করে
 *  বন্ধ বা আবার চালু করেন — আজকের বা সামনের তারিখের জন্য।
 *  PIN database-এ যাচাই হয়, অবস্থা online হিসাবের mealEntries
 *  তালিকায় জমা হয় আর বদলের পরিমাণটুকু (delta) ওই মাসের মিল
 *  সংখ্যায় যোগ/বিয়োগ হয়।
 *  ফেরত: "ok" | "locked" (মাস লক) | "dining_off" | "invalid" | "auth"। */
export async function portalSubmitMeal(
  username: string, pin: string, date: string,
  lunch: boolean, dinner: boolean
): Promise<string> {
  const { data, error } = await supabase().rpc("portal_submit_meal", {
    p_username: username,
    p_pin: pin,
    p_date: date,
    p_lunch: lunch,
    p_dinner: dinner,
  });
  if (error) throw error;
  return String(data || "");
}

/** Public registration: নতুন বর্ডার নিজের তথ্য দিয়ে request পাঠান।
 *  Login লাগে না; database RPC যাচাই করে (সব ঘর, ছবির আকার,
 *  একই NID/WhatsApp দিয়ে duplicate) request online হিসাবের
 *  registrationRequests তালিকায় জমা করে — Admin panel-এর
 *  চিঠি বক্সে approve-এর জন্য আসে।
 *  ফেরত: "ok" | "duplicate" | "invalid"। */
export async function submitRegistrationRequest(
  req: Omit<RegistrationRequest,
    "id" | "status" | "createdAt" | "updatedAt" |
    "reviewedBy" | "reviewedAt" | "boarderId">
): Promise<string> {
  const { data, error } = await supabase().rpc(
    "portal_submit_registration", { p_data: req });
  if (error) throw error;
  return String(data || "");
}

/** Any active Admin/Moderator (enforced in the database). Verification
 *  uses the bcrypt hash; the digits are also kept in the database so
 *  Settings can show the current PIN to a signed-in Admin/Moderator
 *  (owner instruction 2026-12-30). */
export async function setPortalPin(pin: string): Promise<void> {
  const { error } = await supabase().rpc("set_portal_pin", { p_pin: pin });
  if (error) throw error;
}

/** বর্তমান PIN-এর অঙ্ক — শুধু login করা Admin/Moderator পাবেন
 *  (database-এ যাচাই হয়), Settings-এর PIN ঘরে watermark আকারে
 *  দেখানোর জন্য। পুরনো নিয়মে set করা PIN-এর অঙ্ক জানা নেই বলে
 *  null আসবে; একবার নতুন করে set করলেই তারপর থেকে অঙ্ক আসবে।
 *  এই মান app_state-এ রাখা হয় না — backup/PDF/Admin Log-এ যাবে না। */
export async function fetchPortalPin(): Promise<string | null> {
  const { data, error } = await supabase().rpc("get_portal_pin");
  if (error) throw error;
  return typeof data === "string" && data ? data : null;
}

export interface EditorRecord {
  email: string;
  name: string;
  role: Actor;
  is_active: boolean;
}

/** Admin management — Admin only, enforced inside each RPC, including
 *  the guard that the last active Admin cannot be demoted or deactivated
 *  (lockout protection). Moderators never see or call these. */
export async function listEditors(): Promise<EditorRecord[]> {
  const { data, error } = await supabase().rpc("list_editors");
  if (error) throw error;
  return ((data as EditorRecord[]) ?? []).map((r) => ({
    ...r, role: normalizeRole(r.role),
  }));
}

export async function upsertEditor(
  email: string, name: string, role: Actor
): Promise<EditorRecord> {
  const { data, error } = await supabase().rpc("upsert_editor", {
    p_email: email, p_name: name, p_role: role,
  });
  if (error) throw error;
  return data as EditorRecord;
}

export async function setEditorActive(
  email: string, active: boolean
): Promise<EditorRecord> {
  const { data, error } = await supabase().rpc("set_editor_active", {
    p_email: email, p_active: active,
  });
  if (error) throw error;
  return data as EditorRecord;
}

export type CreateAccountResult =
  /** Account created and usable right away (email confirmation is off). */
  | "created"
  /** Account created, but the person must click the confirmation link
   *  sent to their email before the password works. */
  | "confirmation-needed"
  /** An account with this email already existed — its password was NOT
   *  changed; the old password (or a reset link) still applies. */
  | "already-registered";

/**
 * Create a login account for a newly appointed Admin/Moderator with the
 * password the appointing Admin set. There is no public sign-up on the
 * login page any more; this runs only from Settings → অ্যাডমিন ব্যবস্থাপনা
 * (Admin only in the UI, and access itself still comes from the
 * allowlist — an account alone grants no accounts data).
 *
 * A throwaway secondary client is used so the new account's session can
 * never replace the signed-in Admin's session: nothing is persisted
 * (persistSession: false) and the client is discarded afterwards. The
 * service_role key is never involved.
 *
 * Requires "Allow new users to sign up" to stay ON in Supabase Auth —
 * that toggle also gates this call. The allowlist remains the real gate.
 */
export async function createEditorAccount(
  email: string, password: string
): Promise<CreateAccountResult> {
  const secondary = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const { data, error } = await secondary.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: window.location.origin + window.location.pathname,
    },
  });
  if (error) {
    const code = (error as { code?: string }).code || "";
    if (code === "user_already_exists" ||
        /already registered|already exists/i.test(error.message)) {
      return "already-registered";
    }
    throw error;
  }
  // With email confirmation on, signUp for an existing email returns a
  // user with no identities instead of an error (anti-enumeration).
  if (data.user && Array.isArray(data.user.identities) &&
      data.user.identities.length === 0) {
    return "already-registered";
  }
  return data.session ? "created" : "confirmation-needed";
}
