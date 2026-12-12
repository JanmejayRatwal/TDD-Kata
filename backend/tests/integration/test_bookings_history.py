"""Integration tests for user booking history (GET /api/bookings/me)."""

import uuid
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
) -> tuple[dict[str, object], dict[str, str]]:
    if is_admin:
        # Designate admin via ADMIN_EMAILS while reusing standard auth/JWT.
        monkeypatch.setenv("ADMIN_EMAILS", email)

    password = "StrongPassword123!"
    reg_response = client.post(
        "/api/auth/register",
        json={"name": "History User", "email": email, "password": password},
    )
    assert reg_response.status_code == 201

    login_response = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login_response.status_code == 200
    headers = {"Authorization": f"Bearer {login_response.json()['access_token']}"}
    return reg_response.json(), headers


def _create_event(
    client: TestClient,
    admin_headers: dict[str, str],
    *,
    ticket_price: float = 25.00,
    available_seats: int = 20,
) -> dict[str, object]:
    date_time = (datetime.now(timezone.utc) + timedelta(days=10)).isoformat()
    response = client.post(
        "/api/events",
        json={
            "code": f"HIST-{uuid.uuid4().hex[:8].upper()}",
            "name": "History Event",
            "venue": "Main Hall",
            "category": "Conference",
            "date_time": date_time,
            "ticket_price": ticket_price,
            "available_seats": available_seats,
        },
        headers=admin_headers,
    )
    assert response.status_code == 201
    return response.json()


def test_booking_history_requires_authentication(
    client: TestClient,
    db_session: Session,
) -> None:
    try:
        response = client.get("/api/bookings/me")
        assert response.status_code == 401
    finally:
        db_session.rollback()


def test_booking_history_returns_empty_list_when_user_has_no_bookings(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        _, user_headers = _register_and_login(
            client, monkeypatch, email="empty@example.com", is_admin=False
        )
        response = client.get("/api/bookings/me", headers=user_headers)
        assert response.status_code == 200
        assert response.json() == []
    finally:
        db_session.rollback()


def test_booking_history_isolates_bookings_per_user(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        _, admin_headers = _register_and_login(
            client, monkeypatch, email="admin@example.com", is_admin=True
        )
        alice, alice_headers = _register_and_login(
            client, monkeypatch, email="alice@example.com", is_admin=False
        )
        bob, bob_headers = _register_and_login(
            client, monkeypatch, email="bob@example.com", is_admin=False
        )
        event = _create_event(client, admin_headers)

        alice_booking = client.post(
            f"/api/events/{event['id']}/book",
            json={"tickets": 2},
            headers=alice_headers,
        )
        assert alice_booking.status_code == 201

        bob_booking = client.post(
            f"/api/events/{event['id']}/book",
            json={"tickets": 1},
            headers=bob_headers,
        )
        assert bob_booking.status_code == 201

        alice_history = client.get("/api/bookings/me", headers=alice_headers)
        assert alice_history.status_code == 200
        alice_items = alice_history.json()
        assert len(alice_items) == 1
        assert alice_items[0]["id"] == alice_booking.json()["id"]
        assert str(alice_items[0]["user_id"]) == str(alice["id"])

        bob_history = client.get("/api/bookings/me", headers=bob_headers)
        assert bob_history.status_code == 200
        bob_items = bob_history.json()
        assert len(bob_items) == 1
        assert bob_items[0]["id"] == bob_booking.json()["id"]
        assert str(bob_items[0]["user_id"]) == str(bob["id"])
    finally:
        db_session.rollback()


def test_booking_history_returns_multiple_confirmed_and_cancelled_bookings(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        _, admin_headers = _register_and_login(
            client, monkeypatch, email="admin@example.com", is_admin=True
        )
        _, user_headers = _register_and_login(
            client, monkeypatch, email="alice@example.com", is_admin=False
        )
        event1 = _create_event(client, admin_headers, ticket_price=20.00)
        event2 = _create_event(client, admin_headers, ticket_price=50.00)

        confirmed_res = client.post(
            f"/api/events/{event1['id']}/book",
            json={"tickets": 2},
            headers=user_headers,
        )
        assert confirmed_res.status_code == 201
        confirmed_id = confirmed_res.json()["id"]

        to_cancel_res = client.post(
            f"/api/events/{event2['id']}/book",
            json={"tickets": 3},
            headers=user_headers,
        )
        assert to_cancel_res.status_code == 201
        cancelled_id = to_cancel_res.json()["id"]

        cancel_res = client.post(
            f"/api/bookings/{cancelled_id}/cancel",
            headers=user_headers,
        )
        assert cancel_res.status_code == 200

        history_res = client.get("/api/bookings/me", headers=user_headers)
        assert history_res.status_code == 200
        items = history_res.json()
        assert len(items) == 2

        by_id = {item["id"]: item for item in items}
        assert by_id[confirmed_id]["status"] == "confirmed"
        assert by_id[confirmed_id]["tickets"] == 2
        assert float(by_id[confirmed_id]["total_price"]) == pytest.approx(40.00)

        assert by_id[cancelled_id]["status"] == "cancelled"
        assert by_id[cancelled_id]["tickets"] == 3
        assert float(by_id[cancelled_id]["total_price"]) == pytest.approx(150.00)
    finally:
        db_session.rollback()
