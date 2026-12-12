"""Integration tests for registration validation and duplicate email handling."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.main import app


@pytest.mark.parametrize(
    "duplicate_email",
    [
        "alice@example.com",
        "Alice@Example.COM",
    ],
)
def test_register_user_with_duplicate_email_returns_conflict(
    db_session: Session,
    duplicate_email: str,
) -> None:
    first_payload = {
        "name": "Alice Johnson",
        "email": "alice@example.com",
        "password": "StrongPassword123!",
    }
    duplicate_payload = {
        "name": "Alice Duplicate",
        "email": duplicate_email,
        "password": "AnotherStrongPassword123!",
    }

    try:
        # Use raise_server_exceptions=False so an unhandled IntegrityError surfaces
        # as HTTP 500 instead of terminating the request before asserting 409.
        with TestClient(app, raise_server_exceptions=False) as http_client:
            first_response = http_client.post("/api/auth/register", json=first_payload)
            assert first_response.status_code == 201

            duplicate_response = http_client.post("/api/auth/register", json=duplicate_payload)
            assert duplicate_response.status_code == 409

        # Email uniqueness is case-insensitive, so only the original row may exist.
        persisted_count = db_session.execute(
            text("SELECT COUNT(*) FROM users WHERE LOWER(email) = LOWER(:email)"),
            {"email": first_payload["email"]},
        ).scalar_one()
        assert persisted_count == 1
    finally:
        db_session.rollback()


@pytest.mark.parametrize("missing_field", ["name", "email", "password"])
def test_register_user_with_missing_required_fields_returns_unprocessable_entity(
    client: TestClient,
    db_session: Session,
    missing_field: str,
) -> None:
    payload = {
        "name": "Alice Johnson",
        "email": "alice@example.com",
        "password": "StrongPassword123!",
    }
    payload.pop(missing_field)

    try:
        response = client.post("/api/auth/register", json=payload)
        assert response.status_code == 422

        persisted_count = db_session.execute(
            text("SELECT COUNT(*) FROM users"),
        ).scalar_one()
        assert persisted_count == 0
    finally:
        db_session.rollback()


@pytest.mark.parametrize(
    "invalid_email",
    [
        "plainaddress",
        "alice@",
        "@example.com",
        "alice@.com",
    ],
)
def test_register_user_with_invalid_email_format_returns_unprocessable_entity(
    client: TestClient,
    db_session: Session,
    invalid_email: str,
) -> None:
    payload = {
        "name": "Alice Johnson",
        "email": invalid_email,
        "password": "StrongPassword123!",
    }

    try:
        response = client.post("/api/auth/register", json=payload)
        assert response.status_code == 422

        persisted_count = db_session.execute(
            text("SELECT COUNT(*) FROM users"),
        ).scalar_one()
        assert persisted_count == 0
    finally:
        db_session.rollback()


@pytest.mark.parametrize("weak_password", ["short", "1234567"])
def test_register_user_with_weak_password_returns_unprocessable_entity(
    client: TestClient,
    db_session: Session,
    weak_password: str,
) -> None:
    payload = {
        "name": "Alice Johnson",
        "email": "alice@example.com",
        "password": weak_password,
    }

    try:
        response = client.post("/api/auth/register", json=payload)
        assert response.status_code == 422

        persisted_count = db_session.execute(
            text("SELECT COUNT(*) FROM users"),
        ).scalar_one()
        assert persisted_count == 0
    finally:
        db_session.rollback()
