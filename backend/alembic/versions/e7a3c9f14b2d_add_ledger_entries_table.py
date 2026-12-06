"""add_ledger_entries_table

Revision ID: e7a3c9f14b2d
Revises: d4f8a2b1c9e0
Create Date: 2026-12-05 18:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "e7a3c9f14b2d"
down_revision: Union[str, Sequence[str], None] = "d4f8a2b1c9e0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create ledger_entries table for optional Band Fund & Member Reimbursement Ledger module (v1.2.0)."""
    op.create_table(
        "ledger_entries",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("band_id", sa.String(length=36), nullable=False),
        sa.Column("event_id", sa.String(length=36), nullable=True),
        sa.Column("member_user_id", sa.String(length=36), nullable=True),
        sa.Column("member_name_snapshot", sa.String(length=120), nullable=True),
        sa.Column("entry_type", sa.String(length=32), nullable=False),
        sa.Column("status", sa.String(length=20), nullable=False, server_default=sa.text("'approved'")),
        sa.Column("amount_cents", sa.Integer(), nullable=False),
        sa.Column("entry_date", sa.Date(), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False, server_default=sa.text("'General'")),
        sa.Column("description", sa.String(length=255), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("receipt_ref", sa.String(length=255), nullable=True),
        sa.Column("is_reimbursable", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_by_user_id", sa.String(length=36), nullable=True),
        sa.Column("reviewed_by_user_id", sa.String(length=36), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("review_notes", sa.String(length=255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["band_id"], ["bands.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["event_id"], ["events.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["member_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["reviewed_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_ledger_entries_band_id", "ledger_entries", ["band_id"], unique=False)
    op.create_index("ix_ledger_entries_event_id", "ledger_entries", ["event_id"], unique=False)
    op.create_index("ix_ledger_entries_member_user_id", "ledger_entries", ["member_user_id"], unique=False)
    op.create_index("ix_ledger_entries_entry_type", "ledger_entries", ["entry_type"], unique=False)
    op.create_index("ix_ledger_entries_status", "ledger_entries", ["status"], unique=False)
    op.create_index("ix_ledger_entries_entry_date", "ledger_entries", ["entry_date"], unique=False)


def downgrade() -> None:
    """Drop ledger_entries table."""
    op.drop_index("ix_ledger_entries_entry_date", table_name="ledger_entries")
    op.drop_index("ix_ledger_entries_status", table_name="ledger_entries")
    op.drop_index("ix_ledger_entries_entry_type", table_name="ledger_entries")
    op.drop_index("ix_ledger_entries_member_user_id", table_name="ledger_entries")
    op.drop_index("ix_ledger_entries_event_id", table_name="ledger_entries")
    op.drop_index("ix_ledger_entries_band_id", table_name="ledger_entries")
    op.drop_table("ledger_entries")
