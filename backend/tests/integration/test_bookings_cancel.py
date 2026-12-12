"""Integration tests for booking cancellation (POST /api/bookings/{booking_id}/cancel)."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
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
        # Designate admin via ADMIN_EMAILS while reusing standard auth/JWT.
        monkeypatch.setenv("ADMIN_EMAILS", email)

    password = "StrongPassword123!"
    reg_response = client.post(
        "/api/auth/register",
        json={"name": "Cancel User", "email": email, "password": password},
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
    admin_headers: dict[str, str],
    *,
    ticket_price: float = 40.00,
    available_seats: int = 10,
) -> dict[str, object]:
    date_time = (datetime.now(timezone.utc) + timedelta(days=7)).isoformat()
    response = client.post(
        "/api/events",
        json={
            "code": f"CANC-{uuid.uuid4().hex[:8].upper()}",
            "name": "Cancellable Event",
            "venue": "Center Stage",
            "category": "Theater",
            "date_time": date_time,
            "ticket_price": ticket_price,
            "available_seats": available_seats,
        },
        headers=admin_headers,
    )
    assert response.status_code == 201
    return response.json()


def test_cancel_booking_requires_authentication(
    client: TestClient,
    db_session: Session,
) -> None:
    try:
        response = client.post(f"/api/bookings/{uuid.uuid4()}/cancel")
        assert response.status_code == 401
    finally:
        db_session.rollback()


def test_booking_owner_can_cancel_and_restores_seats_preserving_booking_totals(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        admin_headers = _register_and_login(
            client, monkeypatch, email="admin@example.com", is_admin=True
        )
        owner_headers = _register_and_login(
            client, monkeypatch, email="owner@example.com", is_admin=False
        )
        event = _create_event(
            client, admin_headers, ticket_price=40.00, available_seats=10
        )

        book_res = client.post(
            f"/api/events/{event['id']}/book",
            json={"tickets": 4},
            headers=owner_headers,
        )
        assert book_res.status_code == 201
        booking = book_res.json()

        cancel_res = client.post(
            f"/api/bookings/{booking['id']}/cancel",
            headers=owner_headers,
        )
        assert cancel_res.status_code == 200
        cancelled = cancel_res.json()
        assert cancelled["id"] == booking["id"]
        assert cancelled["status"] == "cancelled"
        assert cancelled["tickets"] == 4
        assert float(cancelled["total_price"]) == pytest.approx(160.00)

        restored_seats = db_session.execute(
            text("SELECT available_seats FROM events WHERE id = :event_id"),
            {"event_id": event["id"]},
        ).scalar_one()
        assert restored_seats == 10
    finally:
        db_session.rollback()


def test_other_user_cannot_cancel_another_users_booking(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        admin_headers = _register_and_login(
            client, monkeypatch, email="admin@example.com", is_admin=True
        )
        owner_headers = _register_and_login(
            client, monkeypatch, email="owner@example.com", is_admin=False
        )
        other_headers = _register_and_login(
            client, monkeypatch, email="other@example.com", is_admin=False
        )
        event = _create_event(client, admin_headers, available_seats=10)

        book_res = client.post(
            f"/api/events/{event['id']}/book",
            json={"tickets": 3},
            headers=owner_headers,
        )
        assert book_res.status_code == 201
        booking_id = book_res.json()["id"]

        forbidden_res = client.post(
            f"/api/bookings/{booking_id}/cancel",
            headers=other_headers,
        )
        assert forbidden_res.status_code == 403

        # Failed cancellation must preserve confirmed status and leave seats un-restored.
        remaining_seats = db_session.execute(
            text("SELECT available_seats FROM events WHERE id = :event_id"),
            {"event_id": event["id"]},
        ).scalar_one()
        assert remaining_seats == 7

        booking_status = db_session.execute(
            text("SELECT status FROM bookings WHERE id = :booking_id"),
            {"booking_id": booking_id},
        ).scalar_one()
        assert booking_status == "confirmed"
    finally:
        db_session.rollback()


def test_cancel_nonexistent_booking_returns_not_found(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        user_headers = _register_and_login(
            client, monkeypatch, email="user@example.com", is_admin=False
        )
        response = client.post(
            f"/api/bookings/{uuid.uuid4()}/cancel",
            headers=user_headers,
        )
        assert response.status_code == 404
    finally:
        db_session.rollback()


def test_booking_cannot_be_cancelled_twice(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        admin_headers = _register_and_login(
            client, monkeypatch, email="admin@example.com", is_admin=True
        )
        owner_headers = _register_and_login(
            client, monkeypatch, email="owner@example.com", is_admin=False
        )
        event = _create_event(client, admin_headers, available_seats=10)

        book_res = client.post(
            f"/api/events/{event['id']}/book",
            json={"tickets": 3},
            headers=owner_headers,
        )
        assert book_res.status_code == 201
        booking_id = book_res.json()["id"]

        first_cancel = client.post(
            f"/api/bookings/{booking_id}/cancel",
            headers=owner_headers,
        )
        assert first_cancel.status_code == 200

        second_cancel = client.post(
            f"/api/bookings/{booking_id}/cancel",
            headers=owner_headers,
        )
        assert second_cancel.status_code == 409

        # Seats must only be restored once (back to 10, never 13).
        remaining_seats = db_session.execute(
            text("SELECT available_seats FROM events WHERE id = :event_id"),
            {"event_id": event["id"]},
        ).scalar_one()
        assert remaining_seats == 10
    finally:
        db_session.rollback()


def test_cancel_booking_after_event_started_is_rejected_without_restoring_seats(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        admin_headers = _register_and_login(
            client, monkeypatch, email="admin@example.com", is_admin=True
        )
        owner_headers = _register_and_login(
            client, monkeypatch, email="owner@example.com", is_admin=False
        )
        event = _create_event(client, admin_headers, available_seats=10)

        book_res = client.post(
            f"/api/events/{event['id']}/book",
            json={"tickets": 2},
            headers=owner_headers,
        )
        assert book_res.status_code == 201
        booking_id = book_res.json()["id"]

        # Move the event's date_time into the past via admin update to simulate
        # attempting cancellation after the event has already started.
        move_past_res = client.put(
            f"/api/events/{event['id']}",
            json={
                "code": event["code"],
                "name": event["name"],
                "venue": event["venue"],
                "category": event["category"],
                "date_time": (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat(),
                "ticket_price": event["ticket_price"],
                "available_seats": 8,
            },
            headers=admin_headers,
        )
        assert move_past_res.status_code == 200

        cancel_res = client.post(
            f"/api/bookings/{booking_id}/cancel",
            headers=owner_headers,
        )
        assert cancel_res.status_code == 400

        remaining_seats = db_session.execute(
            text("SELECT available_seats FROM events WHERE id = :event_id"),
            {"event_id": event["id"]},
        ).scalar_one()
        assert remaining_seats == 8

        booking_status = db_session.execute(
            text("SELECT status FROM bookings WHERE id = :booking_id"),
            {"booking_id": booking_id},
        ).scalar_one()
        assert booking_status == "confirmed"
    finally:
        db_session.rollback()
