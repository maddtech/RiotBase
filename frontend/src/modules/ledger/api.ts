import { clearToken, getBrowserTimezone, getToken } from "../../api/client";

export type LedgerEntryType =
  | "income"
  | "band_expense"
  | "member_contribution"
  | "member_expense"
  | "reimbursement";

export type LedgerEntryStatus = "approved" | "pending" | "rejected";

export interface LedgerEntry {
  id: string;
  band_id: string;
  event_id: string | null;
  event_title: string | null;
  member_user_id: string | null;
  member_display_name: string | null;
  entry_type: LedgerEntryType;
  status: LedgerEntryStatus;
  amount_cents: number;
  entry_date: string;
  category: string;
  description: string;
  notes: string | null;
  receipt_ref: string | null;
  is_reimbursable: boolean;
  created_by_user_id: string | null;
  created_by_name: string | null;
  reviewed_by_user_id: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface MemberLedgerSummary {
  user_id: string | null;
  display_name: string;
  is_current_member: boolean;
  cash_contributed_cents: number;
  out_of_pocket_cents: number;
  total_contributed_cents: number;
  reimbursable_cents: number;
  reimbursed_cents: number;
  owed_cents: number;
  pending_count: number;
  pending_cents: number;
}

export interface EventLedgerSummary {
  event_id: string;
  event_title: string;
  event_type: string;
  start_at_utc: string;
  income_cents: number;
  expense_cents: number;
  net_cents: number;
  entry_count: number;
}

export interface CategoryLedgerSummary {
  category: string;
  income_cents: number;
  expense_cents: number;
  net_cents: number;
}

export interface LedgerSummary {
  band_fund_cash_cents: number;
  total_income_cents: number;
  total_band_expenses_cents: number;
  total_out_of_pocket_cents: number;
  total_expenses_cents: number;
  total_member_contributions_cents: number;
  total_reimbursed_cents: number;
  total_owed_cents: number;
  net_available_cents: number;
  pending_count: number;
  pending_total_cents: number;
  members: MemberLedgerSummary[];
  event_summaries: EventLedgerSummary[];
  category_breakdown: CategoryLedgerSummary[];
}

export interface LedgerEntryCreatePayload {
  entry_type: LedgerEntryType;
  amount_cents: number;
  entry_date: string;
  category: string;
  description: string;
  notes?: string | null;
  receipt_ref?: string | null;
  event_id?: string | null;
  member_user_id?: string | null;
  is_reimbursable?: boolean;
}

export type LedgerEntryUpdatePayload = Partial<LedgerEntryCreatePayload>;

export interface LedgerReimbursePayload {
  member_user_id: string;
  amount_cents: number;
  entry_date?: string;
  description?: string;
  notes?: string | null;
  receipt_ref?: string | null;
}

export const ENTRY_TYPE_META: Record<
  LedgerEntryType,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    amountClass: string;
    sign: "+" | "-" | "";
  }
> = {
  income: {
    label: "Band Income",
    shortLabel: "Income",
    badgeClass:
      "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30",
    amountClass: "text-emerald-400",
    sign: "+",
  },
  band_expense: {
    label: "Band Fund Expense",
    shortLabel: "Fund Expense",
    badgeClass: "bg-rose-500/15 text-rose-300 border border-rose-500/30",
    amountClass: "text-rose-400",
    sign: "-",
  },
  member_contribution: {
    label: "Member Cash Contribution",
    shortLabel: "Contribution",
    badgeClass: "bg-sky-500/15 text-sky-300 border border-sky-500/30",
    amountClass: "text-sky-400",
    sign: "+",
  },
  member_expense: {
    label: "Member Out-of-Pocket Expense",
    shortLabel: "Out-of-Pocket",
    badgeClass: "bg-amber-500/15 text-amber-300 border border-amber-500/30",
    amountClass: "text-amber-300",
    sign: "",
  },
  reimbursement: {
    label: "Member Reimbursement",
    shortLabel: "Reimbursement",
    badgeClass:
      "bg-violet-500/15 text-violet-300 border border-violet-500/30",
    amountClass: "text-violet-300",
    sign: "-",
  },
};

export const SUGGESTED_CATEGORIES: Record<LedgerEntryType, string[]> = {
  income: [
    "Door / Guarantee",
    "Merch Sales",
    "Streaming / Digital",
    "Tips",
    "Other Income",
  ],
  band_expense: [
    "Rehearsal Space",
    "Promo & Flyers",
    "Gear & Maintenance",
    "Recording & Mixing",
    "Merch Production",
    "Travel & Gas",
    "Lodging",
    "Food & Hospitality",
    "Other Expense",
  ],
  member_expense: [
    "Gear & Maintenance",
    "Travel & Gas",
    "Promo & Flyers",
    "Rehearsal Space",
    "Merch Production",
    "Recording & Mixing",
    "Lodging",
    "Food & Hospitality",
    "Other Expense",
  ],
  member_contribution: ["Band Fund Contribution", "Band Dues", "Tour Deposit"],
  reimbursement: ["Member Reimbursement"],
};

export function formatCents(cents: number, showPlus = false): string {
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  const formatted = `${dollars.toLocaleString("en-US")}.${rem
    .toString()
    .padStart(2, "0")}`;
  if (negative) return `-$${formatted}`;
  if (showPlus && cents > 0) return `+$${formatted}`;
  return `$${formatted}`;
}

export function parseDollarsToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/[$,\s]/g, "");
  if (!cleaned || !/^\d+(\.\d{0,2})?$/.test(cleaned)) {
    return null;
  }
  const [wholePart, fracPart = ""] = cleaned.split(".");
  const dollars = parseInt(wholePart, 10);
  const cents = parseInt(fracPart.padEnd(2, "0"), 10);
  if (Number.isNaN(dollars) || Number.isNaN(cents)) return null;
  const total = dollars * 100 + cents;
  if (total <= 0 || total > 100_000_000_00) return null;
  return total;
}

export function centsToDollarInput(cents: number): string {
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${dollars}.${rem.toString().padStart(2, "0")}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

async function ledgerRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Timezone": getBrowserTimezone(),
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`/api/v1${path}`, { ...options, headers });
  if (!res.ok) {
    if (res.status === 401 && token) {
      clearToken();
    }
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody.detail || `Request failed (${res.status})`);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json();
}

export const ledgerApi = {
  getSummary: (bandId: string) =>
    ledgerRequest<LedgerSummary>(`/bands/${bandId}/ledger/summary`),

  listEntries: (
    bandId: string,
    params?: {
      entry_type?: LedgerEntryType | "";
      status?: LedgerEntryStatus | "";
      member_user_id?: string;
      event_id?: string;
      q?: string;
    },
  ) => {
    const query = new URLSearchParams();
    if (params?.entry_type) query.set("entry_type", params.entry_type);
    if (params?.status) query.set("status", params.status);
    if (params?.member_user_id)
      query.set("member_user_id", params.member_user_id);
    if (params?.event_id) query.set("event_id", params.event_id);
    if (params?.q?.trim()) query.set("q", params.q.trim());
    const qs = query.toString() ? `?${query.toString()}` : "";
    return ledgerRequest<LedgerEntry[]>(`/bands/${bandId}/ledger/entries${qs}`);
  },

  createEntry: (bandId: string, data: LedgerEntryCreatePayload) =>
    ledgerRequest<LedgerEntry>(`/bands/${bandId}/ledger/entries`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  updateEntry: (
    bandId: string,
    entryId: string,
    data: LedgerEntryUpdatePayload,
  ) =>
    ledgerRequest<LedgerEntry>(`/bands/${bandId}/ledger/entries/${entryId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  reviewEntry: (
    bandId: string,
    entryId: string,
    data: { action: "approve" | "reject"; review_notes?: string | null },
  ) =>
    ledgerRequest<LedgerEntry>(
      `/bands/${bandId}/ledger/entries/${entryId}/review`,
      {
        method: "POST",
        body: JSON.stringify(data),
      },
    ),

  recordReimbursement: (bandId: string, data: LedgerReimbursePayload) =>
    ledgerRequest<LedgerEntry>(`/bands/${bandId}/ledger/reimburse`, {
      method: "POST",
      body: JSON.stringify(data),
    }),

  deleteEntry: (bandId: string, entryId: string) =>
    ledgerRequest<void>(`/bands/${bandId}/ledger/entries/${entryId}`, {
      method: "DELETE",
    }),
};
