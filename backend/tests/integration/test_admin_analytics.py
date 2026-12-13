"""Integration tests for admin analytics overview (GET /api/admin/analytics)."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

_TEST_JWT_SECRET = "test-jwt-secret-key-minimum-32-bytes"


def _iso_offset(*, days: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


def _register_and_login(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    *,
    email: str,
    is_admin: bool = False,
) -> tuple[dict[str, object], dict[str, str]]:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)
    if is_admin:
        monkeypatch.setenv("ADMIN_EMAILS", email)

    password = "StrongPassword123!"
    reg_response = client.post(
        "/api/auth/register",
        json={"name": email.split("@")[0], "email": email, "password": password},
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
    name: str = "Arena Show",
    category: str = "Concert",
    date_time: str | None = None,
    ticket_price: float = 100.00,
    available_seats: int = 50,
) -> dict[str, object]:
    response = client.post(
        "/api/events",
        json={
            "code": f"ANL-{uuid.uuid4().hex[:8].upper()}",
            "name": name,
            "venue": "Metro Dome",
            "category": category,
            "date_time": date_time or _iso_offset(days=10),
            "ticket_price": ticket_price,
            "available_seats": available_seats,
        },
        headers=admin_headers,
    )
    assert response.status_code == 201
    return response.json()


def test_admin_analytics_requires_admin_authorization(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Unauthenticated callers get 401 and non-admin callers get 403."""
    assert client.get("/api/admin/analytics").status_code == 401

    _register_and_login(client, monkeypatch, email="boss@example.com", is_admin=True)
    _, non_admin_headers = _register_and_login(
        client, monkeypatch, email="member@example.com", is_admin=False
    )
    assert client.get("/api/admin/analytics", headers=non_admin_headers).status_code == 403


def test_admin_analytics_returns_zeroed_empty_state_when_no_events_or_bookings_exist(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Analytics cleanly handles an empty database without errors or null aggregates."""
    _, admin_headers = _register_and_login(
        client, monkeypatch, email="admin-empty@example.com", is_admin=True
    )

    response = client.get("/api/admin/analytics", headers=admin_headers)
    assert response.status_code == 200

    data = response.json()
    assert data["summary"] == {
        "total_events": 0,
        "total_tickets_sold": 0,
        "total_confirmed_bookings": 0,
        "gross_booking_value": 0.0,
        "upcoming_events": 0,
        "available_ticket_inventory": 0,
    }
    assert data["time_series"] == []
    assert data["top_events"] == []
    assert data["low_inventory_events"] == []
    assert data["recent_bookings"] == []
    assert data["upcoming_events_overview"] == []


def test_admin_analytics_uses_booking_snapshots_and_excludes_cancelled_bookings(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Gross booking value uses stored booking price snapshots and excludes cancelled orders."""
    _, admin_headers = _register_and_login(
        client, monkeypatch, email="admin-snapshot@example.com", is_admin=True
    )
    _, buyer_a = _register_and_login(
        client, monkeypatch, email="buyer-a@example.com", is_admin=False
    )
    _, buyer_b = _register_and_login(
        client, monkeypatch, email="buyer-b@example.com", is_admin=False
    )

    upcoming_event = _create_event(
        client,
        admin_headers,
        name="Indie Fest",
        date_time=_iso_offset(days=12),
        ticket_price=50.00,
        available_seats=20,
    )
    past_event = _create_event(
        client,
        admin_headers,
        name="Past Gala",
        date_time=_iso_offset(days=-5),
        ticket_price=75.00,
        available_seats=10,
    )

    # Buyer A confirms 3 tickets at $50.00 => $150.00 snapshot.
    confirmed_resp = client.post(
        f"/api/events/{upcoming_event['id']}/book",
        json={"tickets": 3},
        headers=buyer_a,
    )
    assert confirmed_resp.status_code == 201

    # Buyer B books 4 tickets then cancels => must be excluded from active metrics & inventory intact.
    cancelled_resp = client.post(
        f"/api/events/{upcoming_event['id']}/book",
        json={"tickets": 4},
        headers=buyer_b,
    )
    assert cancelled_resp.status_code == 201
    booking_to_cancel = cancelled_resp.json()["id"]
    assert client.post(f"/api/bookings/{booking_to_cancel}/cancel", headers=buyer_b).status_code == 200

    # Raising event price later must NOT change historical Gross Booking Value ($150.00).
    update_resp = client.put(
        f"/api/events/{upcoming_event['id']}",
        json={
            "code": upcoming_event["code"],
            "name": upcoming_event["name"],
            "venue": upcoming_event["venue"],
            "category": upcoming_event["category"],
            "date_time": upcoming_event["date_time"],
            "ticket_price": 120.00,
            "available_seats": 17,
        },
        headers=admin_headers,
    )
    assert update_resp.status_code == 200

    response = client.get("/api/admin/analytics", headers=admin_headers)
    assert response.status_code == 200
    summary = response.json()["summary"]

    assert summary["total_events"] == 2
    assert summary["upcoming_events"] == 1
    assert summary["total_tickets_sold"] == 3
    assert summary["total_confirmed_bookings"] == 1
    assert summary["gross_booking_value"] == pytest.approx(150.0)
    # Inventory sums available seats for upcoming events (17; past event's 10 seats excluded).
    assert summary["available_ticket_inventory"] == 17
    assert past_event["id"] not in [
        item["event_id"] for item in response.json()["upcoming_events_overview"]
    ]


def test_admin_analytics_time_series_buckets_daily_weekly_and_monthly_and_validates_dates(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Time-series aggregates confirmed bookings into daily, weekly, and monthly UTC buckets."""
    _, admin_headers = _register_and_login(
        client, monkeypatch, email="admin-series@example.com", is_admin=True
    )
    _, buyer_headers = _register_and_login(
        client, monkeypatch, email="buyer-series@example.com", is_admin=False
    )

    event = _create_event(
        client,
        admin_headers,
        name="Time Series Tour",
        ticket_price=40.00,
        available_seats=100,
    )

    booking_timestamps = [
        ("2026-10-05T10:00:00+00:00", 2),  # Monday, Week 2026-10-05, Month 2026-10
        ("2026-10-07T15:00:00+00:00", 3),  # Wednesday, same week & month
        ("2026-10-14T12:00:00+00:00", 1),  # Next week, same month 2026-10
        ("2026-11-02T09:30:00+00:00", 4),  # Month 2026-11
    ]
    for ts, tickets in booking_timestamps:
        resp = client.post(
            f"/api/events/{event['id']}/book",
            json={"tickets": tickets},
            headers=buyer_headers,
        )
        assert resp.status_code == 201
        db_session.execute(
            text("UPDATE bookings SET created_at = :ts WHERE id = :booking_id"),
            {"ts": datetime.fromisoformat(ts), "booking_id": resp.json()["id"]},
        )
    db_session.flush()

    daily = client.get("/api/admin/analytics?period=daily", headers=admin_headers).json()
    assert [(p["tickets_sold"], p["confirmed_bookings"], p["gross_booking_value"]) for p in daily["time_series"]] == [
        (2, 1, 80.0),
        (3, 1, 120.0),
        (1, 1, 40.0),
        (4, 1, 160.0),
    ]
    assert [p["bucket"] for p in daily["time_series"]] == [
        "2026-10-05",
        "2026-10-07",
        "2026-10-14",
        "2026-11-02",
    ]

    weekly = client.get("/api/admin/analytics?period=weekly", headers=admin_headers).json()
    assert [(p["tickets_sold"], p["confirmed_bookings"], p["gross_booking_value"]) for p in weekly["time_series"]] == [
        (5, 2, 200.0),
        (1, 1, 40.0),
        (4, 1, 160.0),
    ]

    monthly = client.get("/api/admin/analytics?period=monthly", headers=admin_headers).json()
    assert [(p["bucket"], p["tickets_sold"], p["gross_booking_value"]) for p in monthly["time_series"]] == [
        ("2026-10", 6, 240.0),
        ("2026-11", 4, 160.0),
    ]

    filtered = client.get(
        "/api/admin/analytics?period=daily&start_date=2026-10-06&end_date=2026-10-20",
        headers=admin_headers,
    ).json()
    assert [p["bucket"] for p in filtered["time_series"]] == ["2026-10-07", "2026-10-14"]
    assert filtered["summary"]["total_tickets_sold"] == 4
    assert filtered["summary"]["total_confirmed_bookings"] == 2
    assert filtered["summary"]["gross_booking_value"] == pytest.approx(160.0)

    # Validation checks
    assert (
        client.get("/api/admin/analytics?period=yearly", headers=admin_headers).status_code == 422
    )
    assert (
        client.get(
            "/api/admin/analytics?start_date=2026-11-10&end_date=2026-11-01",
            headers=admin_headers,
        ).status_code
        == 422
    )
    assert (
        client.get("/api/admin/analytics?start_date=not-a-date", headers=admin_headers).status_code
        == 422
    )


def test_admin_analytics_returns_top_events_low_inventory_and_recent_bookings(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Analytics insights rank top events, surface low-inventory upcoming events, and show recent bookings."""
    _, admin_headers = _register_and_login(
        client, monkeypatch, email="admin-insights@example.com", is_admin=True
    )
    _, buyer_headers = _register_and_login(
        client, monkeypatch, email="fan-insights@example.com", is_admin=False
    )

    low_event = _create_event(
        client,
        admin_headers,
        name="Club Acoustic",
        ticket_price=30.00,
        available_seats=6,
    )
    popular_event = _create_event(
        client,
        admin_headers,
        name="Stadium Finale",
        ticket_price=60.00,
        available_seats=80,
    )
    past_low_event = _create_event(
        client,
        admin_headers,
        name="Old Low Seat Show",
        date_time=_iso_offset(days=-2),
        ticket_price=25.00,
        available_seats=2,
    )

    assert (
        client.post(
            f"/api/events/{low_event['id']}/book",
            json={"tickets": 2},
            headers=buyer_headers,
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/events/{popular_event['id']}/book",
            json={"tickets": 5},
            headers=buyer_headers,
        ).status_code
        == 201
    )

    data = client.get("/api/admin/analytics", headers=admin_headers).json()

    # Multi-event summary verification
    assert data["summary"]["total_tickets_sold"] == 7
    assert data["summary"]["total_confirmed_bookings"] == 2
    assert data["summary"]["gross_booking_value"] == pytest.approx(360.0)

    # Top events ranked descending by confirmed tickets sold
    assert len(data["top_events"]) >= 2
    assert data["top_events"][0]["event_id"] == popular_event["id"]
    assert data["top_events"][0]["tickets_sold"] == 5
    assert data["top_events"][0]["gross_booking_value"] == pytest.approx(300.0)
    assert data["top_events"][1]["event_id"] == low_event["id"]
    assert data["top_events"][1]["tickets_sold"] == 2

    # Low inventory includes only upcoming events with low remaining seats (4 remaining)
    low_ids = [item["event_id"] for item in data["low_inventory_events"]]
    assert low_event["id"] in low_ids
    assert past_low_event["id"] not in low_ids
    assert data["low_inventory_events"][0]["available_seats"] == 4

    # Recent bookings include user & event metadata
    assert len(data["recent_bookings"]) == 2
    latest = data["recent_bookings"][0]
    assert latest["user_email"] == "fan-insights@example.com"
    assert latest["event_id"] in {low_event["id"], popular_event["id"]}
    assert latest["status"] == "confirmed"
    assert "total_price" in latest

    # Upcoming events overview omits past events
    overview_ids = [item["event_id"] for item in data["upcoming_events_overview"]]
    assert set(overview_ids) == {low_event["id"], popular_event["id"]}
