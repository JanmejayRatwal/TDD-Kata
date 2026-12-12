"""Pydantic request and response schemas for user registration."""

import uuid

from pydantic import BaseModel, ConfigDict, Field


class UserCreate(BaseModel):
    """Incoming payload for registering a new user."""

    name: str = Field(min_length=1, max_length=255)
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1)


class UserRead(BaseModel):
    """Public user representation returned by the API (excludes password data)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    email: str
