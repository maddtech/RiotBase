from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field

RolodexContactType = Literal[
    "promoter",
    "talent_buyer",
    "sound_engineer",
    "photographer",
    "press",
    "sister_band",
    "other",
]

ContactMethod = Literal[
    "email",
    "instagram",
    "phone",
    "text",
    "website",
    "in_person",
]

OutreachStatus = Literal[
    "not_contacted",
    "reached_out",
    "follow_up",
    "confirmed",
    "declined",
]

VALID_CONTACT_TYPES: frozenset[str] = frozenset(
    {
        "promoter",
        "talent_buyer",
        "sound_engineer",
        "photographer",
        "press",
        "sister_band",
        "other",
    }
)

VALID_CONTACT_METHODS: frozenset[str] = frozenset(
    {"email", "instagram", "phone", "text", "website", "in_person"}
)

VALID_OUTREACH_STATUSES: frozenset[str] = frozenset(
    {"not_contacted", "reached_out", "follow_up", "confirmed", "declined"}
)


class RolodexContactCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    contact_type: RolodexContactType
    organization: str | None = Field(default=None, max_length=160)
    venue_id: str | None = None
    city: str | None = Field(default=None, max_length=100)
    state: str | None = Field(default=None, max_length=100)
    genre: str | None = Field(default=None, max_length=160)
    email: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=64)
    website: str | None = Field(default=None, max_length=255)
    social_handle: str | None = Field(default=None, max_length=255)
    preferred_contact_method: ContactMethod | None = None
    draw_estimate: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=4000)
    is_favorite: bool = False


class RolodexContactUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    contact_type: RolodexContactType | None = None
    organization: str | None = Field(default=None, max_length=160)
    venue_id: str | None = None
    city: str | None = Field(default=None, max_length=100)
    state: str | None = Field(default=None, max_length=100)
    genre: str | None = Field(default=None, max_length=160)
    email: str | None = Field(default=None, max_length=255)
    phone: str | None = Field(default=None, max_length=64)
    website: str | None = Field(default=None, max_length=255)
    social_handle: str | None = Field(default=None, max_length=255)
    preferred_contact_method: ContactMethod | None = None
    draw_estimate: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=4000)
    is_favorite: bool | None = None


class RolodexContactOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    band_id: str
    venue_id: str | None
    venue_name: str | None = None
    name: str
    contact_type: RolodexContactType
    organization: str | None
    city: str | None
    state: str | None
    genre: str | None
    email: str | None
    phone: str | None
    website: str | None
    social_handle: str | None
    preferred_contact_method: ContactMethod | None
    draw_estimate: str | None
    notes: str | None
    is_favorite: bool
    created_by_user_id: str | None
    created_by_name: str | None = None
    outreach_count: int = 0
    created_at: datetime
    updated_at: datetime


class RolodexOutreachCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    contact_id: str | None = None
    venue_id: str | None = None
    event_id: str | None = None
    target_city: str | None = Field(default=None, max_length=100)
    target_state: str | None = Field(default=None, max_length=100)
    target_date: date | None = None
    status: OutreachStatus = "not_contacted"
    channel: ContactMethod | None = None
    last_contacted_at: date | None = None
    follow_up_date: date | None = None
    notes: str | None = Field(default=None, max_length=4000)
    owner_user_id: str | None = None


class RolodexOutreachUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    contact_id: str | None = None
    venue_id: str | None = None
    event_id: str | None = None
    target_city: str | None = Field(default=None, max_length=100)
    target_state: str | None = Field(default=None, max_length=100)
    target_date: date | None = None
    status: OutreachStatus | None = None
    channel: ContactMethod | None = None
    last_contacted_at: date | None = None
    follow_up_date: date | None = None
    notes: str | None = Field(default=None, max_length=4000)
    owner_user_id: str | None = None


class RolodexOutreachOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    band_id: str
    contact_id: str | None
    contact_name: str | None = None
    contact_type: RolodexContactType | None = None
    contact_email: str | None = None
    venue_id: str | None
    venue_name: str | None = None
    event_id: str | None
    event_title: str | None = None
    title: str
    target_city: str | None
    target_state: str | None
    target_date: date | None
    status: OutreachStatus
    channel: ContactMethod | None
    last_contacted_at: date | None
    follow_up_date: date | None
    notes: str | None
    owner_user_id: str | None
    owner_display_name: str | None = None
    created_by_user_id: str | None
    created_by_name: str | None = None
    created_at: datetime
    updated_at: datetime


class SceneMarketSummary(BaseModel):
    city: str
    state: str | None
    label: str
    contact_count: int
    sister_band_count: int
    promoter_count: int
    crew_press_count: int
    venue_count: int
    active_outreach_count: int
    genres: list[str]


class SceneVenueOut(BaseModel):
    id: str
    name: str
    city: str | None
    state: str | None
    website: str | None
    booking_contact: str | None = None
    payout_notes: str | None = None


class SceneFinderOut(BaseModel):
    city: str | None
    state: str | None
    genre: str | None
    sister_bands: list[RolodexContactOut]
    promoters_and_buyers: list[RolodexContactOut]
    crew_and_press: list[RolodexContactOut]
    other_contacts: list[RolodexContactOut]
    venues: list[SceneVenueOut]
    outreach: list[RolodexOutreachOut]


class RolodexSummaryOut(BaseModel):
    total_contacts: int
    favorite_contacts: int
    sister_bands_count: int
    promoters_and_buyers_count: int
    crew_and_press_count: int
    markets_count: int
    outreach_total: int
    outreach_by_status: dict[str, int]
    overdue_follow_ups: int
    markets: list[SceneMarketSummary]
    genres: list[str]
