"""Integration tests for authenticated upcoming event listing."""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

_TEST_JWT_SECRET = "test-jwt-secret-key-minimum-32-bytes"


def _register_and_login(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    *,
    email: str,
    is_admin: bool = False,
) -> dict[str, str]:
    if is_admin:
        # Designate admin identity via ADMIN_EMAILS while reusing standard auth/JWT.
        monkeypatch.setenv("ADMIN_EMAILS", email)

    password = "StrongPassword123!"
    reg_response = client.post(
        "/api/auth/register",
        json={"name": "Event User", "email": email, "password": password},
    )
    assert reg_response.status_code == 201

    login_response = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login_response.status_code == 200
    return {"Authorization": f"Bearer {login_response.json()['access_token']}"}


def test_upcoming_events_returns_future_events_and_excludes_past_events(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)
    now = datetime.now(timezone.utc)

    try:
        admin_headers = _register_and_login(
            client, monkeypatch, email="admin@example.com", is_admin=True
        )
        member_headers = _register_and_login(
            client, monkeypatch, email="member@example.com", is_admin=False
        )

        # Past events can exist (and be created for listing coverage); only booking
        # past events is prohibited.
        past_response = client.post(
            "/api/events",
            json={
                "code": "PAST-EVENT-2025",
                "name": "Past Meetup",
                "venue": "Old Hall",
                "category": "Meetup",
                "date_time": (now - timedelta(days=2)).isoformat(),
                "ticket_price": 15.00,
                "available_seats": 40,
            },
            headers=admin_headers,
        )
        assert past_response.status_code == 201

        upcoming_response = client.post(
            "/api/events",
            json={
                "code": "UPCOMING-EVENT-2027",
                "name": "Upcoming Summit",
                "venue": "Main Stage",
                "category": "Conference",
                "date_time": (now + timedelta(days=7)).isoformat(),
                "ticket_price": 99.00,
                "available_seats": 120,
            },
            headers=admin_headers,
        )
        assert upcoming_response.status_code == 201
        upcoming_event = upcoming_response.json()

        list_response = client.get("/api/events", headers=member_headers)
        assert list_response.status_code == 200
        events = list_response.json()

        assert isinstance(events, list)
        returned_codes = {event["code"] for event in events}
        assert "UPCOMING-EVENT-2027" in returned_codes
        assert "PAST-EVENT-2025" not in returned_codes

        matched = next(event for event in events if event["id"] == upcoming_event["id"])
        assert matched["code"] == "UPCOMING-EVENT-2027"
        assert matched["name"] == "Upcoming Summit"
        assert matched["venue"] == "Main Stage"
        assert matched["category"] == "Conference"
        assert "date_time" in matched
        assert float(matched["ticket_price"]) == pytest.approx(99.00)
        assert matched["available_seats"] == 120
    finally:
        db_session.rollback()


def test_upcoming_events_returns_empty_list_when_none_exist(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        member_headers = _register_and_login(
            client, monkeypatch, email="member@example.com", is_admin=False
        )
        response = client.get("/api/events", headers=member_headers)
        assert response.status_code == 200
        assert response.json() == []
    finally:
        db_session.rollback()
