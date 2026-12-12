"""PostgreSQL concurrency test for ticket booking inventory integrity."""

import threading
import uuid
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, inspect, text
from sqlalchemy.orm import Session, sessionmaker

from app.database import get_db
from app.main import app

_TEST_JWT_SECRET = "test-jwt-secret-key-minimum-32-bytes"


def test_concurrent_bookings_never_oversell_or_leave_negative_inventory(
    test_engine: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify 3 concurrent users booking 2, 3, and 1 tickets against 3 seats.

    Uses test_engine directly (rather than db_session's single-connection outer
    transaction) so each worker thread executes on an independent PostgreSQL
    connection and transaction, exercising real row-level locking.
    """
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)
    admin_email = f"conc-admin-{uuid.uuid4().hex[:8]}@example.com"
    monkeypatch.setenv("ADMIN_EMAILS", admin_email)

    session_factory = sessionmaker(
        bind=test_engine,
        autoflush=False,
        autocommit=False,
    )

    def override_get_db() -> Generator[Session, None, None]:
        with session_factory() as session:
            yield session

    previous_override = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = override_get_db

    created_user_ids: list[str] = []
    created_event_id: str | None = None

    try:
        with TestClient(app) as setup_client:
            # Create and authenticate admin.
            admin_password = "AdminPassword123!"
            admin_reg = setup_client.post(
                "/api/auth/register",
                json={
                    "name": "Concurrency Admin",
                    "email": admin_email,
                    "password": admin_password,
                },
            )
            assert admin_reg.status_code == 201
            created_user_ids.append(admin_reg.json()["id"])

            admin_login = setup_client.post(
                "/api/auth/login",
                json={"email": admin_email, "password": admin_password},
            )
            assert admin_login.status_code == 200
            admin_headers = {
                "Authorization": f"Bearer {admin_login.json()['access_token']}"
            }

            # Create an upcoming event with exactly 3 available seats.
            event_res = setup_client.post(
                "/api/events",
                json={
                    "code": f"CONC-{uuid.uuid4().hex[:8].upper()}",
                    "name": "Limited Capacity Workshop",
                    "venue": "Lab 1",
                    "category": "Workshop",
                    "date_time": (
                        datetime.now(timezone.utc) + timedelta(days=5)
                    ).isoformat(),
                    "ticket_price": 40.00,
                    "available_seats": 3,
                },
                headers=admin_headers,
            )
            assert event_res.status_code == 201
            created_event_id = str(event_res.json()["id"])

            # Create 3 independent users requesting 2, 3, and 1 tickets.
            user_requests: list[tuple[str, dict[str, str], int]] = []
            for idx, ticket_qty in enumerate((2, 3, 1), start=1):
                user_email = f"conc-user-{idx}-{uuid.uuid4().hex[:8]}@example.com"
                user_password = "StrongPassword123!"
                u_reg = setup_client.post(
                    "/api/auth/register",
                    json={
                        "name": f"User {idx}",
                        "email": user_email,
                        "password": user_password,
                    },
                )
                assert u_reg.status_code == 201
                user_id = str(u_reg.json()["id"])
                created_user_ids.append(user_id)

                u_login = setup_client.post(
                    "/api/auth/login",
                    json={"email": user_email, "password": user_password},
                )
                assert u_login.status_code == 200
                u_headers = {
                    "Authorization": f"Bearer {u_login.json()['access_token']}"
                }
                user_requests.append((user_id, u_headers, ticket_qty))

        barrier = threading.Barrier(len(user_requests))

        def attempt_booking(
            user_id: str,
            headers: dict[str, str],
            qty: int,
        ) -> tuple[str, int, int, dict[str, object] | None]:
            with TestClient(app, raise_server_exceptions=False) as thread_client:
                barrier.wait(timeout=10)
                response = thread_client.post(
                    f"/api/events/{created_event_id}/book",
                    json={"tickets": qty},
                    headers=headers,
                )
                body = (
                    response.json()
                    if response.headers.get("content-type", "").startswith("application/json")
                    else None
                )
                return user_id, qty, response.status_code, body

        with ThreadPoolExecutor(max_workers=3) as executor:
            futures = [
                executor.submit(attempt_booking, user_id, headers, qty)
                for user_id, headers, qty in user_requests
            ]
            outcomes = [future.result(timeout=15) for future in futures]

        assert all(status_code in (201, 409) for _, _, status_code, _ in outcomes)

        successful = [o for o in outcomes if o[2] == 201]
        rejected = [o for o in outcomes if o[2] == 409]
        assert len(successful) >= 1
        assert len(rejected) >= 1

        booked_tickets_from_api = sum(qty for _, qty, _, _ in successful)
        assert 1 <= booked_tickets_from_api <= 3

        with session_factory() as verify_session:
            remaining_seats = verify_session.execute(
                text("SELECT available_seats FROM events WHERE id = :event_id"),
                {"event_id": created_event_id},
            ).scalar_one()
            assert remaining_seats >= 0
            assert remaining_seats + booked_tickets_from_api == 3

            persisted_bookings = (
                verify_session.execute(
                    text(
                        "SELECT id, user_id, tickets, total_price, status "
                        "FROM bookings WHERE event_id = :event_id"
                    ),
                    {"event_id": created_event_id},
                )
                .mappings()
                .all()
            )
            assert len(persisted_bookings) == len(successful)
            assert sum(b["tickets"] for b in persisted_bookings) == booked_tickets_from_api
            for row in persisted_bookings:
                assert row["status"] == "confirmed"
                assert float(row["total_price"]) == pytest.approx(row["tickets"] * 40.00)

            persisted_by_id = {str(b["id"]): b for b in persisted_bookings}
            for user_id, qty, _, body in successful:
                assert body is not None
                booking_id = str(body["id"])
                assert booking_id in persisted_by_id
                assert str(persisted_by_id[booking_id]["user_id"]) == user_id
                assert persisted_by_id[booking_id]["tickets"] == qty
    finally:
        if previous_override is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = previous_override

        # Clean up committed rows in FK-safe order; guard table existence so RED runs
        # before the bookings table exists do not fail during teardown.
        db_inspector = inspect(test_engine)
        with session_factory() as cleanup_session:
            if created_event_id is not None and db_inspector.has_table("bookings"):
                cleanup_session.execute(
                    text("DELETE FROM bookings WHERE event_id = :event_id"),
                    {"event_id": created_event_id},
                )
            if created_event_id is not None and db_inspector.has_table("events"):
                cleanup_session.execute(
                    text("DELETE FROM events WHERE id = :event_id"),
                    {"event_id": created_event_id},
                )
            if created_user_ids and db_inspector.has_table("users"):
                for uid in created_user_ids:
                    cleanup_session.execute(
                        text("DELETE FROM users WHERE id = :user_id"),
                        {"user_id": uid},
                    )
            cleanup_session.commit()
