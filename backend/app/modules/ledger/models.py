from datetime import date, datetime
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base
from app.models.core import Event, User, new_uuid, utcnow


class LedgerEntry(Base):
    """
    Financial ledger entry for the optional `ledger` band module (v1.2.0).

    Follows one-way module dependency guardrails:
    - References core `bands`, `events`, and `users` tables; core models never reference `ledger_entries`.
    - `event_id`, `member_user_id`, `created_by_user_id`, and `reviewed_by_user_id` use `ondelete="SET NULL"`
      so deleting a gig or removing a user never breaks historical financial records.
    - All monetary amounts are stored as positive integer cents (`amount_cents > 0`).
    """

    __tablename__ = "ledger_entries"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    band_id: Mapped[str] = mapped_column(
        ForeignKey("bands.id", ondelete="CASCADE"), index=True, nullable=False
    )
    event_id: Mapped[str | None] = mapped_column(
        ForeignKey("events.id", ondelete="SET NULL"), index=True, nullable=True
    )
    member_user_id: Mapped[str | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    member_name_snapshot: Mapped[str | None] = mapped_column(String(120), nullable=True)

    # "income" | "band_expense" | "member_contribution" | "member_expense" | "reimbursement"
    entry_type: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    # "approved" | "pending" | "rejected"
    status: Mapped[str] = mapped_column(String(20), index=True, default="approved", nullable=False)
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    entry_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    category: Mapped[str] = mapped_column(String(64), default="General", nullable=False)
    description: Mapped[str] = mapped_column(String(255), nullable=False)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    receipt_ref: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_reimbursable: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    created_by_user_id: Mapped[str | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_by_user_id: Mapped[str | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    review_notes: Mapped[str | None] = mapped_column(String(255), nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    event: Mapped["Event | None"] = relationship(foreign_keys=[event_id])
    member_user: Mapped["User | None"] = relationship(foreign_keys=[member_user_id])
    created_by_user: Mapped["User | None"] = relationship(foreign_keys=[created_by_user_id])
    reviewed_by_user: Mapped["User | None"] = relationship(foreign_keys=[reviewed_by_user_id])
