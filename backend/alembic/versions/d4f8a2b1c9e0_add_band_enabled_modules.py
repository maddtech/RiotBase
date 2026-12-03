"""add_band_enabled_modules

Revision ID: d4f8a2b1c9e0
Revises: 9c4e7f2a1d8b
Create Date: 2026-12-02 16:50:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd4f8a2b1c9e0'
down_revision: Union[str, Sequence[str], None] = '9c4e7f2a1d8b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add enabled_modules JSON column to bands table for optional feature modules."""
    with op.batch_alter_table('bands', schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                'enabled_modules',
                sa.JSON(),
                nullable=False,
                server_default=sa.text("'{}'"),
            )
        )


def downgrade() -> None:
    """Remove enabled_modules column from bands table."""
    with op.batch_alter_table('bands', schema=None) as batch_op:
        batch_op.drop_column('enabled_modules')
