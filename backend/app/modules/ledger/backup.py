import uuid
from datetime import date, datetime, timezone
from typing import Any
from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models import Band, User
from app.modules.ledger.models import LedgerEntry

VALID_ENTRY_TYPES = {
    "income",
    "band_expense",
    "member_contribution",
    "member_expense",
    "reimbursement",
}
VALID_STATUSES = {"approved", "pending", "rejected"}


def _clean_str(value: Any, max_len: int | None = None) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    return text[:max_len] if max_len else text


def _parse_iso_date(value: Any, field_name: str) -> date:
    if not isinstance(value, str) or not value.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid or missing date for {field_name}",
        )
    try:
        return date.fromisoformat(value.strip()[:10])
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid ISO date format for {field_name}: {value}",
        )


def _parse_optional_utc_datetime(value: Any) -> datetime | None:
    if not isinstance(value, str) or not value.strip():
        return None
    raw = value.strip()
    if raw.endswith("Z"):
        raw = f"{raw[:-1]}+00:00"
    try:
        parsed = datetime.fromisoformat(raw)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def _allocate_ledger_id(incoming_id: Any, db: Session, allocated: set[str]) -> str:
    candidate = _clean_str(incoming_id, 36)
    if candidate and candidate not in allocated and db.get(LedgerEntry, candidate) is None:
        allocated.add(candidate)
        return candidate
    generated = str(uuid.uuid4())
    allocated.add(generated)
    return generated


def export_band_ledger_entries(db: Session, band_id: str) -> list[dict[str, Any]]:
    entries = (
        db.query(LedgerEntry)
        .options(joinedload(LedgerEntry.member_user))
        .filter(LedgerEntry.band_id == band_id)
        .order_by(LedgerEntry.entry_date.asc(), LedgerEntry.created_at.asc())
        .all()
    )
    return [
        {
            "id": e.id,
            "event_id": e.event_id,
            "member_user_id": e.member_user_id,
            "member_name_snapshot": (
                e.member_user.display_name if e.member_user else e.member_name_snapshot
            ),
            "entry_type": e.entry_type,
            "status": e.status,
            "amount_cents": e.amount_cents,
            "entry_date": e.entry_date.isoformat(),
            "category": e.category,
            "description": e.description,
            "notes": e.notes,
            "receipt_ref": e.receipt_ref,
            "is_reimbursable": e.is_reimbursable,
            "created_by_user_id": e.created_by_user_id,
            "reviewed_by_user_id": e.reviewed_by_user_id,
            "reviewed_at": e.reviewed_at.isoformat() if e.reviewed_at else None,
            "review_notes": e.review_notes,
        }
        for e in entries
    ]


def wipe_band_ledger_entries(db: Session, band_id: str) -> None:
    db.query(LedgerEntry).filter(LedgerEntry.band_id == band_id).delete(
        synchronize_session=False
    )


def import_band_ledger_entries(
    db: Session,
    band: Band,
    raw_entries: list[Any],
    mode: str,
    event_id_map: dict[str, str],
    valid_band_event_ids: set[str],
    band_member_user_ids: set[str],
) -> int:
    existing = db.query(LedgerEntry).filter(LedgerEntry.band_id == band.id).all()
    by_id = {e.id: e for e in existing}
    by_key = {
        (e.entry_date, e.entry_type, e.amount_cents, e.description.strip().lower(), e.member_user_id): e
        for e in existing
    }

    allocated_ids: set[str] = set()
    imported_count = 0

    for item in raw_entries:
        if not isinstance(item, dict):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Each ledger entry must be an object.",
            )

        raw_type = item.get("entry_type")
        if raw_type not in VALID_ENTRY_TYPES:
            continue

        raw_amount = item.get("amount_cents")
        if not isinstance(raw_amount, int) or isinstance(raw_amount, bool) or raw_amount <= 0:
            continue

        description = _clean_str(item.get("description"), 255)
        if not description:
            continue

        entry_date = _parse_iso_date(item.get("entry_date"), "ledger_entries.entry_date")
        raw_status = item.get("status")
        entry_status = raw_status if raw_status in VALID_STATUSES else "approved"
        category = _clean_str(item.get("category"), 64) or "General"
        notes = _clean_str(item.get("notes"), 2000)
        receipt_ref = _clean_str(item.get("receipt_ref"), 255)
        review_notes = _clean_str(item.get("review_notes"), 255)
        reviewed_at = _parse_optional_utc_datetime(item.get("reviewed_at"))

        # Resolve optional linked Event within this band
        resolved_event_id: str | None = None
        raw_ev_id = _clean_str(item.get("event_id"), 36)
        if raw_ev_id:
            mapped_ev = event_id_map.get(raw_ev_id, raw_ev_id)
            if mapped_ev in valid_band_event_ids:
                resolved_event_id = mapped_ev

        # Resolve optional member user ID; preserve snapshot even if user isn't in this instance
        raw_member_uid = _clean_str(item.get("member_user_id"), 36)
        resolved_member_uid: str | None = (
            raw_member_uid if raw_member_uid and raw_member_uid in band_member_user_ids else None
        )
        member_snapshot = _clean_str(item.get("member_name_snapshot"), 120)
        if resolved_member_uid and not member_snapshot:
            u = db.get(User, resolved_member_uid)
            if u:
                member_snapshot = u.display_name

        raw_created_by = _clean_str(item.get("created_by_user_id"), 36)
        created_by_uid = raw_created_by if raw_created_by in band_member_user_ids else None
        raw_reviewed_by = _clean_str(item.get("reviewed_by_user_id"), 36)
        reviewed_by_uid = raw_reviewed_by if raw_reviewed_by in band_member_user_ids else None

        if raw_type in {"income", "band_expense", "reimbursement"}:
            is_reimbursable = False
        else:
            is_reimbursable = bool(item.get("is_reimbursable", True))

        incoming_id = _clean_str(item.get("id"), 36)
        dedupe_key = (entry_date, raw_type, raw_amount, description.lower(), resolved_member_uid)

        entry = by_id.get(incoming_id) if incoming_id else None
        if not entry and mode == "merge":
            entry = by_key.get(dedupe_key)

        if entry:
            entry.event_id = resolved_event_id
            entry.member_user_id = resolved_member_uid
            entry.member_name_snapshot = member_snapshot
            entry.entry_type = raw_type
            entry.status = entry_status
            entry.amount_cents = raw_amount
            entry.entry_date = entry_date
            entry.category = category
            entry.description = description
            entry.notes = notes
            entry.receipt_ref = receipt_ref
            entry.is_reimbursable = is_reimbursable
            entry.created_by_user_id = created_by_uid
            entry.reviewed_by_user_id = reviewed_by_uid
            entry.reviewed_at = reviewed_at
            entry.review_notes = review_notes
        else:
            entry = LedgerEntry(
                id=_allocate_ledger_id(incoming_id, db, allocated_ids),
                band_id=band.id,
                event_id=resolved_event_id,
                member_user_id=resolved_member_uid,
                member_name_snapshot=member_snapshot,
                entry_type=raw_type,
                status=entry_status,
                amount_cents=raw_amount,
                entry_date=entry_date,
                category=category,
                description=description,
                notes=notes,
                receipt_ref=receipt_ref,
                is_reimbursable=is_reimbursable,
                created_by_user_id=created_by_uid,
                reviewed_by_user_id=reviewed_by_uid,
                reviewed_at=reviewed_at,
                review_notes=review_notes,
            )
            db.add(entry)
            db.flush()
            by_id[entry.id] = entry

        by_key[dedupe_key] = entry
        imported_count += 1

    return imported_count
