"""Pydantic request and response schemas for authentication and events."""

import re
import uuid
from datetime import datetime, timezone
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models import BookingStatus

# Practical email check avoiding external email-validator dependency while rejecting
# missing local/domain parts, consecutive dots, or leading/trailing dots in host.
_EMAIL_PATTERN = re.compile(r"^[^@\s]+@([^@\s.]+\.)+[^@\s.]+$")


class UserCreate(BaseModel):
    """Incoming payload for registering a new user."""

    name: str = Field(min_length=1, max_length=255)
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=8)

    @field_validator("email")
    @classmethod
    def validate_email_format(cls, value: str) -> str:
        normalized = value.strip()
        if not _EMAIL_PATTERN.match(normalized):
            raise ValueError("Invalid email address format.")
        return normalized


class UserRead(BaseModel):
    """Public user representation returned by the API (excludes password data)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    email: str


class UserLogin(BaseModel):
    """Incoming payload for user login."""

    email: str = Field(min_length=1, max_length=320)
    password: str = Field(min_length=1)


class TokenResponse(BaseModel):
    """Bearer access token response returned after successful authentication."""

    access_token: str
    token_type: str = "bearer"


class EventBase(BaseModel):
    """Shared validation rules for creating and updating an event."""

    code: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=255)
    venue: str = Field(min_length=1, max_length=255)
    category: str = Field(min_length=1, max_length=100)
    date_time: datetime
    # Validate monetary inputs as exact Decimal matching Numeric(10, 2) bounds.
    ticket_price: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    available_seats: int = Field(ge=0)

    @field_validator("code", "name", "venue", "category")
    @classmethod
    def reject_blank_text(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Field must not be empty or whitespace.")
        return stripped

    @field_validator("date_time")
    @classmethod
    def ensure_utc_timezone(cls, value: datetime) -> datetime:
        # Normalize naive timestamps to UTC so PostgreSQL TIMESTAMPTZ comparisons are consistent.
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value


class EventCreate(EventBase):
    """Incoming payload for creating an event."""


class EventUpdate(EventBase):
    """Incoming payload for updating an event."""


class EventRead(BaseModel):
    """Public event representation returned by Event Management endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    venue: str
    category: str
    date_time: datetime
    ticket_price: float
    available_seats: int


class AddSeatsRequest(BaseModel):
    """Incoming payload for adding seat capacity to an event."""

    seats: int = Field(gt=0)


class BookingCreate(BaseModel):
    """Incoming payload for booking tickets for an event."""

    tickets: int = Field(gt=0)


class BookingRead(BaseModel):
    """Public booking representation returned by booking and history endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    event_id: uuid.UUID
    tickets: int
    total_price: float
    status: BookingStatus
    created_at: datetime
