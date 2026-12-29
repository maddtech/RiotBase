"""add_rolodex_tables

Revision ID: f3b9c1a68e4d
Revises: e7a3c9f14b2d
Create Date: 2026-12-29 01:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f3b9c1a68e4d"
down_revision: Union[str, Sequence[str], None] = "e7a3c9f14b2d"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create rolodex_contacts and rolodex_outreach tables for optional DIY Rolodex & Scene Networking module (v1.3.0)."""
    op.create_table(
        "rolodex_contacts",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("band_id", sa.String(length=36), nullable=False),
        sa.Column("venue_id", sa.String(length=36), nullable=True),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("contact_type", sa.String(length=32), nullable=False),
        sa.Column("organization", sa.String(length=160), nullable=True),
        sa.Column("city", sa.String(length=100), nullable=True),
        sa.Column("state", sa.String(length=100), nullable=True),
        sa.Column("genre", sa.String(length=160), nullable=True),
        sa.Column("email", sa.String(length=255), nullable=True),
        sa.Column("phone", sa.String(length=64), nullable=True),
        sa.Column("website", sa.String(length=255), nullable=True),
        sa.Column("social_handle", sa.String(length=255), nullable=True),
        sa.Column("preferred_contact_method", sa.String(length=32), nullable=True),
        sa.Column("draw_estimate", sa.String(length=80), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("is_favorite", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_by_user_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["band_id"], ["bands.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["venue_id"], ["venues.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_rolodex_contacts_band_id", "rolodex_contacts", ["band_id"], unique=False)
    op.create_index("ix_rolodex_contacts_venue_id", "rolodex_contacts", ["venue_id"], unique=False)
    op.create_index("ix_rolodex_contacts_contact_type", "rolodex_contacts", ["contact_type"], unique=False)
    op.create_index("ix_rolodex_contacts_city", "rolodex_contacts", ["city"], unique=False)
    op.create_index("ix_rolodex_contacts_state", "rolodex_contacts", ["state"], unique=False)

    op.create_table(
        "rolodex_outreach",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("band_id", sa.String(length=36), nullable=False),
        sa.Column("contact_id", sa.String(length=36), nullable=True),
        sa.Column("contact_name_snapshot", sa.String(length=160), nullable=True),
        sa.Column("venue_id", sa.String(length=36), nullable=True),
        sa.Column("event_id", sa.String(length=36), nullable=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("target_city", sa.String(length=100), nullable=True),
        sa.Column("target_state", sa.String(length=100), nullable=True),
        sa.Column("target_date", sa.Date(), nullable=True),
        sa.Column("status", sa.String(length=32), nullable=False, server_default=sa.text("'not_contacted'")),
        sa.Column("channel", sa.String(length=32), nullable=True),
        sa.Column("last_contacted_at", sa.Date(), nullable=True),
        sa.Column("follow_up_date", sa.Date(), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("owner_user_id", sa.String(length=36), nullable=True),
        sa.Column("owner_name_snapshot", sa.String(length=120), nullable=True),
        sa.Column("created_by_user_id", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["band_id"], ["bands.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["contact_id"], ["rolodex_contacts.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["venue_id"], ["venues.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["event_id"], ["events.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["owner_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_rolodex_outreach_band_id", "rolodex_outreach", ["band_id"], unique=False)
    op.create_index("ix_rolodex_outreach_contact_id", "rolodex_outreach", ["contact_id"], unique=False)
    op.create_index("ix_rolodex_outreach_venue_id", "rolodex_outreach", ["venue_id"], unique=False)
    op.create_index("ix_rolodex_outreach_event_id", "rolodex_outreach", ["event_id"], unique=False)
    op.create_index("ix_rolodex_outreach_target_city", "rolodex_outreach", ["target_city"], unique=False)
    op.create_index("ix_rolodex_outreach_target_state", "rolodex_outreach", ["target_state"], unique=False)
    op.create_index("ix_rolodex_outreach_target_date", "rolodex_outreach", ["target_date"], unique=False)
    op.create_index("ix_rolodex_outreach_status", "rolodex_outreach", ["status"], unique=False)
    op.create_index("ix_rolodex_outreach_follow_up_date", "rolodex_outreach", ["follow_up_date"], unique=False)
    op.create_index("ix_rolodex_outreach_owner_user_id", "rolodex_outreach", ["owner_user_id"], unique=False)


def downgrade() -> None:
    """Drop rolodex_outreach and rolodex_contacts tables."""
    op.drop_index("ix_rolodex_outreach_owner_user_id", table_name="rolodex_outreach")
    op.drop_index("ix_rolodex_outreach_follow_up_date", table_name="rolodex_outreach")
    op.drop_index("ix_rolodex_outreach_status", table_name="rolodex_outreach")
    op.drop_index("ix_rolodex_outreach_target_date", table_name="rolodex_outreach")
    op.drop_index("ix_rolodex_outreach_target_state", table_name="rolodex_outreach")
    op.drop_index("ix_rolodex_outreach_target_city", table_name="rolodex_outreach")
    op.drop_index("ix_rolodex_outreach_event_id", table_name="rolodex_outreach")
    op.drop_index("ix_rolodex_outreach_venue_id", table_name="rolodex_outreach")
    op.drop_index("ix_rolodex_outreach_contact_id", table_name="rolodex_outreach")
    op.drop_index("ix_rolodex_outreach_band_id", table_name="rolodex_outreach")
    op.drop_table("rolodex_outreach")

    op.drop_index("ix_rolodex_contacts_state", table_name="rolodex_contacts")
    op.drop_index("ix_rolodex_contacts_city", table_name="rolodex_contacts")
    op.drop_index("ix_rolodex_contacts_contact_type", table_name="rolodex_contacts")
    op.drop_index("ix_rolodex_contacts_venue_id", table_name="rolodex_contacts")
    op.drop_index("ix_rolodex_contacts_band_id", table_name="rolodex_contacts")
    op.drop_table("rolodex_contacts")
