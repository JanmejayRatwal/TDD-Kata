"""Integration tests for admin event creation, updates, and deletion."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.main import app

_TEST_JWT_SECRET = "test-jwt-secret-key-minimum-32-bytes"


def _future_iso(days: int = 14) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


def _create_admin_headers(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    email: str = "admin@example.com",
) -> dict[str, str]:
    # Designate admin identity via ADMIN_EMAILS while reusing the standard
    # /api/auth/register and /api/auth/login JWT flow (no User schema change).
    monkeypatch.setenv("ADMIN_EMAILS", email)
    password = "AdminPassword123!"
    reg_response = client.post(
        "/api/auth/register",
        json={"name": "Event Admin", "email": email, "password": password},
    )
    assert reg_response.status_code == 201

    login_response = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login_response.status_code == 200
    token = login_response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _sample_event_payload(
    *,
    code: str = "TECH-CONF-2027",
    name: str = "Tech Conference 2027",
    venue: str = "Main Auditorium",
    category: str = "Conference",
    date_time: str | None = None,
    ticket_price: float = 49.99,
    available_seats: int = 100,
) -> dict[str, object]:
    return {
        "code": code,
        "name": name,
        "venue": venue,
        "category": category,
        "date_time": date_time or _future_iso(14),
        "ticket_price": ticket_price,
        "available_seats": available_seats,
    }


def test_admin_can_create_event_with_valid_details(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)
    payload = _sample_event_payload()

    try:
        headers = _create_admin_headers(client, monkeypatch)
        response = client.post("/api/events", json=payload, headers=headers)

        assert response.status_code == 201
        data = response.json()
        assert data["id"] is not None
        assert str(uuid.UUID(str(data["id"]))) == str(data["id"])
        assert data["code"] == payload["code"]
        assert data["name"] == payload["name"]
        assert data["venue"] == payload["venue"]
        assert data["category"] == payload["category"]
        assert "date_time" in data
        assert float(data["ticket_price"]) == pytest.approx(49.99)
        assert data["available_seats"] == payload["available_seats"]
    finally:
        db_session.rollback()


@pytest.mark.parametrize(
    "missing_field",
    [
        "code",
        "name",
        "venue",
        "category",
        "date_time",
        "ticket_price",
        "available_seats",
    ],
)
def test_create_event_rejects_missing_required_fields(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    missing_field: str,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)
    payload = _sample_event_payload()
    payload.pop(missing_field)

    try:
        headers = _create_admin_headers(client, monkeypatch)
        response = client.post("/api/events", json=payload, headers=headers)

        assert response.status_code == 422
    finally:
        db_session.rollback()


@pytest.mark.parametrize(
    "invalid_overrides",
    [
        {"code": ""},
        {"name": ""},
        {"venue": ""},
        {"category": ""},
        {"date_time": "not-a-datetime"},
        {"ticket_price": -1},
        {"available_seats": -1},
    ],
)
def test_create_event_rejects_invalid_event_data(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    invalid_overrides: dict[str, object],
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)
    payload = _sample_event_payload()
    payload.update(invalid_overrides)

    try:
        headers = _create_admin_headers(client, monkeypatch)
        response = client.post("/api/events", json=payload, headers=headers)

        assert response.status_code == 422
    finally:
        db_session.rollback()


@pytest.mark.parametrize("duplicate_code", ["TECH-CONF-2027", "tech-conf-2027"])
def test_create_event_rejects_duplicate_event_code_with_conflict(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    duplicate_code: str,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        headers = _create_admin_headers(client, monkeypatch)
        # Use raise_server_exceptions=False so an unhandled IntegrityError surfaces
        # as HTTP 500 instead of terminating the request before asserting 409.
        with TestClient(app, raise_server_exceptions=False) as http_client:
            first_response = http_client.post(
                "/api/events",
                json=_sample_event_payload(code="TECH-CONF-2027"),
                headers=headers,
            )
            assert first_response.status_code == 201

            duplicate_response = http_client.post(
                "/api/events",
                json=_sample_event_payload(
                    code=duplicate_code,
                    name="Duplicate Code Event",
                ),
                headers=headers,
            )
            assert duplicate_response.status_code == 409
    finally:
        db_session.rollback()


def test_admin_can_update_event_details(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        headers = _create_admin_headers(client, monkeypatch)
        create_response = client.post(
            "/api/events",
            json=_sample_event_payload(),
            headers=headers,
        )
        assert create_response.status_code == 201
        event_id = create_response.json()["id"]

        update_payload = _sample_event_payload(
            code="TECH-CONF-2027",
            name="Updated Tech Conference",
            venue="Grand Hall",
            category="Technology",
            date_time=_future_iso(30),
            ticket_price=79.50,
            available_seats=150,
        )
        update_response = client.put(
            f"/api/events/{event_id}",
            json=update_payload,
            headers=headers,
        )

        assert update_response.status_code == 200
        updated_data = update_response.json()
        assert updated_data["id"] == event_id
        assert updated_data["code"] == "TECH-CONF-2027"
        assert updated_data["name"] == "Updated Tech Conference"
        assert updated_data["venue"] == "Grand Hall"
        assert updated_data["category"] == "Technology"
        assert float(updated_data["ticket_price"]) == pytest.approx(79.50)
        assert updated_data["available_seats"] == 150
    finally:
        db_session.rollback()


@pytest.mark.parametrize("duplicate_code", ["CONF-2027-A", "conf-2027-a"])
def test_update_event_rejects_duplicate_event_code_with_conflict(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    duplicate_code: str,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        headers = _create_admin_headers(client, monkeypatch)
        with TestClient(app, raise_server_exceptions=False) as http_client:
            event_a = http_client.post(
                "/api/events",
                json=_sample_event_payload(code="CONF-2027-A", name="Event A"),
                headers=headers,
            )
            assert event_a.status_code == 201

            event_b = http_client.post(
                "/api/events",
                json=_sample_event_payload(code="CONF-2027-B", name="Event B"),
                headers=headers,
            )
            assert event_b.status_code == 201
            event_b_id = event_b.json()["id"]

            conflict_response = http_client.put(
                f"/api/events/{event_b_id}",
                json=_sample_event_payload(code=duplicate_code, name="Event B Updated"),
                headers=headers,
            )
            assert conflict_response.status_code == 409

            list_response = http_client.get("/api/events", headers=headers)
            assert list_response.status_code == 200
            persisted_b = next(e for e in list_response.json() if e["id"] == event_b_id)
            assert persisted_b["code"] == "CONF-2027-B"
    finally:
        db_session.rollback()


def test_update_nonexistent_event_returns_not_found(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        headers = _create_admin_headers(client, monkeypatch)
        response = client.put(
            f"/api/events/{uuid.uuid4()}",
            json=_sample_event_payload(name="Ghost Event"),
            headers=headers,
        )
        assert response.status_code == 404
    finally:
        db_session.rollback()


@pytest.mark.parametrize(
    "invalid_overrides",
    [
        {"code": ""},
        {"name": ""},
        {"venue": ""},
        {"category": ""},
        {"date_time": "invalid-date"},
        {"ticket_price": -5},
        {"available_seats": -5},
    ],
)
def test_update_event_rejects_invalid_data(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
    invalid_overrides: dict[str, object],
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        headers = _create_admin_headers(client, monkeypatch)
        create_response = client.post(
            "/api/events",
            json=_sample_event_payload(),
            headers=headers,
        )
        assert create_response.status_code == 201
        event_id = create_response.json()["id"]

        update_payload = _sample_event_payload()
        update_payload.update(invalid_overrides)
        response = client.put(
            f"/api/events/{event_id}",
            json=update_payload,
            headers=headers,
        )
        assert response.status_code == 422
    finally:
        db_session.rollback()


def test_admin_can_delete_event(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        headers = _create_admin_headers(client, monkeypatch)
        create_response = client.post(
            "/api/events",
            json=_sample_event_payload(),
            headers=headers,
        )
        assert create_response.status_code == 201
        event_id = create_response.json()["id"]

        delete_response = client.delete(f"/api/events/{event_id}", headers=headers)
        assert delete_response.status_code == 204

        # Confirm the deleted event is gone on subsequent lookup/deletion.
        second_delete = client.delete(f"/api/events/{event_id}", headers=headers)
        assert second_delete.status_code == 404
    finally:
        db_session.rollback()


def test_delete_nonexistent_event_returns_not_found(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        headers = _create_admin_headers(client, monkeypatch)
        response = client.delete(f"/api/events/{uuid.uuid4()}", headers=headers)
        assert response.status_code == 404
    finally:
        db_session.rollback()
