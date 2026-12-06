from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

LedgerEntryType = Literal[
    "income",
    "band_expense",
    "member_contribution",
    "member_expense",
    "reimbursement",
]
LedgerEntryStatus = Literal["approved", "pending", "rejected"]

MEMBER_REQUIRED_TYPES: frozenset[str] = frozenset(
    {"member_contribution", "member_expense", "reimbursement"}
)
MEMBER_SUBMITTABLE_TYPES: frozenset[str] = frozenset(
    {"member_expense", "member_contribution"}
)


class LedgerEntryCreate(BaseModel):
    entry_type: LedgerEntryType
    amount_cents: int = Field(..., gt=0, le=100_000_000_00)
    entry_date: date
    category: str = Field(default="General", min_length=1, max_length=64)
    description: str = Field(..., min_length=1, max_length=255)
    notes: str | None = Field(default=None, max_length=2000)
    receipt_ref: str | None = Field(default=None, max_length=255)
    event_id: str | None = None
    member_user_id: str | None = None
    is_reimbursable: bool = True


class LedgerEntryUpdate(BaseModel):
    entry_type: LedgerEntryType | None = None
    amount_cents: int | None = Field(default=None, gt=0, le=100_000_000_00)
    entry_date: date | None = None
    category: str | None = Field(default=None, min_length=1, max_length=64)
    description: str | None = Field(default=None, min_length=1, max_length=255)
    notes: str | None = Field(default=None, max_length=2000)
    receipt_ref: str | None = Field(default=None, max_length=255)
    event_id: str | None = None
    member_user_id: str | None = None
    is_reimbursable: bool | None = None


class LedgerReviewRequest(BaseModel):
    action: Literal["approve", "reject"]
    review_notes: str | None = Field(default=None, max_length=255)


class LedgerReimburseRequest(BaseModel):
    member_user_id: str
    amount_cents: int = Field(..., gt=0, le=100_000_000_00)
    entry_date: date | None = None
    description: str | None = Field(default=None, max_length=255)
    notes: str | None = Field(default=None, max_length=2000)
    receipt_ref: str | None = Field(default=None, max_length=255)


class LedgerEntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    band_id: str
    event_id: str | None
    event_title: str | None = None
    member_user_id: str | None
    member_display_name: str | None = None
    entry_type: LedgerEntryType
    status: LedgerEntryStatus
    amount_cents: int
    entry_date: date
    category: str
    description: str
    notes: str | None
    receipt_ref: str | None
    is_reimbursable: bool
    created_by_user_id: str | None
    created_by_name: str | None = None
    reviewed_by_user_id: str | None
    reviewed_by_name: str | None = None
    reviewed_at: datetime | None
    review_notes: str | None
    created_at: datetime
    updated_at: datetime


class MemberLedgerSummary(BaseModel):
    user_id: str | None
    display_name: str
    is_current_member: bool
    cash_contributed_cents: int
    out_of_pocket_cents: int
    total_contributed_cents: int
    reimbursable_cents: int
    reimbursed_cents: int
    owed_cents: int
    pending_count: int
    pending_cents: int


class EventLedgerSummary(BaseModel):
    event_id: str
    event_title: str
    event_type: str
    start_at_utc: datetime
    income_cents: int
    expense_cents: int
    net_cents: int
    entry_count: int


class CategoryLedgerSummary(BaseModel):
    category: str
    income_cents: int
    expense_cents: int
    net_cents: int


class LedgerSummaryOut(BaseModel):
    band_fund_cash_cents: int
    total_income_cents: int
    total_band_expenses_cents: int
    total_out_of_pocket_cents: int
    total_expenses_cents: int
    total_member_contributions_cents: int
    total_reimbursed_cents: int
    total_owed_cents: int
    net_available_cents: int
    pending_count: int
    pending_total_cents: int
    members: list[MemberLedgerSummary]
    event_summaries: list[EventLedgerSummary]
    category_breakdown: list[CategoryLedgerSummary]
