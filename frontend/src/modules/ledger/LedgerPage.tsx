import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  HandCoins,
  Plus,
  Receipt,
  Search,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import { api, type BandEvent, type BandMember } from "../../api/client";
import { useApp } from "../../context/AppContext";
import {
  centsToDollarInput,
  ENTRY_TYPE_META,
  formatCents,
  ledgerApi,
  parseDollarsToCents,
  SUGGESTED_CATEGORIES,
  todayIsoDate,
  type LedgerEntry,
  type LedgerEntryStatus,
  type LedgerEntryType,
  type LedgerSummary,
  type MemberLedgerSummary,
} from "./api";

type ActiveTab = "transactions" | "members" | "submissions" | "shows";

const ADMIN_ENTRY_TYPES: LedgerEntryType[] = [
  "income",
  "band_expense",
  "member_expense",
  "member_contribution",
  "reimbursement",
];

const MEMBER_ENTRY_TYPES: LedgerEntryType[] = [
  "member_expense",
  "member_contribution",
];

function csvEscape(val: string | number | boolean | null | undefined): string {
  const s = val == null ? "" : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const LedgerPage: React.FC = () => {
  const { activeBand, user } = useApp();
  const isAdmin = activeBand?.my_role === "admin";

  const [tab, setTab] = useState<ActiveTab>("transactions");
  const [summary, setSummary] = useState<LedgerSummary | null>(null);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [members, setMembers] = useState<BandMember[]>([]);
  const [events, setEvents] = useState<BandEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters for Transactions tab
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<LedgerEntryType | "">("");
  const [filterStatus, setFilterStatus] = useState<LedgerEntryStatus | "">("");
  const [filterMember, setFilterMember] = useState("");
  const [filterEvent, setFilterEvent] = useState("");

  // Create / Edit Entry / Submit Expense Modal state
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<LedgerEntry | null>(null);
  const [formType, setFormType] = useState<LedgerEntryType>("member_expense");
  const [formAmount, setFormAmount] = useState("");
  const [formDate, setFormDate] = useState(todayIsoDate());
  const [formCategory, setFormCategory] = useState("Gear & Maintenance");
  const [formCustomCategory, setFormCustomCategory] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formMemberId, setFormMemberId] = useState("");
  const [formEventId, setFormEventId] = useState("");
  const [formReimbursable, setFormReimbursable] = useState(true);
  const [formReceiptRef, setFormReceiptRef] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [savingEntry, setSavingEntry] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  // Settle Up / Reimburse Modal state (Admin)
  const [reimburseTarget, setReimburseTarget] =
    useState<MemberLedgerSummary | null>(null);
  const [reimburseAmount, setReimburseAmount] = useState("");
  const [reimburseDate, setReimburseDate] = useState(todayIsoDate());
  const [reimburseDesc, setReimburseDesc] = useState("");
  const [reimburseRef, setReimburseRef] = useState("");
  const [reimburseNotes, setReimburseNotes] = useState("");
  const [savingReimburse, setSavingReimburse] = useState(false);
  const [reimburseErr, setReimburseErr] = useState<string | null>(null);

  // Reject Submission Modal state (Admin)
  const [rejectTarget, setRejectTarget] = useState<LedgerEntry | null>(null);
  const [rejectNotes, setRejectNotes] = useState("");
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const bandId = activeBand?.id;

  const loadAll = useCallback(async () => {
    if (!bandId) return;
    setLoading(true);
    setError(null);
    try {
      const [sumData, entryData, memberData, eventData] = await Promise.all([
        ledgerApi.getSummary(bandId),
        ledgerApi.listEntries(bandId),
        api.listMembers(bandId),
        api.listEvents(bandId),
      ]);
      setSummary(sumData);
      setEntries(entryData);
      setMembers(memberData);
      setEvents(eventData);
    } catch (e: any) {
      setError(e.message || "Failed to load band ledger.");
    } finally {
      setLoading(false);
    }
  }, [bandId]);

  useEffect(() => {
    if (!bandId) return;
    let cancelled = false;
    Promise.all([
      ledgerApi.getSummary(bandId),
      ledgerApi.listEntries(bandId),
      api.listMembers(bandId),
      api.listEvents(bandId),
    ])
      .then(([sumData, entryData, memberData, eventData]) => {
        if (cancelled) return;
        setSummary(sumData);
        setEntries(entryData);
        setMembers(memberData);
        setEvents(eventData);
        setError(null);
      })
      .catch((e: any) => {
        if (!cancelled) {
          setError(e.message || "Failed to load band ledger.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [bandId]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (filterType && e.entry_type !== filterType) return false;
      if (filterStatus && e.status !== filterStatus) return false;
      if (filterMember && e.member_user_id !== filterMember) return false;
      if (filterEvent && e.event_id !== filterEvent) return false;
      if (q) {
        const hay = [
          e.description,
          e.category,
          e.notes || "",
          e.receipt_ref || "",
          e.member_display_name || "",
          e.event_title || "",
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    entries,
    searchQuery,
    filterType,
    filterStatus,
    filterMember,
    filterEvent,
  ]);

  const pendingEntries = useMemo(
    () => entries.filter((e) => e.status === "pending"),
    [entries],
  );

  const mySubmissions = useMemo(
    () =>
      entries.filter(
        (e) =>
          (e.entry_type === "member_expense" ||
            e.entry_type === "member_contribution") &&
          (e.member_user_id === user?.id || e.created_by_user_id === user?.id),
      ),
    [entries, user?.id],
  );

  const reviewedMemberSubmissions = useMemo(
    () =>
      entries.filter(
        (e) =>
          (e.entry_type === "member_expense" ||
            e.entry_type === "member_contribution") &&
          e.status !== "pending",
      ),
    [entries],
  );

  const openCreateModal = (defaultType?: LedgerEntryType) => {
    const chosenType: LedgerEntryType =
      defaultType || (isAdmin ? "income" : "member_expense");
    setEditingEntry(null);
    setFormType(chosenType);
    setFormAmount("");
    setFormDate(todayIsoDate());
    setFormCategory(SUGGESTED_CATEGORIES[chosenType][0] || "General");
    setFormCustomCategory("");
    setFormDescription("");
    setFormMemberId(user?.id || members[0]?.user_id || "");
    setFormEventId("");
    setFormReimbursable(true);
    setFormReceiptRef("");
    setFormNotes("");
    setFormErr(null);
    setEntryModalOpen(true);
  };

  const openEditModal = (entry: LedgerEntry) => {
    setEditingEntry(entry);
    setFormType(entry.entry_type);
    setFormAmount(centsToDollarInput(entry.amount_cents));
    setFormDate(entry.entry_date);
    const presets = SUGGESTED_CATEGORIES[entry.entry_type] || [];
    if (presets.includes(entry.category)) {
      setFormCategory(entry.category);
      setFormCustomCategory("");
    } else {
      setFormCategory("__custom__");
      setFormCustomCategory(entry.category);
    }
    setFormDescription(entry.description);
    setFormMemberId(entry.member_user_id || user?.id || "");
    setFormEventId(entry.event_id || "");
    setFormReimbursable(entry.is_reimbursable);
    setFormReceiptRef(entry.receipt_ref || "");
    setFormNotes(entry.notes || "");
    setFormErr(null);
    setEntryModalOpen(true);
  };

  const handleTypeChange = (nextType: LedgerEntryType) => {
    setFormType(nextType);
    const presets = SUGGESTED_CATEGORIES[nextType] || [];
    if (presets.length > 0 && !presets.includes(formCategory)) {
      setFormCategory(presets[0]);
      setFormCustomCategory("");
    }
    if (
      nextType === "member_expense" ||
      nextType === "member_contribution"
    ) {
      setFormReimbursable(true);
    }
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBand) return;
    setFormErr(null);

    const amountCents = parseDollarsToCents(formAmount);
    if (!amountCents) {
      setFormErr("Enter a valid positive amount (e.g. 42.50).");
      return;
    }

    const resolvedCategory =
      formCategory === "__custom__"
        ? formCustomCategory.trim() || "General"
        : formCategory.trim() || "General";

    const needsMember =
      formType === "member_expense" ||
      formType === "member_contribution" ||
      formType === "reimbursement";

    if (needsMember && isAdmin && !formMemberId) {
      setFormErr("Please select a band member.");
      return;
    }

    setSavingEntry(true);
    try {
      const payload = {
        entry_type: formType,
        amount_cents: amountCents,
        entry_date: formDate,
        category: resolvedCategory,
        description: formDescription.trim(),
        notes: formNotes.trim() || null,
        receipt_ref: formReceiptRef.trim() || null,
        event_id: formEventId || null,
        member_user_id: needsMember
          ? isAdmin
            ? formMemberId
            : user?.id || null
          : null,
        is_reimbursable:
          formType === "member_expense" || formType === "member_contribution"
            ? formReimbursable
            : false,
      };

      if (editingEntry) {
        await ledgerApi.updateEntry(activeBand.id, editingEntry.id, payload);
        setNotice("Ledger entry updated.");
      } else {
        await ledgerApi.createEntry(activeBand.id, payload);
        setNotice(
          isAdmin
            ? "Ledger entry recorded."
            : "Expense submitted for Band Admin approval.",
        );
      }

      setEntryModalOpen(false);
      await loadAll();
    } catch (err: any) {
      setFormErr(err.message || "Failed to save entry.");
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteEntry = async (entry: LedgerEntry) => {
    if (!activeBand) return;
    const msg =
      entry.status === "pending" && !isAdmin
        ? `Withdraw your pending submission "${entry.description}" (${formatCents(entry.amount_cents)})?`
        : `Delete "${entry.description}" (${formatCents(entry.amount_cents)})? This will recalculate balances.`;
    if (!confirm(msg)) return;
    try {
      await ledgerApi.deleteEntry(activeBand.id, entry.id);
      setNotice("Entry deleted.");
      await loadAll();
    } catch (err: any) {
      setError(err.message || "Failed to delete entry.");
    }
  };

  const handleApprove = async (entry: LedgerEntry) => {
    if (!activeBand) return;
    setReviewingId(entry.id);
    try {
      await ledgerApi.reviewEntry(activeBand.id, entry.id, {
        action: "approve",
      });
      setNotice(
        `Approved "${entry.description}" (${formatCents(entry.amount_cents)}) for ${entry.member_display_name || "member"}.`,
      );
      await loadAll();
    } catch (err: any) {
      setError(err.message || "Failed to approve submission.");
    } finally {
      setReviewingId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBand || !rejectTarget) return;
    setReviewingId(rejectTarget.id);
    try {
      await ledgerApi.reviewEntry(activeBand.id, rejectTarget.id, {
        action: "reject",
        review_notes: rejectNotes.trim() || null,
      });
      setNotice(`Rejected "${rejectTarget.description}".`);
      setRejectTarget(null);
      setRejectNotes("");
      await loadAll();
    } catch (err: any) {
      setError(err.message || "Failed to reject submission.");
    } finally {
      setReviewingId(null);
    }
  };

  const openReimburseModal = (memberSummary: MemberLedgerSummary) => {
    if (!memberSummary.user_id) return;
    setReimburseTarget(memberSummary);
    setReimburseAmount(
      memberSummary.owed_cents > 0
        ? centsToDollarInput(memberSummary.owed_cents)
        : "",
    );
    setReimburseDate(todayIsoDate());
    setReimburseDesc(`Reimbursement to ${memberSummary.display_name}`);
    setReimburseRef("");
    setReimburseNotes("");
    setReimburseErr(null);
  };

  const handleSaveReimburse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBand || !reimburseTarget?.user_id) return;
    setReimburseErr(null);
    const amountCents = parseDollarsToCents(reimburseAmount);
    if (!amountCents) {
      setReimburseErr("Enter a valid positive payout amount.");
      return;
    }
    setSavingReimburse(true);
    try {
      await ledgerApi.recordReimbursement(activeBand.id, {
        member_user_id: reimburseTarget.user_id,
        amount_cents: amountCents,
        entry_date: reimburseDate,
        description:
          reimburseDesc.trim() ||
          `Reimbursement to ${reimburseTarget.display_name}`,
        receipt_ref: reimburseRef.trim() || null,
        notes: reimburseNotes.trim() || null,
      });
      setNotice(
        `Recorded ${formatCents(amountCents)} reimbursement to ${reimburseTarget.display_name}.`,
      );
      setReimburseTarget(null);
      await loadAll();
    } catch (err: any) {
      setReimburseErr(err.message || "Failed to record reimbursement.");
    } finally {
      setSavingReimburse(false);
    }
  };

  const handleExportCsv = () => {
    if (!activeBand) return;
    const header = [
      "Date",
      "Type",
      "Status",
      "Category",
      "Description",
      "Amount",
      "Member",
      "Reimbursable",
      "Linked Event",
      "Receipt Ref",
      "Notes",
    ];
    const rows = filteredEntries.map((e) => [
      e.entry_date,
      ENTRY_TYPE_META[e.entry_type].label,
      e.status,
      e.category,
      e.description,
      (e.amount_cents / 100).toFixed(2),
      e.member_display_name || "",
      e.is_reimbursable ? "Yes" : "No",
      e.event_title || "",
      e.receipt_ref || "",
      e.notes || "",
    ]);
    const csv = [header, ...rows]
      .map((line) => line.map(csvEscape).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeBand.slug}-ledger-${todayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!activeBand) return null;

  const allowedFormTypes = isAdmin ? ADMIN_ENTRY_TYPES : MEMBER_ENTRY_TYPES;
  const currentCategoryPresets = SUGGESTED_CATEGORIES[formType] || [];
  const formNeedsMember =
    formType === "member_expense" ||
    formType === "member_contribution" ||
    formType === "reimbursement";

  const maxCategoryValue = Math.max(
    1,
    ...(summary?.category_breakdown.map((c) =>
      Math.max(c.income_cents, c.expense_cents),
    ) || [1]),
  );

  return (
    <div className="max-w-6xl space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5">
            <Wallet className="w-6 h-6 text-amber-400" />
            Band Fund &amp; Reimbursements
          </h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            Shared budget ledger, member contributions, expense submissions, and
            show P&amp;L for {activeBand.name}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {entries.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-sm flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4 text-zinc-400" />
              Export CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreateModal("member_expense")}
            className={`px-3.5 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5 cursor-pointer ${
              isAdmin
                ? "bg-zinc-800 hover:bg-zinc-700 text-amber-300 border border-amber-500/30"
                : "bg-amber-500 hover:bg-amber-400 text-zinc-950"
            }`}
          >
            <Receipt className="w-4 h-4" />
            Submit Expense
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => openCreateModal("income")}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold rounded-lg text-sm flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Record Entry
            </button>
          )}
        </div>
      </div>

      {/* Feedback banners */}
      {notice && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs rounded-lg flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-emerald-300/70 hover:text-emerald-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {error && (
        <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-300 text-xs rounded-lg flex items-center justify-between gap-2">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-red-300/70 hover:text-red-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      {loading && !summary ? (
        <div className="text-sm text-zinc-400 py-8">Loading ledger...</div>
      ) : (
        summary && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {/* 1. Band Fund Cash */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Band Fund Cash</span>
                  <Wallet className="w-4 h-4 text-emerald-400" />
                </div>
                <div
                  className={`text-2xl font-bold font-mono ${
                    summary.band_fund_cash_cents >= 0
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }`}
                >
                  {formatCents(summary.band_fund_cash_cents)}
                </div>
                <div className="text-[11px] text-zinc-500">
                  In: {formatCents(summary.total_income_cents)} income
                  {summary.total_member_contributions_cents > 0 &&
                    ` + ${formatCents(summary.total_member_contributions_cents)} contrib`}
                </div>
              </div>

              {/* 2. Unpaid Member Reimbursements */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Owed to Members</span>
                  <HandCoins className="w-4 h-4 text-amber-400" />
                </div>
                <div
                  className={`text-2xl font-bold font-mono ${
                    summary.total_owed_cents > 0
                      ? "text-amber-300"
                      : "text-emerald-400"
                  }`}
                >
                  {formatCents(summary.total_owed_cents)}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {summary.total_owed_cents === 0
                    ? "All member balances settled"
                    : `${formatCents(summary.total_reimbursed_cents)} reimbursed to date`}
                </div>
              </div>

              {/* 3. Net Available Budget */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Net Available Budget</span>
                  <TrendingUp className="w-4 h-4 text-sky-400" />
                </div>
                <div
                  className={`text-2xl font-bold font-mono ${
                    summary.net_available_cents >= 0
                      ? "text-zinc-100"
                      : "text-rose-400"
                  }`}
                >
                  {formatCents(summary.net_available_cents)}
                </div>
                <div className="text-[11px] text-zinc-500">
                  Cash on hand minus unpaid reimbursements
                </div>
              </div>

              {/* 4. Pending Expense Submissions */}
              <button
                type="button"
                onClick={() => setTab("submissions")}
                className="text-left bg-zinc-900 hover:bg-zinc-900/80 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 space-y-1.5 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Pending Submissions</span>
                  <Clock
                    className={`w-4 h-4 ${
                      summary.pending_count > 0
                        ? "text-amber-400"
                        : "text-zinc-500"
                    }`}
                  />
                </div>
                <div className="flex items-baseline gap-2">
                  <span
                    className={`text-2xl font-bold font-mono ${
                      summary.pending_count > 0
                        ? "text-amber-300"
                        : "text-zinc-300"
                    }`}
                  >
                    {summary.pending_count}
                  </span>
                  {summary.pending_total_cents > 0 && (
                    <span className="text-sm font-mono text-zinc-400">
                      ({formatCents(summary.pending_total_cents)})
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {summary.pending_count > 0
                    ? isAdmin
                      ? "Click to review & approve"
                      : "Awaiting Band Admin review"
                    : "No expenses awaiting review"}
                </div>
              </button>
            </div>

            {/* Section Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-800 pb-3">
              {(
                [
                  {
                    id: "transactions",
                    label: "Ledger",
                    icon: Wallet,
                    badge: entries.length,
                  },
                  {
                    id: "members",
                    label: "Member Contributions",
                    icon: Users,
                    badge: summary.members.filter((m) => m.owed_cents > 0)
                      .length,
                  },
                  {
                    id: "submissions",
                    label: isAdmin ? "Expense Approvals" : "My Submissions",
                    icon: Receipt,
                    badge: summary.pending_count,
                    highlight: summary.pending_count > 0,
                  },
                  {
                    id: "shows",
                    label: "Show P&L & Budget",
                    icon: Calendar,
                    badge: summary.event_summaries.length,
                  },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`px-3.5 py-2 rounded-lg text-sm flex items-center gap-2 transition-colors cursor-pointer ${
                      active
                        ? "bg-amber-500/15 text-amber-300 font-medium border border-amber-500/30"
                        : "text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 border border-transparent"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{t.label}</span>
                    {t.badge > 0 && (
                      <span
                        className={`text-[11px] font-mono px-1.5 py-0.5 rounded-full ${
                          "highlight" in t && t.highlight
                            ? "bg-amber-500 text-zinc-950 font-bold"
                            : "bg-zinc-800 text-zinc-300"
                        }`}
                      >
                        {t.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* TAB 1: TRANSACTIONS LEDGER */}
            {tab === "transactions" && (
              <div className="space-y-4">
                {/* Filter Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 bg-zinc-900 border border-zinc-800 rounded-xl p-3">
                  <div className="relative lg:col-span-2">
                    <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search description, category, receipt, member..."
                      className="w-full pl-9 pr-3 py-1.5 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                    />
                  </div>
                  <select
                    value={filterType}
                    onChange={(e) =>
                      setFilterType(e.target.value as LedgerEntryType | "")
                    }
                    className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                  >
                    <option value="">All entry types</option>
                    {ADMIN_ENTRY_TYPES.map((typeKey) => (
                      <option key={typeKey} value={typeKey}>
                        {ENTRY_TYPE_META[typeKey].label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={filterStatus}
                    onChange={(e) =>
                      setFilterStatus(e.target.value as LedgerEntryStatus | "")
                    }
                    className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                  >
                    <option value="">All statuses</option>
                    <option value="approved">Approved</option>
                    <option value="pending">Pending</option>
                    <option value="rejected">Rejected</option>
                  </select>
                  <select
                    value={filterMember}
                    onChange={(e) => setFilterMember(e.target.value)}
                    className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                  >
                    <option value="">All members</option>
                    {members.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        {m.display_name}
                      </option>
                    ))}
                  </select>
                  {events.length > 0 && (
                    <select
                      value={filterEvent}
                      onChange={(e) => setFilterEvent(e.target.value)}
                      className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-700 rounded-lg text-sm sm:col-span-2 lg:col-span-2"
                    >
                      <option value="">All gigs &amp; rehearsals</option>
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.title} ({ev.event_type})
                        </option>
                      ))}
                    </select>
                  )}
                  {(searchQuery ||
                    filterType ||
                    filterStatus ||
                    filterMember ||
                    filterEvent) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setFilterType("");
                        setFilterStatus("");
                        setFilterMember("");
                        setFilterEvent("");
                      }}
                      className="text-xs text-amber-400 hover:text-amber-300 px-2 py-1.5 text-left cursor-pointer"
                    >
                      Clear filters
                    </button>
                  )}
                </div>

                {/* Entries List */}
                {filteredEntries.length === 0 ? (
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-10 text-center space-y-2">
                    <Wallet className="w-8 h-8 text-zinc-600 mx-auto" />
                    <div className="text-sm font-medium text-zinc-300">
                      {entries.length === 0
                        ? "No ledger entries yet"
                        : "No entries match your current filters"}
                    </div>
                    <p className="text-xs text-zinc-500 max-w-md mx-auto">
                      {entries.length === 0
                        ? isAdmin
                          ? "Record your first gig payout, rehearsal expense, or have bandmates submit out-of-pocket expenses."
                          : "Submit an out-of-pocket expense or cash contribution so the band can track and reimburse you."
                        : "Try clearing or adjusting your filter selections."}
                    </p>
                  </div>
                ) : (
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl divide-y divide-zinc-800 overflow-hidden">
                    {filteredEntries.map((entry) => {
                      const meta = ENTRY_TYPE_META[entry.entry_type];
                      const canEdit =
                        isAdmin ||
                        (entry.status === "pending" &&
                          entry.created_by_user_id === user?.id);
                      return (
                        <div
                          key={entry.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-800/30 transition-colors"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-mono text-zinc-500">
                                {entry.entry_date}
                              </span>
                              <span
                                className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded ${meta.badgeClass}`}
                              >
                                {meta.shortLabel}
                              </span>
                              <span className="text-[11px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                                {entry.category}
                              </span>
                              {entry.status === "pending" && (
                                <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
                                  Pending Approval
                                </span>
                              )}
                              {entry.status === "rejected" && (
                                <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40">
                                  Rejected
                                </span>
                              )}
                              {(entry.entry_type === "member_expense" ||
                                entry.entry_type === "member_contribution") &&
                                !entry.is_reimbursable && (
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-400">
                                    Non-reimbursable
                                  </span>
                                )}
                            </div>

                            <div className="text-sm font-semibold text-zinc-100">
                              {entry.description}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                              {entry.member_display_name && (
                                <span>
                                  Member:{" "}
                                  <strong className="text-zinc-200 font-medium">
                                    {entry.member_display_name}
                                  </strong>
                                </span>
                              )}
                              {entry.event_title && (
                                <span className="flex items-center gap-1 text-amber-300/90">
                                  <Calendar className="w-3 h-3" />
                                  {entry.event_title}
                                </span>
                              )}
                              {entry.receipt_ref && (
                                <span className="font-mono text-zinc-400">
                                  Ref: {entry.receipt_ref}
                                </span>
                              )}
                            </div>

                            {entry.notes && (
                              <p className="text-xs text-zinc-500 whitespace-pre-line">
                                {entry.notes}
                              </p>
                            )}
                            {entry.review_notes && (
                              <p className="text-xs text-amber-300/80">
                                Review note: {entry.review_notes}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <div
                              className={`text-base font-bold font-mono ${
                                entry.status === "rejected"
                                  ? "text-zinc-500 line-through"
                                  : meta.amountClass
                              }`}
                            >
                              {meta.sign}
                              {formatCents(entry.amount_cents)}
                            </div>

                            <div className="flex items-center gap-1">
                              {isAdmin && entry.status === "pending" && (
                                <>
                                  <button
                                    type="button"
                                    disabled={reviewingId === entry.id}
                                    onClick={() => handleApprove(entry)}
                                    title="Approve submission"
                                    className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 cursor-pointer"
                                  >
                                    <Check className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={reviewingId === entry.id}
                                    onClick={() => {
                                      setRejectTarget(entry);
                                      setRejectNotes("");
                                    }}
                                    title="Reject submission"
                                    className="p-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 cursor-pointer"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                              {canEdit && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(entry)}
                                    title="Edit entry"
                                    className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteEntry(entry)}
                                    title="Delete entry"
                                    className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-zinc-800 cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: MEMBER CONTRIBUTIONS & REIMBURSEMENTS */}
            {tab === "members" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400 bg-zinc-900/70 border border-zinc-800 rounded-xl px-4 py-3">
                  <span>
                    Tracks approved cash contributions, out-of-pocket expenses,
                    and payouts for each band member.
                  </span>
                  <span className="font-mono text-zinc-300">
                    Total Contributed:{" "}
                    {formatCents(
                      summary.total_member_contributions_cents +
                        summary.total_out_of_pocket_cents,
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {summary.members.map((m) => (
                    <div
                      key={m.user_id || m.display_name}
                      className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-bold text-zinc-100">
                              {m.display_name}
                            </h3>
                            {!m.is_current_member && (
                              <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-800 text-zinc-400">
                                Former Member
                              </span>
                            )}
                            {m.user_id === user?.id && (
                              <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                                You
                              </span>
                            )}
                          </div>
                          {m.pending_count > 0 && (
                            <div className="text-xs text-amber-300/90 mt-0.5">
                              {m.pending_count} pending submission
                              {m.pending_count > 1 ? "s" : ""} (
                              {formatCents(m.pending_cents)})
                            </div>
                          )}
                        </div>

                        <div className="text-right">
                          <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                            {m.owed_cents > 0
                              ? "Band Owes"
                              : m.owed_cents < 0
                                ? "Overpaid"
                                : "Settled"}
                          </div>
                          <div
                            className={`text-xl font-bold font-mono ${
                              m.owed_cents > 0
                                ? "text-amber-300"
                                : m.owed_cents < 0
                                  ? "text-sky-400"
                                  : "text-emerald-400"
                            }`}
                          >
                            {formatCents(Math.abs(m.owed_cents))}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                        <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                          <div className="text-zinc-500 text-[11px]">
                            Out-of-Pocket
                          </div>
                          <div className="font-mono font-semibold text-zinc-200 mt-0.5">
                            {formatCents(m.out_of_pocket_cents)}
                          </div>
                        </div>
                        <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                          <div className="text-zinc-500 text-[11px]">
                            Cash Put In
                          </div>
                          <div className="font-mono font-semibold text-zinc-200 mt-0.5">
                            {formatCents(m.cash_contributed_cents)}
                          </div>
                        </div>
                        <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                          <div className="text-zinc-500 text-[11px]">
                            Reimbursable
                          </div>
                          <div className="font-mono font-semibold text-zinc-200 mt-0.5">
                            {formatCents(m.reimbursable_cents)}
                          </div>
                        </div>
                        <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
                          <div className="text-zinc-500 text-[11px]">
                            Reimbursed
                          </div>
                          <div className="font-mono font-semibold text-emerald-400 mt-0.5">
                            {formatCents(m.reimbursed_cents)}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800">
                        <button
                          type="button"
                          onClick={() => {
                            if (m.user_id) {
                              setFilterMember(m.user_id);
                              setTab("transactions");
                            }
                          }}
                          disabled={!m.user_id}
                          className="text-xs text-zinc-400 hover:text-zinc-200 disabled:opacity-40 cursor-pointer"
                        >
                          View member&apos;s entries &rarr;
                        </button>

                        {isAdmin && m.user_id && (
                          <button
                            type="button"
                            onClick={() => openReimburseModal(m)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                              m.owed_cents > 0
                                ? "bg-amber-500 hover:bg-amber-400 text-zinc-950"
                                : "bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                            }`}
                          >
                            <HandCoins className="w-3.5 h-3.5" />
                            {m.owed_cents > 0
                              ? `Settle Up (${formatCents(m.owed_cents)})`
                              : "Record Payout"}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 3: EXPENSE SUBMISSIONS & ADMIN APPROVALS */}
            {tab === "submissions" && (
              <div className="space-y-6">
                {isAdmin ? (
                  <>
                    {/* Admin Pending Review Queue */}
                    <section className="space-y-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-sm font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
                          <Clock className="w-4 h-4" /> Pending Expense
                          Submissions ({pendingEntries.length})
                        </h2>
                      </div>

                      {pendingEntries.length === 0 ? (
                        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-8 text-center space-y-1.5">
                          <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto" />
                          <div className="text-sm font-medium text-zinc-200">
                            All caught up!
                          </div>
                          <p className="text-xs text-zinc-500">
                            No band member expenses are waiting for approval.
                          </p>
                        </div>
                      ) : (
                        <div className="bg-zinc-900 border border-amber-500/30 rounded-xl divide-y divide-zinc-800 overflow-hidden">
                          {pendingEntries.map((entry) => (
                            <div
                              key={entry.id}
                              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-mono text-zinc-400">
                                    {entry.entry_date}
                                  </span>
                                  <span
                                    className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${ENTRY_TYPE_META[entry.entry_type].badgeClass}`}
                                  >
                                    {ENTRY_TYPE_META[entry.entry_type].label}
                                  </span>
                                  <span className="text-xs px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                                    {entry.category}
                                  </span>
                                </div>
                                <div className="text-base font-semibold text-zinc-100">
                                  {entry.description}
                                </div>
                                <div className="text-xs text-zinc-400 flex flex-wrap gap-x-3 gap-y-1">
                                  <span>
                                    Submitted by{" "}
                                    <strong className="text-zinc-200">
                                      {entry.member_display_name ||
                                        entry.created_by_name ||
                                        "Member"}
                                    </strong>
                                  </span>
                                  {entry.event_title && (
                                    <span className="text-amber-300">
                                      Show: {entry.event_title}
                                    </span>
                                  )}
                                  {entry.receipt_ref && (
                                    <span className="font-mono">
                                      Receipt: {entry.receipt_ref}
                                    </span>
                                  )}
                                  <span>
                                    {entry.is_reimbursable
                                      ? "Reimbursable"
                                      : "Non-reimbursable"}
                                  </span>
                                </div>
                                {entry.notes && (
                                  <p className="text-xs text-zinc-500">
                                    {entry.notes}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                                <div className="text-lg font-bold font-mono text-amber-300">
                                  {formatCents(entry.amount_cents)}
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={reviewingId === entry.id}
                                    onClick={() => handleApprove(entry)}
                                    className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-semibold rounded-lg text-xs flex items-center gap-1 cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={reviewingId === entry.id}
                                    onClick={() => {
                                      setRejectTarget(entry);
                                      setRejectNotes("");
                                    }}
                                    className="px-3 py-1.5 bg-zinc-800 hover:bg-red-500/20 text-red-300 border border-zinc-700 hover:border-red-500/40 rounded-lg text-xs flex items-center gap-1 cursor-pointer"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    Reject
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>

                    {/* Recent Reviewed Member Expenses */}
                    {reviewedMemberSubmissions.length > 0 && (
                      <section className="space-y-3">
                        <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                          Reviewed Member Expenses &amp; Contributions (
                          {reviewedMemberSubmissions.length})
                        </h2>
                        <div className="bg-zinc-900 border border-zinc-800 rounded-xl divide-y divide-zinc-800">
                          {reviewedMemberSubmissions.slice(0, 20).map((e) => (
                            <div
                              key={e.id}
                              className="p-3.5 flex items-center justify-between gap-3 text-sm"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-mono text-zinc-500">
                                    {e.entry_date}
                                  </span>
                                  <span className="font-medium text-zinc-200 truncate">
                                    {e.description}
                                  </span>
                                  <span
                                    className={`text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded ${
                                      e.status === "approved"
                                        ? "bg-emerald-500/15 text-emerald-300"
                                        : "bg-red-500/15 text-red-300"
                                    }`}
                                  >
                                    {e.status}
                                  </span>
                                </div>
                                <div className="text-xs text-zinc-500 mt-0.5">
                                  {e.member_display_name} • {e.category}
                                  {e.review_notes && ` • "${e.review_notes}"`}
                                </div>
                              </div>
                              <div className="font-mono font-semibold text-zinc-200 shrink-0">
                                {formatCents(e.amount_cents)}
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}
                  </>
                ) : (
                  /* Regular Member Submissions View */
                  <section className="space-y-4">
                    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="text-xs text-zinc-400">
                        Paid for gas, gear, flyers, or chipped in cash? Submit
                        your expense here so Band Admins can approve it and add
                        it to your reimbursement balance.
                      </div>
                      <button
                        type="button"
                        onClick={() => openCreateModal("member_expense")}
                        className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Submit New Expense
                      </button>
                    </div>

                    {mySubmissions.length === 0 ? (
                      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-8 text-center text-sm text-zinc-400">
                        You haven&apos;t submitted any expenses or contributions
                        yet.
                      </div>
                    ) : (
                      <div className="bg-zinc-900 border border-zinc-800 rounded-xl divide-y divide-zinc-800">
                        {mySubmissions.map((e) => (
                          <div
                            key={e.id}
                            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-mono text-zinc-500">
                                  {e.entry_date}
                                </span>
                                <span
                                  className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded ${
                                    e.status === "approved"
                                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                      : e.status === "pending"
                                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                                        : "bg-red-500/20 text-red-300 border border-red-500/30"
                                  }`}
                                >
                                  {e.status}
                                </span>
                                <span className="text-xs text-zinc-400">
                                  {e.category}
                                </span>
                              </div>
                              <div className="text-sm font-semibold text-zinc-100">
                                {e.description}
                              </div>
                              {e.review_notes && (
                                <div className="text-xs text-amber-300/80">
                                  Admin note: {e.review_notes}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-3">
                              <span className="font-mono font-bold text-zinc-100">
                                {formatCents(e.amount_cents)}
                              </span>
                              {e.status === "pending" && (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(e)}
                                    className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
                                    title="Edit submission"
                                  >
                                    <Edit3 className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteEntry(e)}
                                    className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-zinc-800 cursor-pointer"
                                    title="Withdraw submission"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </div>
            )}

            {/* TAB 4: SHOW P&L & CATEGORY BUDGET BREAKDOWN */}
            {tab === "shows" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Event P&L */}
                <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
                  <div>
                    <h2 className="text-base font-bold flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-amber-400" />
                      Show &amp; Event Profit / Loss
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Link ledger entries to a gig or rehearsal to track net
                      show performance.
                    </p>
                  </div>

                  {summary.event_summaries.length === 0 ? (
                    <div className="text-xs text-zinc-500 py-6 text-center border border-dashed border-zinc-800 rounded-lg">
                      No ledger entries are linked to events yet. Attach a gig
                      when recording income or expenses to see per-show P&amp;L.
                    </div>
                  ) : (
                    <div className="divide-y divide-zinc-800 border border-zinc-800 rounded-lg overflow-hidden">
                      {summary.event_summaries.map((ev) => (
                        <div
                          key={ev.event_id}
                          className="p-3.5 bg-zinc-950/50 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                setFilterEvent(ev.event_id);
                                setTab("transactions");
                              }}
                              className="text-sm font-semibold text-zinc-100 hover:text-amber-300 text-left truncate block cursor-pointer"
                            >
                              {ev.event_title}
                            </button>
                            <div className="text-[11px] text-zinc-500 mt-0.5 flex items-center gap-2">
                              <span>
                                {new Date(ev.start_at_utc).toLocaleDateString()}
                              </span>
                              <span>•</span>
                              <span className="text-emerald-400">
                                +{formatCents(ev.income_cents)}
                              </span>
                              <span className="text-rose-400">
                                -{formatCents(ev.expense_cents)}
                              </span>
                              <span>({ev.entry_count} entries)</span>
                            </div>
                          </div>
                          <div
                            className={`text-sm font-bold font-mono shrink-0 ${
                              ev.net_cents >= 0
                                ? "text-emerald-400"
                                : "text-rose-400"
                            }`}
                          >
                            {formatCents(ev.net_cents, true)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Category Budget Breakdown */}
                <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
                  <div>
                    <h2 className="text-base font-bold flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-amber-400" />
                      Budget by Category
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Approved operating income and expenses (fund +
                      out-of-pocket) grouped by category.
                    </p>
                  </div>

                  {summary.category_breakdown.length === 0 ? (
                    <div className="text-xs text-zinc-500 py-6 text-center border border-dashed border-zinc-800 rounded-lg">
                      Approved income and expenses will appear here by category.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {summary.category_breakdown.map((cat) => (
                        <div key={cat.category} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-zinc-200">
                              {cat.category}
                            </span>
                            <div className="flex items-center gap-3 font-mono">
                              {cat.income_cents > 0 && (
                                <span className="text-emerald-400 flex items-center gap-0.5">
                                  <ArrowDownLeft className="w-3 h-3" />
                                  {formatCents(cat.income_cents)}
                                </span>
                              )}
                              {cat.expense_cents > 0 && (
                                <span className="text-rose-400 flex items-center gap-0.5">
                                  <ArrowUpRight className="w-3 h-3" />
                                  {formatCents(cat.expense_cents)}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="h-2 bg-zinc-950 rounded-full overflow-hidden flex gap-0.5">
                            {cat.income_cents > 0 && (
                              <div
                                className="h-full bg-emerald-500/80 rounded-full"
                                style={{
                                  width: `${Math.max(4, Math.round((cat.income_cents / maxCategoryValue) * 100))}%`,
                                }}
                              />
                            )}
                            {cat.expense_cents > 0 && (
                              <div
                                className="h-full bg-rose-500/80 rounded-full"
                                style={{
                                  width: `${Math.max(4, Math.round((cat.expense_cents / maxCategoryValue) * 100))}%`,
                                }}
                              />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}
          </>
        )
      )}

      {/* MODAL 1: CREATE / EDIT LEDGER ENTRY OR SUBMIT EXPENSE */}
      {entryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">
                {editingEntry
                  ? "Edit Ledger Entry"
                  : isAdmin
                    ? "Record Ledger Entry"
                    : "Submit Expense / Contribution"}
              </h2>
              <button
                type="button"
                onClick={() => setEntryModalOpen(false)}
                className="p-1 rounded text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!isAdmin && !editingEntry && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs rounded-lg">
                Your submission will be marked <strong>Pending</strong> until a
                Band Admin approves it and adds it to your reimbursement
                balance.
              </div>
            )}

            {formErr && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-300 text-xs rounded-lg">
                {formErr}
              </div>
            )}

            <form onSubmit={handleSaveEntry} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Entry Type
                </label>
                <select
                  value={formType}
                  onChange={(e) =>
                    handleTypeChange(e.target.value as LedgerEntryType)
                  }
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                >
                  {allowedFormTypes.map((t) => (
                    <option key={t} value={t}>
                      {ENTRY_TYPE_META[t].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Amount (USD) *
                  </label>
                  <input
                    required
                    inputMode="decimal"
                    placeholder="0.00"
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Description *
                </label>
                <input
                  required
                  maxLength={255}
                  placeholder={
                    formType === "income"
                      ? "e.g. Door payout from Friday gig"
                      : formType === "member_expense"
                        ? "e.g. Printed 100 flyers + van gas"
                        : "Brief description"
                  }
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Category
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                  >
                    {currentCategoryPresets.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    <option value="__custom__">Custom category...</option>
                  </select>
                </div>

                {formCategory === "__custom__" && (
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">
                      Custom Category Name
                    </label>
                    <input
                      maxLength={64}
                      placeholder="e.g. Studio Mastering"
                      value={formCustomCategory}
                      onChange={(e) => setFormCustomCategory(e.target.value)}
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                    />
                  </div>
                )}

                {formNeedsMember && isAdmin && (
                  <div>
                    <label className="block text-xs font-medium text-zinc-400 mb-1">
                      Band Member *
                    </label>
                    <select
                      required
                      value={formMemberId}
                      onChange={(e) => setFormMemberId(e.target.value)}
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                    >
                      <option value="">Select member...</option>
                      {members.map((m) => (
                        <option key={m.user_id} value={m.user_id}>
                          {m.display_name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {(formType === "member_expense" ||
                formType === "member_contribution") && (
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formReimbursable}
                    onChange={(e) => setFormReimbursable(e.target.checked)}
                    className="accent-amber-500"
                  />
                  Count toward member&apos;s reimbursable balance (uncheck for
                  non-reimbursable band dues)
                </label>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Link to Gig / Rehearsal (Optional)
                </label>
                <select
                  value={formEventId}
                  onChange={(e) => setFormEventId(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                >
                  <option value="">No linked event</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} ({ev.event_type} •{" "}
                      {new Date(ev.start_at_utc).toLocaleDateString()})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Receipt / Payment Reference (Optional)
                </label>
                <input
                  maxLength={255}
                  placeholder="e.g. Receipt #4821, Venmo, Sweetwater invoice"
                  value={formReceiptRef}
                  onChange={(e) => setFormReceiptRef(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Any extra context for the band..."
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEntryModalOpen(false)}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEntry}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-semibold rounded-lg text-sm cursor-pointer"
                >
                  {savingEntry
                    ? "Saving..."
                    : editingEntry
                      ? "Save Changes"
                      : isAdmin
                        ? "Record Entry"
                        : "Submit for Approval"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: SETTLE UP / REIMBURSE MEMBER (ADMIN) */}
      {reimburseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold flex items-center gap-2">
                <HandCoins className="w-5 h-5 text-amber-400" />
                Reimburse {reimburseTarget.display_name}
              </h2>
              <button
                type="button"
                onClick={() => setReimburseTarget(null)}
                className="p-1 rounded text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-zinc-950 border border-zinc-800 rounded-lg text-xs flex items-center justify-between">
              <span className="text-zinc-400">Current Owed Balance</span>
              <span className="font-mono font-bold text-amber-300 text-sm">
                {formatCents(reimburseTarget.owed_cents)}
              </span>
            </div>

            {reimburseErr && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-300 text-xs rounded-lg">
                {reimburseErr}
              </div>
            )}

            <form onSubmit={handleSaveReimburse} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Payout Amount (USD) *
                  </label>
                  <input
                    required
                    inputMode="decimal"
                    value={reimburseAmount}
                    onChange={(e) => setReimburseAmount(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={reimburseDate}
                    onChange={(e) => setReimburseDate(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Description
                </label>
                <input
                  value={reimburseDesc}
                  onChange={(e) => setReimburseDesc(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Payment Method / Reference (Optional)
                </label>
                <input
                  placeholder="e.g. Cash at practice, Venmo, Zelle"
                  value={reimburseRef}
                  onChange={(e) => setReimburseRef(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={reimburseNotes}
                  onChange={(e) => setReimburseNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReimburseTarget(null)}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingReimburse}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 font-semibold rounded-lg text-sm cursor-pointer"
                >
                  {savingReimburse ? "Recording..." : "Confirm Payout"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: REJECT SUBMISSION (ADMIN) */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-red-300">
                Reject Expense Submission
              </h2>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="p-1 rounded text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              Rejecting{" "}
              <strong className="text-zinc-200">
                {rejectTarget.description}
              </strong>{" "}
              ({formatCents(rejectTarget.amount_cents)}) submitted by{" "}
              {rejectTarget.member_display_name || "member"}.
            </p>
            <form onSubmit={handleConfirmReject} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-zinc-400 mb-1">
                  Reason / Note (Optional)
                </label>
                <input
                  maxLength={255}
                  placeholder="e.g. Duplicate entry or please attach receipt #"
                  value={rejectNotes}
                  onChange={(e) => setRejectNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reviewingId === rejectTarget.id}
                  className="px-3.5 py-2 bg-red-500 hover:bg-red-400 text-zinc-950 font-semibold rounded-lg text-xs cursor-pointer"
                >
                  Reject Submission
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default LedgerPage;
