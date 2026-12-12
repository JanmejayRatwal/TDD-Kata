"""Integration tests for protected Events API authentication and admin authorization."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

_TEST_JWT_SECRET = "test-jwt-secret-key-minimum-32-bytes"


def _future_iso(days: int = 14) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


def _register_and_login(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch | None = None,
    *,
    email: str,
    is_admin: bool = False,
) -> dict[str, str]:
    if is_admin and monkeypatch is not None:
        # Designate admin identity via ADMIN_EMAILS while reusing standard auth/JWT.
        monkeypatch.setenv("ADMIN_EMAILS", email)

    password = "StrongPassword123!"
    reg_response = client.post(
        "/api/auth/register",
        json={"name": "Test User", "email": email, "password": password},
    )
    assert reg_response.status_code == 201

    login_response = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login_response.status_code == 200
    token = login_response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _event_payload(code: str | None = None) -> dict[str, object]:
    return {
        "code": code or f"EVT-{uuid.uuid4().hex[:8].upper()}",
        "name": "Auth Test Event",
        "venue": "Room 101",
        "category": "Workshop",
        "date_time": _future_iso(),
        "ticket_price": 25.00,
        "available_seats": 50,
    }


@pytest.mark.parametrize(
    ("method", "path_template", "payload"),
    [
        ("GET", "/api/events", None),
        ("POST", "/api/events", _event_payload("UNAUTH-1")),
        ("PUT", "/api/events/{event_id}", _event_payload("UNAUTH-2")),
        ("DELETE", "/api/events/{event_id}", None),
        ("POST", "/api/events/{event_id}/add-seats", {"seats": 10}),
    ],
)
def test_unauthenticated_requests_cannot_access_events_api(
    client: TestClient,
    db_session: Session,
    method: str,
    path_template: str,
    payload: dict[str, object] | None,
) -> None:
    try:
        path = path_template.format(event_id=uuid.uuid4())
        response = client.request(method, path, json=payload)
        assert response.status_code == 401
    finally:
        db_session.rollback()


def test_authenticated_non_admin_user_can_list_upcoming_events(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        user_headers = _register_and_login(
            client, monkeypatch, email="member@example.com", is_admin=False
        )
        response = client.get("/api/events", headers=user_headers)
        assert response.status_code == 200
        assert isinstance(response.json(), list)
    finally:
        db_session.rollback()


@pytest.mark.parametrize(
    ("method", "path_template", "payload"),
    [
        ("POST", "/api/events", _event_payload("USER-1")),
        ("PUT", "/api/events/{event_id}", _event_payload("USER-2")),
        ("DELETE", "/api/events/{event_id}", None),
        ("POST", "/api/events/{event_id}/add-seats", {"seats": 10}),
    ],
)
def test_non_admin_user_cannot_perform_admin_event_operations(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    method: str,
    path_template: str,
    payload: dict[str, object] | None,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        admin_headers = _register_and_login(
            client, monkeypatch, email="admin@example.com", is_admin=True
        )
        create_response = client.post(
            "/api/events",
            json=_event_payload(),
            headers=admin_headers,
        )
        assert create_response.status_code == 201
        event_id = create_response.json()["id"]

        user_headers = _register_and_login(
            client, monkeypatch, email="member@example.com", is_admin=False
        )
        path = path_template.format(event_id=event_id)
        response = client.request(method, path, json=payload, headers=user_headers)
        assert response.status_code == 403
    finally:
        db_session.rollback()


def test_admin_user_can_perform_all_event_and_seat_operations(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        admin_headers = _register_and_login(
            client, monkeypatch, email="admin@example.com", is_admin=True
        )

        initial_payload = _event_payload()
        create_response = client.post(
            "/api/events",
            json=initial_payload,
            headers=admin_headers,
        )
        assert create_response.status_code == 201
        event_id = create_response.json()["id"]

        seats_response = client.post(
            f"/api/events/{event_id}/add-seats",
            json={"seats": 20},
            headers=admin_headers,
        )
        assert seats_response.status_code == 200

        updated_payload = dict(initial_payload)
        updated_payload["name"] = "Admin Updated Event"
        update_response = client.put(
            f"/api/events/{event_id}",
            json=updated_payload,
            headers=admin_headers,
        )
        assert update_response.status_code == 200

        delete_response = client.delete(
            f"/api/events/{event_id}",
            headers=admin_headers,
        )
        assert delete_response.status_code == 204
    finally:
        db_session.rollback()
