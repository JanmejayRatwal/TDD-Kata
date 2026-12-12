"""Integration tests for protected Event Search and Filtering (GET /api/events/search)."""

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
        # Designate admin via ADMIN_EMAILS while reusing standard auth/JWT.
        monkeypatch.setenv("ADMIN_EMAILS", email)

    password = "StrongPassword123!"
    reg_response = client.post(
        "/api/auth/register",
        json={"name": "Search User", "email": email, "password": password},
    )
    assert reg_response.status_code == 201

    login_response = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login_response.status_code == 200
    return {"Authorization": f"Bearer {login_response.json()['access_token']}"}


def _seed_sample_events(
    client: TestClient,
    admin_headers: dict[str, str],
    now: datetime,
) -> dict[str, dict[str, object]]:
    """Create a realistic set of past and upcoming events for search tests."""
    definitions = [
        (
            "past_concert",
            {
                "code": "PAST-ROCK-2025",
                "name": "Past Rock Concert",
                "venue": "Madison Square Garden",
                "category": "Concert",
                "date_time": (now - timedelta(days=3)).isoformat(),
                "ticket_price": 50.00,
                "available_seats": 100,
            },
        ),
        (
            "tech_summit",
            {
                "code": "TECH-SUMMIT-2027",
                "name": "Global Tech Summit",
                "venue": "Grand Convention Center",
                "category": "Conference",
                "date_time": (now + timedelta(days=5)).isoformat(),
                "ticket_price": 25.00,
                "available_seats": 200,
            },
        ),
        (
            "indie_concert",
            {
                "code": "INDIE-NIGHT-2027",
                "name": "Midnight Indie Concert",
                "venue": "Madison Square Garden",
                "category": "Concert",
                "date_time": (now + timedelta(days=15)).isoformat(),
                "ticket_price": 50.00,
                "available_seats": 150,
            },
        ),
        (
            "jazz_gala",
            {
                "code": "JAZZ-GALA-2027",
                "name": "Symphony Jazz Gala",
                "venue": "Royal Opera Hall",
                "category": "Concert",
                "date_time": (now + timedelta(days=25)).isoformat(),
                "ticket_price": 120.00,
                "available_seats": 80,
            },
        ),
    ]

    seeded: dict[str, dict[str, object]] = {}
    for key, payload in definitions:
        response = client.post("/api/events", json=payload, headers=admin_headers)
        assert response.status_code == 201
        seeded[key] = response.json()
    return seeded


def test_search_events_requires_authentication(
    client: TestClient,
    db_session: Session,
) -> None:
    try:
        response = client.get("/api/events/search")
        assert response.status_code == 401
    finally:
        db_session.rollback()


@pytest.mark.parametrize("name_query", ["Tech", "summit", "SUMMIT"])
def test_search_events_by_name_supports_partial_and_case_insensitive_matches(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    name_query: str,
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
        seeded = _seed_sample_events(client, admin_headers, now)

        response = client.get(
            "/api/events/search",
            params={"name": name_query},
            headers=member_headers,
        )
        assert response.status_code == 200
        results = response.json()
        assert [event["id"] for event in results] == [seeded["tech_summit"]["id"]]
    finally:
        db_session.rollback()


@pytest.mark.parametrize("venue_query", ["Madison", "garden", "SQUARE"])
def test_search_events_by_venue_supports_partial_and_case_insensitive_matches(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    venue_query: str,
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
        seeded = _seed_sample_events(client, admin_headers, now)

        response = client.get(
            "/api/events/search",
            params={"venue": venue_query},
            headers=member_headers,
        )
        assert response.status_code == 200
        results = response.json()
        # past_concert shares the same venue and must be excluded.
        assert [event["id"] for event in results] == [seeded["indie_concert"]["id"]]
    finally:
        db_session.rollback()


@pytest.mark.parametrize("category_query", ["Concert", "concert", "CONCERT"])
def test_search_events_by_category_filters_matching_upcoming_events(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    category_query: str,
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
        seeded = _seed_sample_events(client, admin_headers, now)

        response = client.get(
            "/api/events/search",
            params={"category": category_query},
            headers=member_headers,
        )
        assert response.status_code == 200
        returned_ids = {event["id"] for event in response.json()}
        assert returned_ids == {
            seeded["indie_concert"]["id"],
            seeded["jazz_gala"]["id"],
        }
    finally:
        db_session.rollback()


def test_search_events_by_start_date_excludes_earlier_and_past_events(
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
        seeded = _seed_sample_events(client, admin_headers, now)

        response = client.get(
            "/api/events/search",
            params={"start_date": (now + timedelta(days=10)).isoformat()},
            headers=member_headers,
        )
        assert response.status_code == 200
        returned_ids = {event["id"] for event in response.json()}
        assert returned_ids == {
            seeded["indie_concert"]["id"],
            seeded["jazz_gala"]["id"],
        }
    finally:
        db_session.rollback()


def test_search_events_by_end_date_excludes_later_and_past_events(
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
        seeded = _seed_sample_events(client, admin_headers, now)

        response = client.get(
            "/api/events/search",
            params={"end_date": (now + timedelta(days=10)).isoformat()},
            headers=member_headers,
        )
        assert response.status_code == 200
        returned_ids = {event["id"] for event in response.json()}
        assert returned_ids == {seeded["tech_summit"]["id"]}
    finally:
        db_session.rollback()


def test_search_events_by_min_price_filters_events(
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
        seeded = _seed_sample_events(client, admin_headers, now)

        response = client.get(
            "/api/events/search",
            params={"min_price": "50"},
            headers=member_headers,
        )
        assert response.status_code == 200
        returned_ids = {event["id"] for event in response.json()}
        assert returned_ids == {
            seeded["indie_concert"]["id"],
            seeded["jazz_gala"]["id"],
        }
    finally:
        db_session.rollback()


def test_search_events_by_max_price_filters_events(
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
        seeded = _seed_sample_events(client, admin_headers, now)

        response = client.get(
            "/api/events/search",
            params={"max_price": "50"},
            headers=member_headers,
        )
        assert response.status_code == 200
        returned_ids = {event["id"] for event in response.json()}
        assert returned_ids == {
            seeded["tech_summit"]["id"],
            seeded["indie_concert"]["id"],
        }
    finally:
        db_session.rollback()


def test_search_events_combines_multiple_filters(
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
        seeded = _seed_sample_events(client, admin_headers, now)

        response = client.get(
            "/api/events/search",
            params={
                "name": "indie",
                "venue": "madison",
                "category": "concert",
                "start_date": (now + timedelta(days=10)).isoformat(),
                "end_date": (now + timedelta(days=20)).isoformat(),
                "min_price": "40",
                "max_price": "60",
            },
            headers=member_headers,
        )
        assert response.status_code == 200
        results = response.json()
        assert [event["id"] for event in results] == [seeded["indie_concert"]["id"]]
    finally:
        db_session.rollback()


def test_search_events_returns_empty_list_when_no_events_match(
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
        _seed_sample_events(client, admin_headers, now)

        response = client.get(
            "/api/events/search",
            params={"name": "NoSuchEventTitle"},
            headers=member_headers,
        )
        assert response.status_code == 200
        assert response.json() == []
    finally:
        db_session.rollback()


def test_search_events_excludes_past_events_even_when_start_date_is_in_past(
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
        seeded = _seed_sample_events(client, admin_headers, now)

        # Even if caller passes start_date before a past event, search must enforce
        # upcoming-only visibility consistent with GET /api/events.
        response = client.get(
            "/api/events/search",
            params={
                "venue": "Madison",
                "start_date": (now - timedelta(days=10)).isoformat(),
            },
            headers=member_headers,
        )
        assert response.status_code == 200
        returned_ids = {event["id"] for event in response.json()}
        assert seeded["indie_concert"]["id"] in returned_ids
        assert seeded["past_concert"]["id"] not in returned_ids
    finally:
        db_session.rollback()


def test_search_events_returns_expected_event_fields(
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
        seeded = _seed_sample_events(client, admin_headers, now)
        expected = seeded["jazz_gala"]

        response = client.get(
            "/api/events/search",
            params={"name": "Symphony Jazz"},
            headers=member_headers,
        )
        assert response.status_code == 200
        results = response.json()
        assert len(results) == 1

        event = results[0]
        assert set(event.keys()) == {
            "id",
            "code",
            "name",
            "venue",
            "category",
            "date_time",
            "ticket_price",
            "available_seats",
        }
        assert event["id"] == expected["id"]
        assert event["code"] == "JAZZ-GALA-2027"
        assert event["name"] == "Symphony Jazz Gala"
        assert event["venue"] == "Royal Opera Hall"
        assert event["category"] == "Concert"
        assert float(event["ticket_price"]) == pytest.approx(120.00)
        assert event["available_seats"] == 80
    finally:
        db_session.rollback()


@pytest.mark.parametrize(
    "params",
    [
        {
            "start_date": "2027-08-20T00:00:00Z",
            "end_date": "2027-08-10T00:00:00Z",
        },
        {"start_date": "not-a-date"},
        {"end_date": "invalid-datetime"},
    ],
)
def test_search_events_rejects_invalid_date_ranges_and_formats(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    params: dict[str, str],
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        member_headers = _register_and_login(
            client, monkeypatch, email="member@example.com", is_admin=False
        )
        response = client.get(
            "/api/events/search",
            params=params,
            headers=member_headers,
        )
        assert response.status_code == 422
    finally:
        db_session.rollback()


@pytest.mark.parametrize(
    "params",
    [
        {"min_price": "100", "max_price": "50"},
        {"min_price": "-1"},
        {"max_price": "-10"},
    ],
)
def test_search_events_rejects_invalid_price_ranges_and_negative_prices(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    params: dict[str, str],
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        member_headers = _register_and_login(
            client, monkeypatch, email="member@example.com", is_admin=False
        )
        response = client.get(
            "/api/events/search",
            params=params,
            headers=member_headers,
        )
        assert response.status_code == 422
    finally:
        db_session.rollback()
