from datetime import date, datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.deps import require_band_member, require_module
from app.models import Band, BandMember, BandVenueNote, Event, User, Venue
from app.modules.rolodex.models import RolodexContact, RolodexOutreach
from app.modules.rolodex.schemas import (
    OutreachStatus,
    RolodexContactCreate,
    RolodexContactOut,
    RolodexContactType,
    RolodexContactUpdate,
    RolodexOutreachCreate,
    RolodexOutreachOut,
    RolodexOutreachUpdate,
    RolodexSummaryOut,
    SceneFinderOut,
    SceneMarketSummary,
    SceneVenueOut,
)

router = APIRouter(prefix="/api/v1/bands/{band_id}/rolodex", tags=["module-rolodex"])

PROMOTER_TYPES = {"promoter", "talent_buyer"}
CREW_PRESS_TYPES = {"sound_engineer", "photographer", "press"}
ACTIVE_OUTREACH_STATUSES = {"not_contacted", "reached_out", "follow_up"}


def _clean_text(value: str | None, max_len: int | None = None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    if not stripped:
        return None
    return stripped[:max_len] if max_len else stripped


def _split_genres(raw: str | None) -> list[str]:
    if not raw:
        return []
    seen: set[str] = set()
    tags: list[str] = []
    for part in raw.replace("/", ",").replace(";", ",").split(","):
        cleaned = part.strip()
        if cleaned and cleaned.lower() not in seen:
            seen.add(cleaned.lower())
            tags.append(cleaned)
    return tags


def _market_key(city: str | None, state: str | None) -> tuple[str, str] | None:
    c = _clean_text(city, 100)
    if not c:
        return None
    s = _clean_text(state, 100) or ""
    return (c.lower(), s.lower())


def _market_label(city: str, state: str | None) -> str:
    return f"{city}, {state}" if state else city


def _get_band_venues(db: Session, band_id: str) -> list[SceneVenueOut]:
    """Read-only lookup of venues the band has saved notes for or played events at."""
    note_rows = (
        db.query(Venue, BandVenueNote)
        .join(BandVenueNote, BandVenueNote.venue_id == Venue.id)
        .filter(BandVenueNote.band_id == band_id)
        .all()
    )
    by_id: dict[str, SceneVenueOut] = {}
    for v, note in note_rows:
        by_id[v.id] = SceneVenueOut(
            id=v.id,
            name=v.name,
            city=v.city,
            state=v.state,
            website=v.website,
            booking_contact=note.booking_contact,
            payout_notes=note.payout_notes,
        )

    event_venues = (
        db.query(Venue)
        .join(Event, Event.venue_id == Venue.id)
        .filter(Event.band_id == band_id)
        .all()
    )
    for v in event_venues:
        if v.id not in by_id:
            by_id[v.id] = SceneVenueOut(
                id=v.id,
                name=v.name,
                city=v.city,
                state=v.state,
                website=v.website,
            )

    return sorted(by_id.values(), key=lambda x: x.name.lower())


def _serialize_contact(
    contact: RolodexContact, outreach_count: int = 0
) -> RolodexContactOut:
    return RolodexContactOut(
        id=contact.id,
        band_id=contact.band_id,
        venue_id=contact.venue_id,
        venue_name=contact.venue.name if contact.venue else None,
        name=contact.name,
        contact_type=contact.contact_type,  # type: ignore[arg-type]
        organization=contact.organization,
        city=contact.city,
        state=contact.state,
        genre=contact.genre,
        email=contact.email,
        phone=contact.phone,
        website=contact.website,
        social_handle=contact.social_handle,
        preferred_contact_method=contact.preferred_contact_method,  # type: ignore[arg-type]
        draw_estimate=contact.draw_estimate,
        notes=contact.notes,
        is_favorite=contact.is_favorite,
        created_by_user_id=contact.created_by_user_id,
        created_by_name=(
            contact.created_by_user.display_name if contact.created_by_user else None
        ),
        outreach_count=outreach_count,
        created_at=contact.created_at,
        updated_at=contact.updated_at,
    )


def _serialize_outreach(item: RolodexOutreach) -> RolodexOutreachOut:
    contact_name = (
        item.contact.name if item.contact else item.contact_name_snapshot
    )
    owner_name = (
        item.owner_user.display_name if item.owner_user else item.owner_name_snapshot
    )
    return RolodexOutreachOut(
        id=item.id,
        band_id=item.band_id,
        contact_id=item.contact_id,
        contact_name=contact_name,
        contact_type=(
            item.contact.contact_type if item.contact else None  # type: ignore[arg-type]
        ),
        contact_email=item.contact.email if item.contact else None,
        venue_id=item.venue_id,
        venue_name=item.venue.name if item.venue else None,
        event_id=item.event_id,
        event_title=item.event.title if item.event else None,
        title=item.title,
        target_city=item.target_city,
        target_state=item.target_state,
        target_date=item.target_date,
        status=item.status,  # type: ignore[arg-type]
        channel=item.channel,  # type: ignore[arg-type]
        last_contacted_at=item.last_contacted_at,
        follow_up_date=item.follow_up_date,
        notes=item.notes,
        owner_user_id=item.owner_user_id,
        owner_display_name=owner_name,
        created_by_user_id=item.created_by_user_id,
        created_by_name=(
            item.created_by_user.display_name if item.created_by_user else None
        ),
        created_at=item.created_at,
        updated_at=item.updated_at,
    )


def _load_contact(db: Session, band_id: str, contact_id: str) -> RolodexContact:
    contact = (
        db.query(RolodexContact)
        .options(
            joinedload(RolodexContact.venue),
            joinedload(RolodexContact.created_by_user),
        )
        .filter(RolodexContact.id == contact_id, RolodexContact.band_id == band_id)
        .first()
    )
    if not contact:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Rolodex contact not found"
        )
    return contact


def _load_outreach(db: Session, band_id: str, outreach_id: str) -> RolodexOutreach:
    item = (
        db.query(RolodexOutreach)
        .options(
            joinedload(RolodexOutreach.contact),
            joinedload(RolodexOutreach.venue),
            joinedload(RolodexOutreach.event),
            joinedload(RolodexOutreach.owner_user),
            joinedload(RolodexOutreach.created_by_user),
        )
        .filter(RolodexOutreach.id == outreach_id, RolodexOutreach.band_id == band_id)
        .first()
    )
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Outreach entry not found"
        )
    return item


def _validate_venue_id(db: Session, venue_id: str | None) -> Venue | None:
    if not venue_id:
        return None
    venue = db.get(Venue, venue_id)
    if not venue:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Linked venue not found",
        )
    return venue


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


def _validate_band_contact(
    db: Session, band_id: str, contact_id: str | None
) -> RolodexContact | None:
    if not contact_id:
        return None
    contact = (
        db.query(RolodexContact)
        .filter(RolodexContact.id == contact_id, RolodexContact.band_id == band_id)
        .first()
    )
    if not contact:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Linked contact not found in this band's rolodex",
        )
    return contact


def _resolve_owner_member(
    db: Session, band_id: str, user_id: str | None
) -> tuple[str | None, str | None]:
    if not user_id:
        return None, None
    row = (
        db.query(BandMember, User)
        .join(User, User.id == BandMember.user_id)
        .filter(BandMember.band_id == band_id, BandMember.user_id == user_id)
        .first()
    )
    if not row:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selected owner does not belong to this band",
        )
    _, user = row
    return user.id, user.display_name


def _get_outreach_counts_by_contact(db: Session, band_id: str) -> dict[str, int]:
    rows = (
        db.query(RolodexOutreach.contact_id, func.count(RolodexOutreach.id))
        .filter(
            RolodexOutreach.band_id == band_id,
            RolodexOutreach.contact_id.isnot(None),
        )
        .group_by(RolodexOutreach.contact_id)
        .all()
    )
    return {cid: count for cid, count in rows if cid}


# --- SUMMARY & REGIONAL SCENE FINDER ---


@router.get("/summary", response_model=RolodexSummaryOut)
def get_rolodex_summary(
    band: Band = Depends(require_module("rolodex")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    contacts = (
        db.query(RolodexContact)
        .filter(RolodexContact.band_id == band.id)
        .all()
    )
    outreach_rows = (
        db.query(RolodexOutreach)
        .filter(RolodexOutreach.band_id == band.id)
        .all()
    )
    band_venues = _get_band_venues(db, band.id)

    today = datetime.now(timezone.utc).date()

    favorite_contacts = 0
    sister_bands_count = 0
    promoters_and_buyers_count = 0
    crew_and_press_count = 0

    all_genres_map: dict[str, str] = {}
    market_buckets: dict[tuple[str, str], dict] = {}

    def _ensure_market(city: str | None, state: str | None) -> dict | None:
        key = _market_key(city, state)
        if not key:
            return None
        clean_city = _clean_text(city, 100) or ""
        clean_state = _clean_text(state, 100)
        if key not in market_buckets:
            market_buckets[key] = {
                "city": clean_city,
                "state": clean_state,
                "contact_count": 0,
                "sister_band_count": 0,
                "promoter_count": 0,
                "crew_press_count": 0,
                "venue_count": 0,
                "active_outreach_count": 0,
                "genres": {},
            }
        return market_buckets[key]

    for c in contacts:
        if c.is_favorite:
            favorite_contacts += 1
        if c.contact_type == "sister_band":
            sister_bands_count += 1
        elif c.contact_type in PROMOTER_TYPES:
            promoters_and_buyers_count += 1
        elif c.contact_type in CREW_PRESS_TYPES:
            crew_and_press_count += 1

        tags = _split_genres(c.genre)
        for t in tags:
            all_genres_map.setdefault(t.lower(), t)

        bucket = _ensure_market(c.city, c.state)
        if bucket is not None:
            bucket["contact_count"] += 1
            if c.contact_type == "sister_band":
                bucket["sister_band_count"] += 1
            elif c.contact_type in PROMOTER_TYPES:
                bucket["promoter_count"] += 1
            elif c.contact_type in CREW_PRESS_TYPES:
                bucket["crew_press_count"] += 1
            for t in tags:
                bucket["genres"].setdefault(t.lower(), t)

    for v in band_venues:
        bucket = _ensure_market(v.city, v.state)
        if bucket is not None:
            bucket["venue_count"] += 1

    outreach_by_status: dict[str, int] = {
        "not_contacted": 0,
        "reached_out": 0,
        "follow_up": 0,
        "confirmed": 0,
        "declined": 0,
    }
    overdue_follow_ups = 0

    for o in outreach_rows:
        outreach_by_status[o.status] = outreach_by_status.get(o.status, 0) + 1
        if (
            o.status in {"reached_out", "follow_up"}
            and o.follow_up_date is not None
            and o.follow_up_date <= today
        ):
            overdue_follow_ups += 1

        if o.status in ACTIVE_OUTREACH_STATUSES:
            bucket = _ensure_market(o.target_city, o.target_state)
            if bucket is not None:
                bucket["active_outreach_count"] += 1

    markets = [
        SceneMarketSummary(
            city=b["city"],
            state=b["state"],
            label=_market_label(b["city"], b["state"]),
            contact_count=b["contact_count"],
            sister_band_count=b["sister_band_count"],
            promoter_count=b["promoter_count"],
            crew_press_count=b["crew_press_count"],
            venue_count=b["venue_count"],
            active_outreach_count=b["active_outreach_count"],
            genres=sorted(b["genres"].values(), key=str.lower),
        )
        for b in market_buckets.values()
    ]
    markets.sort(
        key=lambda m: (
            -(m.contact_count + m.venue_count),
            -m.sister_band_count,
            m.city.lower(),
        )
    )

    return RolodexSummaryOut(
        total_contacts=len(contacts),
        favorite_contacts=favorite_contacts,
        sister_bands_count=sister_bands_count,
        promoters_and_buyers_count=promoters_and_buyers_count,
        crew_and_press_count=crew_and_press_count,
        markets_count=len(markets),
        outreach_total=len(outreach_rows),
        outreach_by_status=outreach_by_status,
        overdue_follow_ups=overdue_follow_ups,
        markets=markets,
        genres=sorted(all_genres_map.values(), key=str.lower),
    )


@router.get("/scene", response_model=SceneFinderOut)
def find_regional_scene(
    city: str | None = Query(default=None),
    state: str | None = Query(default=None),
    genre: str | None = Query(default=None),
    q: str | None = Query(default=None),
    band: Band = Depends(require_module("rolodex")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    clean_city = _clean_text(city, 100)
    clean_state = _clean_text(state, 100)
    clean_genre = _clean_text(genre, 100)
    clean_q = _clean_text(q, 120)

    contact_query = (
        db.query(RolodexContact)
        .options(
            joinedload(RolodexContact.venue),
            joinedload(RolodexContact.created_by_user),
        )
        .filter(RolodexContact.band_id == band.id)
    )
    if clean_city:
        contact_query = contact_query.filter(
            func.lower(RolodexContact.city) == clean_city.lower()
        )
    if clean_state:
        contact_query = contact_query.filter(
            func.lower(RolodexContact.state) == clean_state.lower()
        )
    if clean_genre:
        contact_query = contact_query.filter(
            RolodexContact.genre.ilike(f"%{clean_genre}%")
        )
    if clean_q:
        like = f"%{clean_q}%"
        contact_query = contact_query.filter(
            or_(
                RolodexContact.name.ilike(like),
                RolodexContact.organization.ilike(like),
                RolodexContact.genre.ilike(like),
                RolodexContact.city.ilike(like),
                RolodexContact.state.ilike(like),
                RolodexContact.notes.ilike(like),
            )
        )

    contacts = (
        contact_query.order_by(
            RolodexContact.is_favorite.desc(), RolodexContact.name.asc()
        ).all()
    )
    outreach_counts = _get_outreach_counts_by_contact(db, band.id)

    sister_bands: list[RolodexContactOut] = []
    promoters_and_buyers: list[RolodexContactOut] = []
    crew_and_press: list[RolodexContactOut] = []
    other_contacts: list[RolodexContactOut] = []

    for c in contacts:
        serialized = _serialize_contact(c, outreach_counts.get(c.id, 0))
        if c.contact_type == "sister_band":
            sister_bands.append(serialized)
        elif c.contact_type in PROMOTER_TYPES:
            promoters_and_buyers.append(serialized)
        elif c.contact_type in CREW_PRESS_TYPES:
            crew_and_press.append(serialized)
        else:
            other_contacts.append(serialized)

    # Filter saved band venues for the selected market
    band_venues = _get_band_venues(db, band.id)
    matched_venues = [
        v
        for v in band_venues
        if (not clean_city or (v.city and v.city.lower() == clean_city.lower()))
        and (not clean_state or (v.state and v.state.lower() == clean_state.lower()))
        and (
            not clean_q
            or clean_q.lower()
            in " ".join(
                filter(None, [v.name, v.city, v.state, v.booking_contact, v.payout_notes])
            ).lower()
        )
    ]

    # Filter outreach records for the selected market
    outreach_query = (
        db.query(RolodexOutreach)
        .options(
            joinedload(RolodexOutreach.contact),
            joinedload(RolodexOutreach.venue),
            joinedload(RolodexOutreach.event),
            joinedload(RolodexOutreach.owner_user),
            joinedload(RolodexOutreach.created_by_user),
        )
        .filter(RolodexOutreach.band_id == band.id)
    )
    if clean_city:
        outreach_query = outreach_query.filter(
            func.lower(RolodexOutreach.target_city) == clean_city.lower()
        )
    if clean_state:
        outreach_query = outreach_query.filter(
            func.lower(RolodexOutreach.target_state) == clean_state.lower()
        )
    outreach_rows = outreach_query.order_by(
        RolodexOutreach.target_date.asc().nullslast(),
        RolodexOutreach.updated_at.desc(),
    ).all()

    return SceneFinderOut(
        city=clean_city,
        state=clean_state,
        genre=clean_genre,
        sister_bands=sister_bands,
        promoters_and_buyers=promoters_and_buyers,
        crew_and_press=crew_and_press,
        other_contacts=other_contacts,
        venues=matched_venues,
        outreach=[_serialize_outreach(o) for o in outreach_rows],
    )


# --- CONTACTS CRUD ---


@router.get("/contacts", response_model=list[RolodexContactOut])
def list_rolodex_contacts(
    contact_type: RolodexContactType | None = Query(default=None),
    city: str | None = Query(default=None),
    state: str | None = Query(default=None),
    genre: str | None = Query(default=None),
    venue_id: str | None = Query(default=None),
    favorites_only: bool = Query(default=False),
    q: str | None = Query(default=None),
    band: Band = Depends(require_module("rolodex")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    query = (
        db.query(RolodexContact)
        .options(
            joinedload(RolodexContact.venue),
            joinedload(RolodexContact.created_by_user),
        )
        .filter(RolodexContact.band_id == band.id)
    )

    if contact_type:
        query = query.filter(RolodexContact.contact_type == contact_type)
    if city and city.strip():
        query = query.filter(func.lower(RolodexContact.city) == city.strip().lower())
    if state and state.strip():
        query = query.filter(func.lower(RolodexContact.state) == state.strip().lower())
    if genre and genre.strip():
        query = query.filter(RolodexContact.genre.ilike(f"%{genre.strip()}%"))
    if venue_id:
        query = query.filter(RolodexContact.venue_id == venue_id)
    if favorites_only:
        query = query.filter(RolodexContact.is_favorite.is_(True))
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            or_(
                RolodexContact.name.ilike(like),
                RolodexContact.organization.ilike(like),
                RolodexContact.city.ilike(like),
                RolodexContact.state.ilike(like),
                RolodexContact.genre.ilike(like),
                RolodexContact.email.ilike(like),
                RolodexContact.social_handle.ilike(like),
                RolodexContact.notes.ilike(like),
            )
        )

    rows = query.order_by(
        RolodexContact.is_favorite.desc(), RolodexContact.name.asc()
    ).all()
    counts = _get_outreach_counts_by_contact(db, band.id)
    return [_serialize_contact(row, counts.get(row.id, 0)) for row in rows]


@router.post(
    "/contacts",
    response_model=RolodexContactOut,
    status_code=status.HTTP_201_CREATED,
)
def create_rolodex_contact(
    payload: RolodexContactCreate,
    band: Band = Depends(require_module("rolodex")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    name = _clean_text(payload.name, 160)
    if not name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Contact name is required"
        )

    linked_venue = _validate_venue_id(db, payload.venue_id)
    city = _clean_text(payload.city, 100) or (linked_venue.city if linked_venue else None)
    state = _clean_text(payload.state, 100) or (linked_venue.state if linked_venue else None)

    contact = RolodexContact(
        band_id=band.id,
        venue_id=linked_venue.id if linked_venue else None,
        name=name,
        contact_type=payload.contact_type,
        organization=_clean_text(payload.organization, 160),
        city=city,
        state=state,
        genre=_clean_text(payload.genre, 160),
        email=_clean_text(payload.email, 255),
        phone=_clean_text(payload.phone, 64),
        website=_clean_text(payload.website, 255),
        social_handle=_clean_text(payload.social_handle, 255),
        preferred_contact_method=payload.preferred_contact_method,
        draw_estimate=_clean_text(payload.draw_estimate, 80),
        notes=_clean_text(payload.notes, 4000),
        is_favorite=bool(payload.is_favorite),
        created_by_user_id=membership.user_id,
    )
    db.add(contact)
    db.commit()
    return _serialize_contact(_load_contact(db, band.id, contact.id), 0)


@router.patch("/contacts/{contact_id}", response_model=RolodexContactOut)
def update_rolodex_contact(
    contact_id: str,
    payload: RolodexContactUpdate,
    band: Band = Depends(require_module("rolodex")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    contact = _load_contact(db, band.id, contact_id)
    fields = payload.model_fields_set

    if "name" in fields and payload.name is not None:
        cleaned = _clean_text(payload.name, 160)
        if not cleaned:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Contact name cannot be blank",
            )
        contact.name = cleaned
        # Keep snapshot in sync for linked outreach rows
        db.query(RolodexOutreach).filter(
            RolodexOutreach.band_id == band.id,
            RolodexOutreach.contact_id == contact.id,
        ).update(
            {RolodexOutreach.contact_name_snapshot: cleaned},
            synchronize_session=False,
        )

    if "contact_type" in fields and payload.contact_type is not None:
        contact.contact_type = payload.contact_type
    if "organization" in fields:
        contact.organization = _clean_text(payload.organization, 160)
    if "venue_id" in fields:
        linked_venue = _validate_venue_id(db, payload.venue_id)
        contact.venue_id = linked_venue.id if linked_venue else None
    if "city" in fields:
        contact.city = _clean_text(payload.city, 100)
    if "state" in fields:
        contact.state = _clean_text(payload.state, 100)
    if "genre" in fields:
        contact.genre = _clean_text(payload.genre, 160)
    if "email" in fields:
        contact.email = _clean_text(payload.email, 255)
    if "phone" in fields:
        contact.phone = _clean_text(payload.phone, 64)
    if "website" in fields:
        contact.website = _clean_text(payload.website, 255)
    if "social_handle" in fields:
        contact.social_handle = _clean_text(payload.social_handle, 255)
    if "preferred_contact_method" in fields:
        contact.preferred_contact_method = payload.preferred_contact_method
    if "draw_estimate" in fields:
        contact.draw_estimate = _clean_text(payload.draw_estimate, 80)
    if "notes" in fields:
        contact.notes = _clean_text(payload.notes, 4000)
    if "is_favorite" in fields and payload.is_favorite is not None:
        contact.is_favorite = bool(payload.is_favorite)

    db.commit()
    counts = _get_outreach_counts_by_contact(db, band.id)
    return _serialize_contact(
        _load_contact(db, band.id, contact.id), counts.get(contact.id, 0)
    )


@router.delete("/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_rolodex_contact(
    contact_id: str,
    band: Band = Depends(require_module("rolodex")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    contact = _load_contact(db, band.id, contact_id)
    # Preserve contact_name_snapshot on any linked outreach before deleting
    db.query(RolodexOutreach).filter(
        RolodexOutreach.band_id == band.id,
        RolodexOutreach.contact_id == contact.id,
    ).update(
        {
            RolodexOutreach.contact_name_snapshot: contact.name,
            RolodexOutreach.contact_id: None,
        },
        synchronize_session=False,
    )
    db.delete(contact)
    db.commit()
    return None


# --- OUTREACH TRACKER CRUD ---


@router.get("/outreach", response_model=list[RolodexOutreachOut])
def list_rolodex_outreach(
    outreach_status: OutreachStatus | None = Query(default=None, alias="status"),
    city: str | None = Query(default=None),
    state: str | None = Query(default=None),
    contact_id: str | None = Query(default=None),
    venue_id: str | None = Query(default=None),
    owner_user_id: str | None = Query(default=None),
    overdue_only: bool = Query(default=False),
    q: str | None = Query(default=None),
    band: Band = Depends(require_module("rolodex")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    query = (
        db.query(RolodexOutreach)
        .options(
            joinedload(RolodexOutreach.contact),
            joinedload(RolodexOutreach.venue),
            joinedload(RolodexOutreach.event),
            joinedload(RolodexOutreach.owner_user),
            joinedload(RolodexOutreach.created_by_user),
        )
        .filter(RolodexOutreach.band_id == band.id)
    )

    if outreach_status:
        query = query.filter(RolodexOutreach.status == outreach_status)
    if city and city.strip():
        query = query.filter(
            func.lower(RolodexOutreach.target_city) == city.strip().lower()
        )
    if state and state.strip():
        query = query.filter(
            func.lower(RolodexOutreach.target_state) == state.strip().lower()
        )
    if contact_id:
        query = query.filter(RolodexOutreach.contact_id == contact_id)
    if venue_id:
        query = query.filter(RolodexOutreach.venue_id == venue_id)
    if owner_user_id:
        query = query.filter(RolodexOutreach.owner_user_id == owner_user_id)
    if overdue_only:
        today = datetime.now(timezone.utc).date()
        query = query.filter(
            RolodexOutreach.status.in_(["reached_out", "follow_up"]),
            RolodexOutreach.follow_up_date.isnot(None),
            RolodexOutreach.follow_up_date <= today,
        )
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            or_(
                RolodexOutreach.title.ilike(like),
                RolodexOutreach.target_city.ilike(like),
                RolodexOutreach.target_state.ilike(like),
                RolodexOutreach.contact_name_snapshot.ilike(like),
                RolodexOutreach.notes.ilike(like),
            )
        )

    rows = query.order_by(
        RolodexOutreach.follow_up_date.asc().nullslast(),
        RolodexOutreach.target_date.asc().nullslast(),
        RolodexOutreach.updated_at.desc(),
    ).all()
    return [_serialize_outreach(row) for row in rows]


@router.post(
    "/outreach",
    response_model=RolodexOutreachOut,
    status_code=status.HTTP_201_CREATED,
)
def create_rolodex_outreach(
    payload: RolodexOutreachCreate,
    band: Band = Depends(require_module("rolodex")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    title = _clean_text(payload.title, 200)
    if not title:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Outreach title is required"
        )

    contact = _validate_band_contact(db, band.id, payload.contact_id)
    linked_venue = _validate_venue_id(
        db, payload.venue_id or (contact.venue_id if contact else None)
    )
    event_id = _validate_band_event(db, band.id, payload.event_id)

    owner_uid, owner_name = _resolve_owner_member(
        db, band.id, payload.owner_user_id or membership.user_id
    )

    target_city = (
        _clean_text(payload.target_city, 100)
        or (linked_venue.city if linked_venue else None)
        or (contact.city if contact else None)
    )
    target_state = (
        _clean_text(payload.target_state, 100)
        or (linked_venue.state if linked_venue else None)
        or (contact.state if contact else None)
    )

    last_contacted = payload.last_contacted_at
    if last_contacted is None and payload.status in {"reached_out", "follow_up"}:
        last_contacted = datetime.now(timezone.utc).date()

    item = RolodexOutreach(
        band_id=band.id,
        contact_id=contact.id if contact else None,
        contact_name_snapshot=contact.name if contact else None,
        venue_id=linked_venue.id if linked_venue else None,
        event_id=event_id,
        title=title,
        target_city=target_city,
        target_state=target_state,
        target_date=payload.target_date,
        status=payload.status,
        channel=payload.channel or (contact.preferred_contact_method if contact else None),
        last_contacted_at=last_contacted,
        follow_up_date=payload.follow_up_date,
        notes=_clean_text(payload.notes, 4000),
        owner_user_id=owner_uid,
        owner_name_snapshot=owner_name,
        created_by_user_id=membership.user_id,
    )
    db.add(item)
    db.commit()
    return _serialize_outreach(_load_outreach(db, band.id, item.id))


@router.patch("/outreach/{outreach_id}", response_model=RolodexOutreachOut)
def update_rolodex_outreach(
    outreach_id: str,
    payload: RolodexOutreachUpdate,
    band: Band = Depends(require_module("rolodex")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    item = _load_outreach(db, band.id, outreach_id)
    fields = payload.model_fields_set

    if "title" in fields and payload.title is not None:
        cleaned = _clean_text(payload.title, 200)
        if not cleaned:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Outreach title cannot be blank",
            )
        item.title = cleaned

    if "contact_id" in fields:
        contact = _validate_band_contact(db, band.id, payload.contact_id)
        item.contact_id = contact.id if contact else None
        item.contact_name_snapshot = contact.name if contact else None

    if "venue_id" in fields:
        linked_venue = _validate_venue_id(db, payload.venue_id)
        item.venue_id = linked_venue.id if linked_venue else None

    if "event_id" in fields:
        item.event_id = _validate_band_event(db, band.id, payload.event_id)

    if "target_city" in fields:
        item.target_city = _clean_text(payload.target_city, 100)
    if "target_state" in fields:
        item.target_state = _clean_text(payload.target_state, 100)
    if "target_date" in fields:
        item.target_date = payload.target_date

    if "status" in fields and payload.status is not None:
        prev_status = item.status
        item.status = payload.status
        if (
            "last_contacted_at" not in fields
            and prev_status == "not_contacted"
            and payload.status in {"reached_out", "follow_up"}
            and item.last_contacted_at is None
        ):
            item.last_contacted_at = datetime.now(timezone.utc).date()

    if "channel" in fields:
        item.channel = payload.channel
    if "last_contacted_at" in fields:
        item.last_contacted_at = payload.last_contacted_at
    if "follow_up_date" in fields:
        item.follow_up_date = payload.follow_up_date
    if "notes" in fields:
        item.notes = _clean_text(payload.notes, 4000)

    if "owner_user_id" in fields:
        owner_uid, owner_name = _resolve_owner_member(db, band.id, payload.owner_user_id)
        item.owner_user_id = owner_uid
        item.owner_name_snapshot = owner_name

    db.commit()
    return _serialize_outreach(_load_outreach(db, band.id, item.id))


@router.delete("/outreach/{outreach_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_rolodex_outreach(
    outreach_id: str,
    band: Band = Depends(require_module("rolodex")),
    membership: BandMember = Depends(require_band_member),
    db: Session = Depends(get_db),
):
    item = _load_outreach(db, band.id, outreach_id)
    db.delete(item)
    db.commit()
    return None
