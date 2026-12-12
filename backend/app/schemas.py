"""Pydantic request and response schemas for authentication."""

import re
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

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
