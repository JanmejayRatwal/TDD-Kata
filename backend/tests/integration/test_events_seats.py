"""Integration tests for admin event seat management."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

_TEST_JWT_SECRET = "test-jwt-secret-key-minimum-32-bytes"


def _create_admin_headers(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    email: str = "admin@example.com",
) -> dict[str, str]:
    # Designate admin identity via ADMIN_EMAILS while reusing standard auth/JWT.
    monkeypatch.setenv("ADMIN_EMAILS", email)
    password = "AdminPassword123!"
    reg_response = client.post(
        "/api/auth/register",
        json={"name": "Seat Admin", "email": email, "password": password},
    )
    assert reg_response.status_code == 201

    login_response = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login_response.status_code == 200
    return {"Authorization": f"Bearer {login_response.json()['access_token']}"}


def _create_event(
    client: TestClient,
    headers: dict[str, str],
    *,
    available_seats: int = 50,
) -> dict[str, object]:
    date_time = (datetime.now(timezone.utc) + timedelta(days=10)).isoformat()
    response = client.post(
        "/api/events",
        json={
            "code": f"SEAT-{uuid.uuid4().hex[:8].upper()}",
            "name": "Seat Capacity Event",
            "venue": "Hall B",
            "category": "Concert",
            "date_time": date_time,
            "ticket_price": 35.00,
            "available_seats": available_seats,
        },
        headers=headers,
    )
    assert response.status_code == 201
    return response.json()


def test_admin_can_add_seats_to_event(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        headers = _create_admin_headers(client, monkeypatch)
        event = _create_event(client, headers, available_seats=50)

        response = client.post(
            f"/api/events/{event['id']}/add-seats",
            json={"seats": 50},
            headers=headers,
        )

        assert response.status_code == 200
        updated = response.json()
        assert updated["id"] == event["id"]
        assert updated["available_seats"] == 100

        list_response = client.get("/api/events", headers=headers)
        assert list_response.status_code == 200
        persisted = next(item for item in list_response.json() if item["id"] == event["id"])
        assert persisted["available_seats"] == 100
    finally:
        db_session.rollback()


@pytest.mark.parametrize(
    "payload",
    [
        {"seats": 0},
        {"seats": -1},
        {"seats": -20},
        {},
    ],
)
def test_add_seats_rejects_invalid_quantities(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    payload: dict[str, object],
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        headers = _create_admin_headers(client, monkeypatch)
        event = _create_event(client, headers, available_seats=50)

        response = client.post(
            f"/api/events/{event['id']}/add-seats",
            json=payload,
            headers=headers,
        )
        assert response.status_code == 422

        # Confirm event seat count remains unchanged after rejected seat addition.
        list_response = client.get("/api/events", headers=headers)
        assert list_response.status_code == 200
        matching = [item for item in list_response.json() if item["id"] == event["id"]]
        assert len(matching) == 1
        assert matching[0]["available_seats"] == 50
    finally:
        db_session.rollback()


def test_add_seats_to_nonexistent_event_returns_not_found(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        headers = _create_admin_headers(client, monkeypatch)
        response = client.post(
            f"/api/events/{uuid.uuid4()}/add-seats",
            json={"seats": 10},
            headers=headers,
        )
        assert response.status_code == 404
    finally:
        db_session.rollback()
