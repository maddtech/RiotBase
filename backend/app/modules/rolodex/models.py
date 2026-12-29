from datetime import date, datetime
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.core import Event, User, Venue, new_uuid, utcnow


class RolodexContact(Base):
    """
    Private band contact entry for the optional `rolodex` module (v1.3.0).

    Follows one-way module dependency guardrails:
    - References core `bands`, `venues`, and `users` tables; core models never reference `rolodex_*`.
    - `venue_id` and `created_by_user_id` use `ondelete="SET NULL"` so deleting a venue or user
      never breaks historical scene contacts.
    """

    __tablename__ = "rolodex_contacts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    band_id: Mapped[str] = mapped_column(
        ForeignKey("bands.id", ondelete="CASCADE"), index=True, nullable=False
    )
    venue_id: Mapped[str | None] = mapped_column(
        ForeignKey("venues.id", ondelete="SET NULL"), index=True, nullable=True
    )

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    # "promoter" | "talent_buyer" | "sound_engineer" | "photographer" | "press" | "sister_band" | "other"
    contact_type: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    organization: Mapped[str | None] = mapped_column(String(160), nullable=True)

    city: Mapped[str | None] = mapped_column(String(100), index=True, nullable=True)
    state: Mapped[str | None] = mapped_column(String(100), index=True, nullable=True)
    genre: Mapped[str | None] = mapped_column(String(160), nullable=True)

    email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    phone: Mapped[str | None] = mapped_column(String(64), nullable=True)
    website: Mapped[str | None] = mapped_column(String(255), nullable=True)
    social_handle: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # "email" | "instagram" | "phone" | "text" | "website" | "in_person"
    preferred_contact_method: Mapped[str | None] = mapped_column(String(32), nullable=True)
    draw_estimate: Mapped[str | None] = mapped_column(String(80), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_favorite: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    created_by_user_id: Mapped[str | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    venue: Mapped["Venue | None"] = relationship(foreign_keys=[venue_id])
    created_by_user: Mapped["User | None"] = relationship(foreign_keys=[created_by_user_id])


class RolodexOutreach(Base):
    """
    Booking pitch and scene outreach tracker for the optional `rolodex` module (v1.3.0).

    Links optionally to a `RolodexContact`, `Venue`, `Event`, and responsible band member (`User`),
    all with `ondelete="SET NULL"` so deleting any linked record never drops booking history.
    """

    __tablename__ = "rolodex_outreach"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    band_id: Mapped[str] = mapped_column(
        ForeignKey("bands.id", ondelete="CASCADE"), index=True, nullable=False
    )
    contact_id: Mapped[str | None] = mapped_column(
        ForeignKey("rolodex_contacts.id", ondelete="SET NULL"), index=True, nullable=True
    )
    contact_name_snapshot: Mapped[str | None] = mapped_column(String(160), nullable=True)

    venue_id: Mapped[str | None] = mapped_column(
        ForeignKey("venues.id", ondelete="SET NULL"), index=True, nullable=True
    )
    event_id: Mapped[str | None] = mapped_column(
        ForeignKey("events.id", ondelete="SET NULL"), index=True, nullable=True
    )

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    target_city: Mapped[str | None] = mapped_column(String(100), index=True, nullable=True)
    target_state: Mapped[str | None] = mapped_column(String(100), index=True, nullable=True)
    target_date: Mapped[date | None] = mapped_column(Date, index=True, nullable=True)

    # "not_contacted" | "reached_out" | "follow_up" | "confirmed" | "declined"
    status: Mapped[str] = mapped_column(
        String(32), index=True, default="not_contacted", nullable=False
    )
    # "email" | "instagram" | "phone" | "text" | "website" | "in_person"
    channel: Mapped[str | None] = mapped_column(String(32), nullable=True)
    last_contacted_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    follow_up_date: Mapped[date | None] = mapped_column(Date, index=True, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    owner_user_id: Mapped[str | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    owner_name_snapshot: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_by_user_id: Mapped[str | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    contact: Mapped["RolodexContact | None"] = relationship(foreign_keys=[contact_id])
    venue: Mapped["Venue | None"] = relationship(foreign_keys=[venue_id])
    event: Mapped["Event | None"] = relationship(foreign_keys=[event_id])
    owner_user: Mapped["User | None"] = relationship(foreign_keys=[owner_user_id])
    created_by_user: Mapped["User | None"] = relationship(foreign_keys=[created_by_user_id])
