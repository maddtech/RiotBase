import uuid
from datetime import date
from typing import Any
from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models import Band, User, Venue
from app.modules.rolodex.models import RolodexContact, RolodexOutreach
from app.modules.rolodex.schemas import (
    VALID_CONTACT_METHODS,
    VALID_CONTACT_TYPES,
    VALID_OUTREACH_STATUSES,
)


def _clean_str(value: Any, max_len: int | None = None) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    return text[:max_len] if max_len else text


def _parse_optional_iso_date(value: Any, field_name: str) -> date | None:
    if value is None:
        return None
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        return date.fromisoformat(value.strip()[:10])
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid ISO date format for {field_name}: {value}",
        )


def _allocate_id(model_cls: Any, incoming_id: Any, db: Session, allocated: set[str]) -> str:
    candidate = _clean_str(incoming_id, 36)
    if candidate and candidate not in allocated and db.get(model_cls, candidate) is None:
        allocated.add(candidate)
        return candidate
    generated = str(uuid.uuid4())
    allocated.add(generated)
    return generated


def export_band_rolodex_contacts(db: Session, band_id: str) -> list[dict[str, Any]]:
    contacts = (
        db.query(RolodexContact)
        .filter(RolodexContact.band_id == band_id)
        .order_by(RolodexContact.name.asc(), RolodexContact.created_at.asc())
        .all()
    )
    return [
        {
            "id": c.id,
            "venue_id": c.venue_id,
            "name": c.name,
            "contact_type": c.contact_type,
            "organization": c.organization,
            "city": c.city,
            "state": c.state,
            "genre": c.genre,
            "email": c.email,
            "phone": c.phone,
            "website": c.website,
            "social_handle": c.social_handle,
            "preferred_contact_method": c.preferred_contact_method,
            "draw_estimate": c.draw_estimate,
            "notes": c.notes,
            "is_favorite": c.is_favorite,
            "created_by_user_id": c.created_by_user_id,
        }
        for c in contacts
    ]


def export_band_rolodex_outreach(db: Session, band_id: str) -> list[dict[str, Any]]:
    rows = (
        db.query(RolodexOutreach)
        .options(
            joinedload(RolodexOutreach.contact),
            joinedload(RolodexOutreach.owner_user),
        )
        .filter(RolodexOutreach.band_id == band_id)
        .order_by(RolodexOutreach.created_at.asc())
        .all()
    )
    return [
        {
            "id": o.id,
            "contact_id": o.contact_id,
            "contact_name_snapshot": (
                o.contact.name if o.contact else o.contact_name_snapshot
            ),
            "venue_id": o.venue_id,
            "event_id": o.event_id,
            "title": o.title,
            "target_city": o.target_city,
            "target_state": o.target_state,
            "target_date": o.target_date.isoformat() if o.target_date else None,
            "status": o.status,
            "channel": o.channel,
            "last_contacted_at": (
                o.last_contacted_at.isoformat() if o.last_contacted_at else None
            ),
            "follow_up_date": (
                o.follow_up_date.isoformat() if o.follow_up_date else None
            ),
            "notes": o.notes,
            "owner_user_id": o.owner_user_id,
            "owner_name_snapshot": (
                o.owner_user.display_name if o.owner_user else o.owner_name_snapshot
            ),
            "created_by_user_id": o.created_by_user_id,
        }
        for o in rows
    ]


def wipe_band_rolodex(db: Session, band_id: str) -> None:
    # Delete outreach first (references contacts), then contacts
    db.query(RolodexOutreach).filter(RolodexOutreach.band_id == band_id).delete(
        synchronize_session=False
    )
    db.query(RolodexContact).filter(RolodexContact.band_id == band_id).delete(
        synchronize_session=False
    )


def import_band_rolodex(
    db: Session,
    band: Band,
    raw_contacts: list[Any],
    raw_outreach: list[Any],
    mode: str,
    venue_id_map: dict[str, str],
    event_id_map: dict[str, str],
    valid_band_event_ids: set[str],
    band_member_user_ids: set[str],
) -> tuple[int, int]:
    # 1. Contacts
    existing_contacts = (
        db.query(RolodexContact).filter(RolodexContact.band_id == band.id).all()
    )
    contacts_by_id = {c.id: c for c in existing_contacts}
    contacts_by_key = {
        (
            c.name.strip().lower(),
            c.contact_type,
            (c.city or "").strip().lower(),
            (c.state or "").strip().lower(),
        ): c
        for c in existing_contacts
    }

    contact_id_map: dict[str, str] = {}
    allocated_contact_ids: set[str] = set()
    contacts_count = 0

    for item in raw_contacts:
        if not isinstance(item, dict):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Each rolodex contact must be an object.",
            )

        name = _clean_str(item.get("name"), 160)
        if not name:
            continue

        raw_type = item.get("contact_type")
        contact_type = raw_type if raw_type in VALID_CONTACT_TYPES else "other"

        city = _clean_str(item.get("city"), 100)
        state = _clean_str(item.get("state"), 100)

        resolved_venue_id: str | None = None
        raw_vid = _clean_str(item.get("venue_id"), 36)
        if raw_vid:
            mapped_vid = venue_id_map.get(raw_vid, raw_vid)
            if db.get(Venue, mapped_vid) is not None:
                resolved_venue_id = mapped_vid

        raw_method = item.get("preferred_contact_method")
        pref_method = raw_method if raw_method in VALID_CONTACT_METHODS else None

        raw_created_by = _clean_str(item.get("created_by_user_id"), 36)
        created_by_uid = (
            raw_created_by if raw_created_by in band_member_user_ids else None
        )

        incoming_id = _clean_str(item.get("id"), 36)
        dedupe_key = (
            name.lower(),
            contact_type,
            (city or "").lower(),
            (state or "").lower(),
        )

        contact = contacts_by_id.get(incoming_id) if incoming_id else None
        if not contact and mode == "merge":
            contact = contacts_by_key.get(dedupe_key)

        if contact:
            contact.venue_id = resolved_venue_id
            contact.name = name
            contact.contact_type = contact_type
            contact.organization = _clean_str(item.get("organization"), 160)
            contact.city = city
            contact.state = state
            contact.genre = _clean_str(item.get("genre"), 160)
            contact.email = _clean_str(item.get("email"), 255)
            contact.phone = _clean_str(item.get("phone"), 64)
            contact.website = _clean_str(item.get("website"), 255)
            contact.social_handle = _clean_str(item.get("social_handle"), 255)
            contact.preferred_contact_method = pref_method
            contact.draw_estimate = _clean_str(item.get("draw_estimate"), 80)
            contact.notes = _clean_str(item.get("notes"), 4000)
            contact.is_favorite = bool(item.get("is_favorite", False))
            contact.created_by_user_id = created_by_uid
        else:
            contact = RolodexContact(
                id=_allocate_id(RolodexContact, incoming_id, db, allocated_contact_ids),
                band_id=band.id,
                venue_id=resolved_venue_id,
                name=name,
                contact_type=contact_type,
                organization=_clean_str(item.get("organization"), 160),
                city=city,
                state=state,
                genre=_clean_str(item.get("genre"), 160),
                email=_clean_str(item.get("email"), 255),
                phone=_clean_str(item.get("phone"), 64),
                website=_clean_str(item.get("website"), 255),
                social_handle=_clean_str(item.get("social_handle"), 255),
                preferred_contact_method=pref_method,
                draw_estimate=_clean_str(item.get("draw_estimate"), 80),
                notes=_clean_str(item.get("notes"), 4000),
                is_favorite=bool(item.get("is_favorite", False)),
                created_by_user_id=created_by_uid,
            )
            db.add(contact)
            db.flush()
            contacts_by_id[contact.id] = contact

        contacts_by_key[dedupe_key] = contact
        if incoming_id:
            contact_id_map[incoming_id] = contact.id
        contacts_count += 1

    valid_contact_ids = set(contacts_by_id.keys())

    # 2. Outreach
    existing_outreach = (
        db.query(RolodexOutreach).filter(RolodexOutreach.band_id == band.id).all()
    )
    outreach_by_id = {o.id: o for o in existing_outreach}
    outreach_by_key = {
        (
            o.title.strip().lower(),
            (o.target_city or "").strip().lower(),
            o.target_date,
            o.contact_id,
        ): o
        for o in existing_outreach
    }

    allocated_outreach_ids: set[str] = set()
    outreach_count = 0

    for item in raw_outreach:
        if not isinstance(item, dict):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Each rolodex outreach entry must be an object.",
            )

        title = _clean_str(item.get("title"), 200)
        if not title:
            continue

        resolved_contact_id: str | None = None
        raw_cid = _clean_str(item.get("contact_id"), 36)
        if raw_cid:
            mapped_cid = contact_id_map.get(raw_cid, raw_cid)
            if mapped_cid in valid_contact_ids:
                resolved_contact_id = mapped_cid

        contact_snapshot = _clean_str(item.get("contact_name_snapshot"), 160)
        if resolved_contact_id and not contact_snapshot:
            c_obj = contacts_by_id.get(resolved_contact_id)
            if c_obj:
                contact_snapshot = c_obj.name

        resolved_venue_id: str | None = None
        raw_vid = _clean_str(item.get("venue_id"), 36)
        if raw_vid:
            mapped_vid = venue_id_map.get(raw_vid, raw_vid)
            if db.get(Venue, mapped_vid) is not None:
                resolved_venue_id = mapped_vid

        resolved_event_id: str | None = None
        raw_eid = _clean_str(item.get("event_id"), 36)
        if raw_eid:
            mapped_eid = event_id_map.get(raw_eid, raw_eid)
            if mapped_eid in valid_band_event_ids:
                resolved_event_id = mapped_eid

        raw_status = item.get("status")
        outreach_status = (
            raw_status if raw_status in VALID_OUTREACH_STATUSES else "not_contacted"
        )
        raw_channel = item.get("channel")
        channel = raw_channel if raw_channel in VALID_CONTACT_METHODS else None

        target_city = _clean_str(item.get("target_city"), 100)
        target_state = _clean_str(item.get("target_state"), 100)
        target_date = _parse_optional_iso_date(
            item.get("target_date"), "rolodex_outreach.target_date"
        )
        last_contacted_at = _parse_optional_iso_date(
            item.get("last_contacted_at"), "rolodex_outreach.last_contacted_at"
        )
        follow_up_date = _parse_optional_iso_date(
            item.get("follow_up_date"), "rolodex_outreach.follow_up_date"
        )

        raw_owner_uid = _clean_str(item.get("owner_user_id"), 36)
        resolved_owner_uid = (
            raw_owner_uid if raw_owner_uid in band_member_user_ids else None
        )
        owner_snapshot = _clean_str(item.get("owner_name_snapshot"), 120)
        if resolved_owner_uid and not owner_snapshot:
            u = db.get(User, resolved_owner_uid)
            if u:
                owner_snapshot = u.display_name

        raw_created_by = _clean_str(item.get("created_by_user_id"), 36)
        created_by_uid = (
            raw_created_by if raw_created_by in band_member_user_ids else None
        )

        incoming_id = _clean_str(item.get("id"), 36)
        dedupe_key = (
            title.lower(),
            (target_city or "").lower(),
            target_date,
            resolved_contact_id,
        )

        entry = outreach_by_id.get(incoming_id) if incoming_id else None
        if not entry and mode == "merge":
            entry = outreach_by_key.get(dedupe_key)

        if entry:
            entry.contact_id = resolved_contact_id
            entry.contact_name_snapshot = contact_snapshot
            entry.venue_id = resolved_venue_id
            entry.event_id = resolved_event_id
            entry.title = title
            entry.target_city = target_city
            entry.target_state = target_state
            entry.target_date = target_date
            entry.status = outreach_status
            entry.channel = channel
            entry.last_contacted_at = last_contacted_at
            entry.follow_up_date = follow_up_date
            entry.notes = _clean_str(item.get("notes"), 4000)
            entry.owner_user_id = resolved_owner_uid
            entry.owner_name_snapshot = owner_snapshot
            entry.created_by_user_id = created_by_uid
        else:
            entry = RolodexOutreach(
                id=_allocate_id(
                    RolodexOutreach, incoming_id, db, allocated_outreach_ids
                ),
                band_id=band.id,
                contact_id=resolved_contact_id,
                contact_name_snapshot=contact_snapshot,
                venue_id=resolved_venue_id,
                event_id=resolved_event_id,
                title=title,
                target_city=target_city,
                target_state=target_state,
                target_date=target_date,
                status=outreach_status,
                channel=channel,
                last_contacted_at=last_contacted_at,
                follow_up_date=follow_up_date,
                notes=_clean_str(item.get("notes"), 4000),
                owner_user_id=resolved_owner_uid,
                owner_name_snapshot=owner_snapshot,
                created_by_user_id=created_by_uid,
            )
            db.add(entry)
            db.flush()
            outreach_by_id[entry.id] = entry

        outreach_by_key[dedupe_key] = entry
        outreach_count += 1

    return contacts_count, outreach_count
