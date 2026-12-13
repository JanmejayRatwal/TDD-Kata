"""create initial schema

Revision ID: 3d2ba1fb1cad
Revises:
Create Date: 2026-12-13 05:26:13.309171

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "3d2ba1fb1cad"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create users, events, and bookings tables matching the SQLAlchemy models."""
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("hashed_password", sa.String(length=255), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email"),
    )

    op.create_table(
        "events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(length=100), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("venue", sa.String(length=255), nullable=False),
        sa.Column("category", sa.String(length=100), nullable=False),
        sa.Column("date_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ticket_price", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("available_seats", sa.Integer(), nullable=False),
        sa.CheckConstraint(
            "ticket_price >= 0",
            name="ck_events_ticket_price_non_negative",
        ),
        sa.CheckConstraint(
            "available_seats >= 0",
            name="ck_events_available_seats_non_negative",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    # Enforce case-insensitive event code uniqueness at the database level.
    op.create_index(
        "uq_events_code_lower",
        "events",
        [sa.text("lower(code)")],
        unique=True,
    )

    op.create_table(
        "bookings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("tickets", sa.Integer(), nullable=False),
        sa.Column("total_price", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column(
            "status",
            sa.String(length=20),
            nullable=False,
            server_default=sa.text("'confirmed'"),
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("tickets > 0", name="ck_bookings_tickets_positive"),
        sa.CheckConstraint(
            "total_price >= 0",
            name="ck_bookings_total_price_non_negative",
        ),
        sa.CheckConstraint(
            "status IN ('confirmed', 'cancelled')",
            name="ck_bookings_status_valid",
        ),
        sa.ForeignKeyConstraint(["event_id"], ["events.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_bookings_event_id"),
        "bookings",
        ["event_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_bookings_user_id"),
        "bookings",
        ["user_id"],
        unique=False,
    )


def downgrade() -> None:
    """Drop bookings, events, and users tables in reverse dependency order."""
    op.drop_index(op.f("ix_bookings_user_id"), table_name="bookings")
    op.drop_index(op.f("ix_bookings_event_id"), table_name="bookings")
    op.drop_table("bookings")

    op.drop_index("uq_events_code_lower", table_name="events")
    op.drop_table("events")

    op.drop_table("users")
