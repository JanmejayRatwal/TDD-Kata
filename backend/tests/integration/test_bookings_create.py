"""Integration tests for ticket booking (POST /api/events/{event_id}/book)."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

_TEST_JWT_SECRET = "test-jwt-secret-key-minimum-32-bytes"


def _future_iso(days: int = 10) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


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
        json={"name": "Booking User", "email": email, "password": password},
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
    date_time: str | None = None,
    ticket_price: float = 45.50,
    available_seats: int = 10,
) -> dict[str, object]:
    payload = {
        "code": f"BOOK-{uuid.uuid4().hex[:8].upper()}",
        "name": "Live Concert",
        "venue": "City Arena",
        "category": "Concert",
        "date_time": date_time or _future_iso(10),
        "ticket_price": ticket_price,
        "available_seats": available_seats,
    }
    response = client.post("/api/events", json=payload, headers=admin_headers)
    assert response.status_code == 201
    return response.json()


def test_book_tickets_requires_authentication(
    client: TestClient,
    db_session: Session,
) -> None:
    try:
        response = client.post(
            f"/api/events/{uuid.uuid4()}/book",
            json={"tickets": 2},
        )
        assert response.status_code == 401
    finally:
        db_session.rollback()


def test_authenticated_user_can_book_tickets_and_inventory_decreases(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        _, admin_headers = _register_and_login(
            client, monkeypatch, email="admin@example.com", is_admin=True
        )
        user, user_headers = _register_and_login(
            client, monkeypatch, email="buyer@example.com", is_admin=False
        )
        event = _create_event(
            client, admin_headers, ticket_price=45.50, available_seats=10
        )

        response = client.post(
            f"/api/events/{event['id']}/book",
            json={"tickets": 2},
            headers=user_headers,
        )

        assert response.status_code == 201
        booking = response.json()
        assert booking["id"] is not None
        assert str(booking["user_id"]) == str(user["id"])
        assert str(booking["event_id"]) == str(event["id"])
        assert booking["tickets"] == 2
        assert float(booking["total_price"]) == pytest.approx(91.00)
        assert booking["status"] == "confirmed"
        assert booking["created_at"] is not None

        persisted_booking = (
            db_session.execute(
                text(
                    "SELECT id, user_id, event_id, tickets, total_price, status, created_at "
                    "FROM bookings WHERE id = :booking_id"
                ),
                {"booking_id": booking["id"]},
            )
            .mappings()
            .one_or_none()
        )
        assert persisted_booking is not None
        assert str(persisted_booking["user_id"]) == str(user["id"])
        assert str(persisted_booking["event_id"]) == str(event["id"])
        assert persisted_booking["tickets"] == 2
        assert float(persisted_booking["total_price"]) == pytest.approx(91.00)
        assert persisted_booking["status"] == "confirmed"
        assert persisted_booking["created_at"] is not None

        remaining_seats = db_session.execute(
            text("SELECT available_seats FROM events WHERE id = :event_id"),
            {"event_id": event["id"]},
        ).scalar_one()
        assert remaining_seats == 8
    finally:
        db_session.rollback()


def test_booking_price_remains_unchanged_if_event_price_changes_later(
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
            client, monkeypatch, email="buyer@example.com", is_admin=False
        )
        event = _create_event(
            client, admin_headers, ticket_price=30.00, available_seats=10
        )

        book_response = client.post(
            f"/api/events/{event['id']}/book",
            json={"tickets": 3},
            headers=user_headers,
        )
        assert book_response.status_code == 201
        booking_id = book_response.json()["id"]
        assert float(book_response.json()["total_price"]) == pytest.approx(90.00)

        # Update the event ticket price after booking; existing booking must stay at 90.00.
        update_response = client.put(
            f"/api/events/{event['id']}",
            json={
                "code": event["code"],
                "name": event["name"],
                "venue": event["venue"],
                "category": event["category"],
                "date_time": event["date_time"],
                "ticket_price": 75.00,
                "available_seats": 7,
            },
            headers=admin_headers,
        )
        assert update_response.status_code == 200

        history_response = client.get("/api/bookings/me", headers=user_headers)
        assert history_response.status_code == 200
        stored = next(b for b in history_response.json() if b["id"] == booking_id)
        assert float(stored["total_price"]) == pytest.approx(90.00)
    finally:
        db_session.rollback()


@pytest.mark.parametrize(
    "payload",
    [
        {"tickets": 0},
        {"tickets": -1},
        {"tickets": -5},
        {"tickets": 1.5},
        {},
    ],
)
def test_book_tickets_rejects_invalid_quantities_without_modifying_inventory(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    payload: dict[str, object],
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        _, admin_headers = _register_and_login(
            client, monkeypatch, email="admin@example.com", is_admin=True
        )
        _, user_headers = _register_and_login(
            client, monkeypatch, email="buyer@example.com", is_admin=False
        )
        event = _create_event(client, admin_headers, available_seats=10)

        response = client.post(
            f"/api/events/{event['id']}/book",
            json=payload,
            headers=user_headers,
        )
        assert response.status_code == 422

        remaining_seats = db_session.execute(
            text("SELECT available_seats FROM events WHERE id = :event_id"),
            {"event_id": event["id"]},
        ).scalar_one()
        assert remaining_seats == 10
    finally:
        db_session.rollback()


def test_book_tickets_rejects_request_exceeding_available_seats(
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
            client, monkeypatch, email="buyer@example.com", is_admin=False
        )
        event = _create_event(client, admin_headers, available_seats=3)

        response = client.post(
            f"/api/events/{event['id']}/book",
            json={"tickets": 4},
            headers=user_headers,
        )
        assert response.status_code == 409

        remaining_seats = db_session.execute(
            text("SELECT available_seats FROM events WHERE id = :event_id"),
            {"event_id": event["id"]},
        ).scalar_one()
        assert remaining_seats == 3
    finally:
        db_session.rollback()


def test_book_tickets_nonexistent_event_returns_not_found(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        _, user_headers = _register_and_login(
            client, monkeypatch, email="buyer@example.com", is_admin=False
        )
        response = client.post(
            f"/api/events/{uuid.uuid4()}/book",
            json={"tickets": 2},
            headers=user_headers,
        )
        assert response.status_code == 404
    finally:
        db_session.rollback()


def test_book_tickets_for_started_event_is_rejected_without_modifying_inventory(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)
    past_dt = (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()

    try:
        _, admin_headers = _register_and_login(
            client, monkeypatch, email="admin@example.com", is_admin=True
        )
        _, user_headers = _register_and_login(
            client, monkeypatch, email="buyer@example.com", is_admin=False
        )
        past_event = _create_event(
            client, admin_headers, date_time=past_dt, available_seats=10
        )

        response = client.post(
            f"/api/events/{past_event['id']}/book",
            json={"tickets": 2},
            headers=user_headers,
        )
        assert response.status_code == 400

        remaining_seats = db_session.execute(
            text("SELECT available_seats FROM events WHERE id = :event_id"),
            {"event_id": past_event["id"]},
        ).scalar_one()
        assert remaining_seats == 10
    finally:
        db_session.rollback()


def test_multiple_users_can_book_same_event_without_exceeding_inventory(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        _, admin_headers = _register_and_login(
            client, monkeypatch, email="admin@example.com", is_admin=True
        )
        _, user1_headers = _register_and_login(
            client, monkeypatch, email="user1@example.com", is_admin=False
        )
        _, user2_headers = _register_and_login(
            client, monkeypatch, email="user2@example.com", is_admin=False
        )
        event = _create_event(client, admin_headers, available_seats=5)

        first = client.post(
            f"/api/events/{event['id']}/book",
            json={"tickets": 3},
            headers=user1_headers,
        )
        assert first.status_code == 201

        second = client.post(
            f"/api/events/{event['id']}/book",
            json={"tickets": 2},
            headers=user2_headers,
        )
        assert second.status_code == 201

        # Inventory is now 0; an additional booking attempt must fail without negative seats.
        overflow = client.post(
            f"/api/events/{event['id']}/book",
            json={"tickets": 1},
            headers=user1_headers,
        )
        assert overflow.status_code == 409

        remaining_seats = db_session.execute(
            text("SELECT available_seats FROM events WHERE id = :event_id"),
            {"event_id": event["id"]},
        ).scalar_one()
        assert remaining_seats == 0
    finally:
        db_session.rollback()
