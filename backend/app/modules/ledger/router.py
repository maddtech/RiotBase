from datetime import date, datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.deps import require_band_admin, require_band_member, require_module
from app.models import Band, BandMember, Event, User
from app.modules.ledger.models import LedgerEntry
from app.modules.ledger.schemas import (
    CategoryLedgerSummary,
    EventLedgerSummary,
    LedgerEntryCreate,
    LedgerEntryOut,
    LedgerEntryStatus,
    LedgerEntryType,
    LedgerEntryUpdate,
    LedgerReimburseRequest,
    LedgerReviewRequest,
    LedgerSummaryOut,
    MEMBER_REQUIRED_TYPES,
    MEMBER_SUBMITTABLE_TYPES,
    MemberLedgerSummary,
)

router = APIRouter(prefix="/api/v1/bands/{band_id}/ledger", tags=["module-ledger"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _clean_text(value: str | None, max_len: int | None = None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    if not stripped:
        return None
    return stripped[:max_len] if max_len else stripped


def _serialize_entry(entry: LedgerEntry) -> LedgerEntryOut:
    member_name: str | None = None
    if entry.member_user is not None:
        member_name = entry.member_user.display_name
    elif entry.member_name_snapshot:
        member_name = entry.member_name_snapshot
    elif entry.entry_type in MEMBER_REQUIRED_TYPES:
        member_name = "Former Member"

    return LedgerEntryOut(
        id=entry.id,
        band_id=entry.band_id,
        event_id=entry.event_id,
        event_title=entry.event.title if entry.event else None,
        member_user_id=entry.member_user_id,
        member_display_name=member_name,
        entry_type=entry.entry_type,  # type: ignore[arg-type]
        status=entry.status,  # type: ignore[arg-type]
        amount_cents=entry.amount_cents,
        entry_date=entry.entry_date,
        category=entry.category,
        description=entry.description,
        notes=entry.notes,
        receipt_ref=entry.receipt_ref,
        is_reimbursable=entry.is_reimbursable,
        created_by_user_id=entry.created_by_user_id,
        created_by_name=entry.created_by_user.display_name if entry.created_by_user else None,
        reviewed_by_user_id=entry.reviewed_by_user_id,
        reviewed_by_name=entry.reviewed_by_user.display_name if entry.reviewed_by_user else None,
        reviewed_at=entry.reviewed_at,
        review_notes=entry.review_notes,
        created_at=entry.created_at,
        updated_at=entry.updated_at,
    )


def _load_entry_with_relations(db: Session, band_id: str, entry_id: str) -> LedgerEntry:
    entry = (
        db.query(LedgerEntry)
        .options(
            joinedload(LedgerEntry.event),
            joinedload(LedgerEntry.member_user),
            joinedload(LedgerEntry.created_by_user),
            joinedload(LedgerEntry.reviewed_by_user),
        )
        .filter(LedgerEntry.id == entry_id, LedgerEntry.band_id == band_id)
        .first()
    )
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ledger entry not found")
    return entry


def _validate_band_event(db: Session, band_id: str, event_id: str | None) -> str | None:
    if not event_id:
        return None
    ev = db.query(Event).filter(Event.id == event_id, Event.band_id == band_id).first()
    if not ev:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Linked event not found in this band",
        )
    return ev.id


def _resolve_band_member_user(
    db: Session, band_id: str, user_id: str | None, allow_historical: bool = False
) -> tuple[str, str]:
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A band member must be selected for this entry type",
        )
    row = (
        db.query(BandMember, User)
        .join(User, User.id == BandMember.user_id)
        .filter(BandMember.band_id == band_id, BandMember.user_id == user_id)
        .first()
    )
    if row:
        _, user = row
        return user.id, user.display_name

    if allow_historical:
        has_history = (
            db.query(LedgerEntry.id)
            .filter(LedgerEntry.band_id == band_id, LedgerEntry.member_user_id == user_id)
            .first()
        )
        if has_history:
            user = db.get(User, user_id)
            return user_id, user.display_name if user else "Former Member"

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Selected member does not belong to this band",
    )


@router.get("/summary", response_model=LedgerSummaryOut)
def get_ledger_summary(
    band: Band = Depends(require_module("ledger")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    # Fetch current band members so everyone appears in the contribution/reimbursement breakdown
    member_rows = (
        db.query(BandMember, User)
        .join(User, User.id == BandMember.user_id)
        .filter(BandMember.band_id == band.id)
        .order_by(BandMember.joined_at.asc())
        .all()
    )
    current_member_ids: set[str] = set()
    member_buckets: dict[str, dict] = {}
    for _, u in member_rows:
        current_member_ids.add(u.id)
        member_buckets[u.id] = {
            "user_id": u.id,
            "display_name": u.display_name,
            "is_current_member": True,
            "cash_contributed_cents": 0,
            "out_of_pocket_cents": 0,
            "reimbursable_cents": 0,
            "reimbursed_cents": 0,
            "pending_count": 0,
            "pending_cents": 0,
        }

    entries = (
        db.query(LedgerEntry)
        .options(joinedload(LedgerEntry.event), joinedload(LedgerEntry.member_user))
        .filter(LedgerEntry.band_id == band.id)
        .all()
    )

    total_income = 0
    total_band_expenses = 0
    total_out_of_pocket = 0
    total_member_contributions = 0
    total_reimbursed = 0
    pending_count = 0
    pending_total = 0

    event_buckets: dict[str, dict] = {}
    category_buckets: dict[str, dict] = {}

    def _get_member_bucket(e: LedgerEntry) -> dict | None:
        if e.member_user_id:
            if e.member_user_id not in member_buckets:
                name = (
                    e.member_user.display_name
                    if e.member_user
                    else (e.member_name_snapshot or "Former Member")
                )
                member_buckets[e.member_user_id] = {
                    "user_id": e.member_user_id,
                    "display_name": name,
                    "is_current_member": e.member_user_id in current_member_ids,
                    "cash_contributed_cents": 0,
                    "out_of_pocket_cents": 0,
                    "reimbursable_cents": 0,
                    "reimbursed_cents": 0,
                    "pending_count": 0,
                    "pending_cents": 0,
                }
            return member_buckets[e.member_user_id]
        if e.entry_type in MEMBER_REQUIRED_TYPES:
            fallback_name = e.member_name_snapshot or "Former Member"
            key = f"deleted:{fallback_name.lower()}"
            if key not in member_buckets:
                member_buckets[key] = {
                    "user_id": None,
                    "display_name": fallback_name,
                    "is_current_member": False,
                    "cash_contributed_cents": 0,
                    "out_of_pocket_cents": 0,
                    "reimbursable_cents": 0,
                    "reimbursed_cents": 0,
                    "pending_count": 0,
                    "pending_cents": 0,
                }
            return member_buckets[key]
        return None

    for e in entries:
        if e.status == "pending":
            pending_count += 1
            pending_total += e.amount_cents
            bucket = _get_member_bucket(e)
            if bucket is not None:
                bucket["pending_count"] += 1
                bucket["pending_cents"] += e.amount_cents
            continue

        if e.status != "approved":
            continue

        # Aggregate band totals
        if e.entry_type == "income":
            total_income += e.amount_cents
        elif e.entry_type == "band_expense":
            total_band_expenses += e.amount_cents
        elif e.entry_type == "member_contribution":
            total_member_contributions += e.amount_cents
            bucket = _get_member_bucket(e)
            if bucket is not None:
                bucket["cash_contributed_cents"] += e.amount_cents
                if e.is_reimbursable:
                    bucket["reimbursable_cents"] += e.amount_cents
        elif e.entry_type == "member_expense":
            total_out_of_pocket += e.amount_cents
            bucket = _get_member_bucket(e)
            if bucket is not None:
                bucket["out_of_pocket_cents"] += e.amount_cents
                if e.is_reimbursable:
                    bucket["reimbursable_cents"] += e.amount_cents
        elif e.entry_type == "reimbursement":
            total_reimbursed += e.amount_cents
            bucket = _get_member_bucket(e)
            if bucket is not None:
                bucket["reimbursed_cents"] += e.amount_cents

        # Event P&L (income vs band_expense + member_expense; reimbursements don't double-count)
        if e.event_id and e.event and e.entry_type in {"income", "band_expense", "member_expense"}:
            eb = event_buckets.setdefault(
                e.event_id,
                {
                    "event_id": e.event.id,
                    "event_title": e.event.title,
                    "event_type": e.event.event_type,
                    "start_at_utc": e.event.start_at_utc,
                    "income_cents": 0,
                    "expense_cents": 0,
                    "entry_count": 0,
                },
            )
            if e.entry_type == "income":
                eb["income_cents"] += e.amount_cents
            else:
                eb["expense_cents"] += e.amount_cents
            eb["entry_count"] += 1

        # Category breakdown (operating income vs operating expenses)
        if e.entry_type in {"income", "band_expense", "member_expense"}:
            cat_label = e.category.strip() or "General"
            cb = category_buckets.setdefault(
                cat_label,
                {"category": cat_label, "income_cents": 0, "expense_cents": 0},
            )
            if e.entry_type == "income":
                cb["income_cents"] += e.amount_cents
            else:
                cb["expense_cents"] += e.amount_cents

    member_summaries: list[MemberLedgerSummary] = []
    total_owed = 0
    for b in member_buckets.values():
        total_contributed = b["cash_contributed_cents"] + b["out_of_pocket_cents"]
        owed = b["reimbursable_cents"] - b["reimbursed_cents"]
        total_owed += owed
        member_summaries.append(
            MemberLedgerSummary(
                user_id=b["user_id"],
                display_name=b["display_name"],
                is_current_member=b["is_current_member"],
                cash_contributed_cents=b["cash_contributed_cents"],
                out_of_pocket_cents=b["out_of_pocket_cents"],
                total_contributed_cents=total_contributed,
                reimbursable_cents=b["reimbursable_cents"],
                reimbursed_cents=b["reimbursed_cents"],
                owed_cents=owed,
                pending_count=b["pending_count"],
                pending_cents=b["pending_cents"],
            )
        )
    member_summaries.sort(
        key=lambda m: (-m.owed_cents, -m.total_contributed_cents, m.display_name.lower())
    )

    event_summaries = [
        EventLedgerSummary(
            event_id=eb["event_id"],
            event_title=eb["event_title"],
            event_type=eb["event_type"],
            start_at_utc=eb["start_at_utc"],
            income_cents=eb["income_cents"],
            expense_cents=eb["expense_cents"],
            net_cents=eb["income_cents"] - eb["expense_cents"],
            entry_count=eb["entry_count"],
        )
        for eb in event_buckets.values()
    ]
    event_summaries.sort(key=lambda x: x.start_at_utc, reverse=True)

    category_breakdown = [
        CategoryLedgerSummary(
            category=cb["category"],
            income_cents=cb["income_cents"],
            expense_cents=cb["expense_cents"],
            net_cents=cb["income_cents"] - cb["expense_cents"],
        )
        for cb in category_buckets.values()
    ]
    category_breakdown.sort(
        key=lambda c: (-(c.income_cents + c.expense_cents), c.category.lower())
    )

    band_fund_cash = (
        total_income
        + total_member_contributions
        - total_band_expenses
        - total_reimbursed
    )
    total_expenses = total_band_expenses + total_out_of_pocket

    return LedgerSummaryOut(
        band_fund_cash_cents=band_fund_cash,
        total_income_cents=total_income,
        total_band_expenses_cents=total_band_expenses,
        total_out_of_pocket_cents=total_out_of_pocket,
        total_expenses_cents=total_expenses,
        total_member_contributions_cents=total_member_contributions,
        total_reimbursed_cents=total_reimbursed,
        total_owed_cents=total_owed,
        net_available_cents=band_fund_cash - total_owed,
        pending_count=pending_count,
        pending_total_cents=pending_total,
        members=member_summaries,
        event_summaries=event_summaries,
        category_breakdown=category_breakdown,
    )


@router.get("/entries", response_model=list[LedgerEntryOut])
def list_ledger_entries(
    entry_type: LedgerEntryType | None = Query(default=None),
    entry_status: LedgerEntryStatus | None = Query(default=None, alias="status"),
    member_user_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    category: str | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    q: str | None = Query(default=None),
    band: Band = Depends(require_module("ledger")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    query = (
        db.query(LedgerEntry)
        .options(
            joinedload(LedgerEntry.event),
            joinedload(LedgerEntry.member_user),
            joinedload(LedgerEntry.created_by_user),
            joinedload(LedgerEntry.reviewed_by_user),
        )
        .filter(LedgerEntry.band_id == band.id)
    )

    if entry_type:
        query = query.filter(LedgerEntry.entry_type == entry_type)
    if entry_status:
        query = query.filter(LedgerEntry.status == entry_status)
    if member_user_id:
        query = query.filter(LedgerEntry.member_user_id == member_user_id)
    if event_id:
        query = query.filter(LedgerEntry.event_id == event_id)
    if category:
        query = query.filter(LedgerEntry.category == category)
    if date_from:
        query = query.filter(LedgerEntry.entry_date >= date_from)
    if date_to:
        query = query.filter(LedgerEntry.entry_date <= date_to)
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            or_(
                LedgerEntry.description.ilike(like),
                LedgerEntry.category.ilike(like),
                LedgerEntry.notes.ilike(like),
                LedgerEntry.receipt_ref.ilike(like),
                LedgerEntry.member_name_snapshot.ilike(like),
            )
        )

    rows = query.order_by(LedgerEntry.entry_date.desc(), LedgerEntry.created_at.desc()).all()
    return [_serialize_entry(row) for row in rows]


@router.post("/entries", response_model=LedgerEntryOut, status_code=status.HTTP_201_CREATED)
def create_ledger_entry(
    payload: LedgerEntryCreate,
    band: Band = Depends(require_module("ledger")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    is_admin = membership.role == "admin"

    if not is_admin and payload.entry_type not in MEMBER_SUBMITTABLE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only band admins can record band income, direct fund expenses, or reimbursements. Submit an out-of-pocket expense or contribution instead.",
        )

    event_id = _validate_band_event(db, band.id, payload.event_id)

    resolved_member_id: str | None = None
    resolved_member_name: str | None = None
    if payload.entry_type in MEMBER_REQUIRED_TYPES:
        if is_admin:
            target_uid = payload.member_user_id or membership.user_id
            resolved_member_id, resolved_member_name = _resolve_band_member_user(
                db,
                band.id,
                target_uid,
                allow_historical=(payload.entry_type == "reimbursement"),
            )
        else:
            # Non-admin members always submit expenses/contributions under themselves
            resolved_member_id, resolved_member_name = _resolve_band_member_user(
                db, band.id, membership.user_id
            )

    if payload.entry_type in {"income", "band_expense", "reimbursement"}:
        is_reimbursable = False
    else:
        is_reimbursable = bool(payload.is_reimbursable)

    now = _utcnow()
    entry_status: LedgerEntryStatus = "approved" if is_admin else "pending"

    entry = LedgerEntry(
        band_id=band.id,
        event_id=event_id,
        member_user_id=resolved_member_id,
        member_name_snapshot=resolved_member_name,
        entry_type=payload.entry_type,
        status=entry_status,
        amount_cents=payload.amount_cents,
        entry_date=payload.entry_date,
        category=_clean_text(payload.category, 64) or "General",
        description=_clean_text(payload.description, 255) or "Ledger Entry",
        notes=_clean_text(payload.notes, 2000),
        receipt_ref=_clean_text(payload.receipt_ref, 255),
        is_reimbursable=is_reimbursable,
        created_by_user_id=membership.user_id,
        reviewed_by_user_id=membership.user_id if is_admin else None,
        reviewed_at=now if is_admin else None,
    )
    db.add(entry)
    db.commit()

    return _serialize_entry(_load_entry_with_relations(db, band.id, entry.id))


@router.patch("/entries/{entry_id}", response_model=LedgerEntryOut)
def update_ledger_entry(
    entry_id: str,
    payload: LedgerEntryUpdate,
    band: Band = Depends(require_module("ledger")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    entry = _load_entry_with_relations(db, band.id, entry_id)
    is_admin = membership.role == "admin"

    if not is_admin:
        if entry.created_by_user_id != membership.user_id or entry.status != "pending":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Members can only edit their own pending expense submissions.",
            )

    fields = payload.model_fields_set
    next_type = payload.entry_type if "entry_type" in fields and payload.entry_type else entry.entry_type

    if not is_admin and next_type not in MEMBER_SUBMITTABLE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Members can only submit out-of-pocket expenses or member contributions.",
        )

    entry.entry_type = next_type

    if "amount_cents" in fields and payload.amount_cents is not None:
        entry.amount_cents = payload.amount_cents
    if "entry_date" in fields and payload.entry_date is not None:
        entry.entry_date = payload.entry_date
    if "category" in fields and payload.category is not None:
        entry.category = _clean_text(payload.category, 64) or "General"
    if "description" in fields and payload.description is not None:
        entry.description = _clean_text(payload.description, 255) or entry.description
    if "notes" in fields:
        entry.notes = _clean_text(payload.notes, 2000)
    if "receipt_ref" in fields:
        entry.receipt_ref = _clean_text(payload.receipt_ref, 255)
    if "event_id" in fields:
        entry.event_id = _validate_band_event(db, band.id, payload.event_id)

    if next_type in MEMBER_REQUIRED_TYPES:
        if is_admin:
            target_uid = (
                payload.member_user_id if "member_user_id" in fields else entry.member_user_id
            )
            if target_uid:
                resolved_uid, resolved_name = _resolve_band_member_user(
                    db,
                    band.id,
                    target_uid,
                    allow_historical=True,
                )
                entry.member_user_id = resolved_uid
                entry.member_name_snapshot = resolved_name
            elif entry.member_user_id is None and not entry.member_name_snapshot:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="A band member must be selected for this entry type",
                )
        else:
            # Non-admin member cannot reassign ownership
            resolved_uid, resolved_name = _resolve_band_member_user(
                db, band.id, membership.user_id
            )
            entry.member_user_id = resolved_uid
            entry.member_name_snapshot = resolved_name
    else:
        entry.member_user_id = None
        entry.member_name_snapshot = None

    if next_type in {"income", "band_expense", "reimbursement"}:
        entry.is_reimbursable = False
    elif "is_reimbursable" in fields and payload.is_reimbursable is not None:
        entry.is_reimbursable = bool(payload.is_reimbursable)

    db.commit()
    return _serialize_entry(_load_entry_with_relations(db, band.id, entry.id))


@router.post("/entries/{entry_id}/review", response_model=LedgerEntryOut)
def review_ledger_entry(
    entry_id: str,
    payload: LedgerReviewRequest,
    band: Band = Depends(require_module("ledger")),
    membership: BandMember = Depends(require_band_admin),
    db: Session = Depends(get_db),
):
    entry = _load_entry_with_relations(db, band.id, entry_id)
    entry.status = "approved" if payload.action == "approve" else "rejected"
    entry.reviewed_by_user_id = membership.user_id
    entry.reviewed_at = _utcnow()
    entry.review_notes = _clean_text(payload.review_notes, 255)
    db.commit()
    return _serialize_entry(_load_entry_with_relations(db, band.id, entry.id))


@router.post("/reimburse", response_model=LedgerEntryOut, status_code=status.HTTP_201_CREATED)
def record_member_reimbursement(
    payload: LedgerReimburseRequest,
    band: Band = Depends(require_module("ledger")),
    membership: BandMember = Depends(require_band_admin),
    db: Session = Depends(get_db),
):
    resolved_uid, resolved_name = _resolve_band_member_user(
        db, band.id, payload.member_user_id, allow_historical=True
    )
    now = _utcnow()
    entry_date = payload.entry_date or now.date()
    description = (
        _clean_text(payload.description, 255)
        or f"Reimbursement to {resolved_name}"
    )

    entry = LedgerEntry(
        band_id=band.id,
        event_id=None,
        member_user_id=resolved_uid,
        member_name_snapshot=resolved_name,
        entry_type="reimbursement",
        status="approved",
        amount_cents=payload.amount_cents,
        entry_date=entry_date,
        category="Member Reimbursement",
        description=description,
        notes=_clean_text(payload.notes, 2000),
        receipt_ref=_clean_text(payload.receipt_ref, 255),
        is_reimbursable=False,
        created_by_user_id=membership.user_id,
        reviewed_by_user_id=membership.user_id,
        reviewed_at=now,
    )
    db.add(entry)
    db.commit()
    return _serialize_entry(_load_entry_with_relations(db, band.id, entry.id))


@router.delete("/entries/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_ledger_entry(
    entry_id: str,
    band: Band = Depends(require_module("ledger")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    entry = _load_entry_with_relations(db, band.id, entry_id)
    is_admin = membership.role == "admin"
    if not is_admin:
        if entry.created_by_user_id != membership.user_id or entry.status != "pending":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Members can only withdraw their own pending expense submissions.",
            )
    db.delete(entry)
    db.commit()
    return None
