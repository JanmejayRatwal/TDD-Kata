"""Integration tests for user login via POST /api/auth/login."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

_TEST_JWT_SECRET = "test-jwt-secret-key-minimum-32-bytes"


def _register_user(
    client: TestClient,
    name: str = "Alice Johnson",
    email: str = "alice@example.com",
    password: str = "StrongPassword123!",
) -> dict[str, object]:
    response = client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "password": password},
    )
    assert response.status_code == 201
    return response.json()


def test_login_with_valid_credentials_returns_access_token(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)
    email = "alice@example.com"
    password = "StrongPassword123!"

    try:
        _register_user(client, email=email, password=password)

        response = client.post(
            "/api/auth/login",
            json={"email": email, "password": password},
        )

        assert response.status_code == 200
        response_data = response.json()
        assert isinstance(response_data.get("access_token"), str)
        assert response_data["access_token"]
        assert response_data.get("token_type") == "bearer"
        assert "password" not in response_data
        assert "hashed_password" not in response_data
    finally:
        db_session.rollback()


def test_login_with_incorrect_password_returns_unauthorized(
    client: TestClient,
    db_session: Session,
) -> None:
    email = "alice@example.com"

    try:
        _register_user(client, email=email, password="StrongPassword123!")

        response = client.post(
            "/api/auth/login",
            json={"email": email, "password": "WrongPassword123!"},
        )

        assert response.status_code == 401
        assert "access_token" not in response.json()
    finally:
        db_session.rollback()


def test_login_with_unregistered_email_returns_unauthorized(
    client: TestClient,
    db_session: Session,
) -> None:
    try:
        response = client.post(
            "/api/auth/login",
            json={"email": "unregistered@example.com", "password": "StrongPassword123!"},
        )

        assert response.status_code == 401
        assert "access_token" not in response.json()
    finally:
        db_session.rollback()


@pytest.mark.parametrize(
    "payload",
    [
        {"password": "StrongPassword123!"},
        {"email": "alice@example.com"},
        {},
    ],
)
def test_login_with_missing_credentials_returns_unprocessable_entity(
    client: TestClient,
    db_session: Session,
    payload: dict[str, str],
) -> None:
    try:
        response = client.post("/api/auth/login", json=payload)
        assert response.status_code == 422
    finally:
        db_session.rollback()
