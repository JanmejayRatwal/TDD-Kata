"""Integration tests for individual event details, description, and media URL support."""

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

_TEST_JWT_SECRET = "test-jwt-secret-key-minimum-32-bytes"


def _future_iso(days: int = 10) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()


def _past_iso(days: int = 2) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()


def _register_and_login(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    *,
    email: str,
    is_admin: bool = False,
) -> dict[str, str]:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)
    if is_admin:
        monkeypatch.setenv("ADMIN_EMAILS", email)

    password = "StrongPassword123!"
    reg_response = client.post(
        "/api/auth/register",
        json={"name": "Event Media User", "email": email, "password": password},
    )
    assert reg_response.status_code == 201

    login_response = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login_response.status_code == 200
    return {"Authorization": f"Bearer {login_response.json()['access_token']}"}


def _event_payload(**overrides: object) -> dict[str, object]:
    payload: dict[str, object] = {
        "code": f"MEDIA-{uuid.uuid4().hex[:8].upper()}",
        "name": "Symphony Under The Stars",
        "venue": "Grand Amphitheatre",
        "category": "Music",
        "date_time": _future_iso(14),
        "ticket_price": 85.00,
        "available_seats": 120,
    }
    payload.update(overrides)
    return payload


def test_admin_can_create_event_with_description_and_image_url(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Admins can attach rich description and validated image_url when creating events."""
    admin_headers = _register_and_login(
        client, monkeypatch, email="admin-media-create@example.com", is_admin=True
    )
    payload = _event_payload(
        description="An open-air orchestral performance featuring film scores.",
        image_url="https://cdn.example.com/posters/symphony.jpg",
    )

    response = client.post("/api/events", json=payload, headers=admin_headers)
    assert response.status_code == 201

    body = response.json()
    assert body["code"] == payload["code"]
    assert body["name"] == payload["name"]
    assert body["description"] == payload["description"]
    assert body["image_url"] == payload["image_url"]

    row = db_session.execute(
        text("SELECT description, image_url FROM events WHERE id = :event_id"),
        {"event_id": body["id"]},
    ).mappings().one()
    assert row["description"] == payload["description"]
    assert row["image_url"] == payload["image_url"]


def test_event_creation_and_listing_remain_compatible_without_description_or_image(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Omitting description and image_url succeeds and serializes null fields cleanly."""
    admin_headers = _register_and_login(
        client, monkeypatch, email="admin-media-omit@example.com", is_admin=True
    )
    payload = _event_payload()

    create_resp = client.post("/api/events", json=payload, headers=admin_headers)
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["description"] is None
    assert created["image_url"] is None

    list_resp = client.get("/api/events", headers=admin_headers)
    assert list_resp.status_code == 200
    matching = [item for item in list_resp.json() if item["id"] == created["id"]]
    assert len(matching) == 1
    assert matching[0]["description"] is None
    assert matching[0]["image_url"] is None


def test_admin_can_update_and_clear_event_description_and_image_url(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """PUT /api/events/{id} can populate and subsequently clear description and image_url."""
    admin_headers = _register_and_login(
        client, monkeypatch, email="admin-media-update@example.com", is_admin=True
    )
    base_payload = _event_payload(
        description="Initial program notes.",
        image_url="https://cdn.example.com/posters/initial.png",
    )
    created = client.post("/api/events", json=base_payload, headers=admin_headers).json()

    updated_payload = {
        **base_payload,
        "description": "Updated two-hour live headline showcase.",
        "image_url": "https://cdn.example.com/posters/updated.webp",
    }
    update_resp = client.put(
        f"/api/events/{created['id']}",
        json=updated_payload,
        headers=admin_headers,
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["description"] == updated_payload["description"]
    assert update_resp.json()["image_url"] == updated_payload["image_url"]

    cleared_payload = {
        **updated_payload,
        "description": None,
        "image_url": None,
    }
    clear_resp = client.put(
        f"/api/events/{created['id']}",
        json=cleared_payload,
        headers=admin_headers,
    )
    assert clear_resp.status_code == 200
    assert clear_resp.json()["description"] is None
    assert clear_resp.json()["image_url"] is None

    db_session.expire_all()
    row = db_session.execute(
        text("SELECT description, image_url FROM events WHERE id = :event_id"),
        {"event_id": created["id"]},
    ).mappings().one()
    assert row["description"] is None
    assert row["image_url"] is None


@pytest.mark.parametrize(
    "bad_url",
    [
        "not-a-valid-url",
        "ftp://cdn.example.com/poster.jpg",
        "javascript:alert(1)",
    ],
)
def test_invalid_image_url_is_rejected_with_422_on_create_and_update(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    bad_url: str,
) -> None:
    """Only valid HTTP/HTTPS URLs are permitted for event poster artwork."""
    admin_headers = _register_and_login(
        client, monkeypatch, email="admin-media-badurl@example.com", is_admin=True
    )

    create_resp = client.post(
        "/api/events",
        json=_event_payload(image_url=bad_url),
        headers=admin_headers,
    )
    assert create_resp.status_code == 422

    valid_payload = _event_payload()
    valid_created = client.post("/api/events", json=valid_payload, headers=admin_headers).json()
    update_resp = client.put(
        f"/api/events/{valid_created['id']}",
        json={**valid_payload, "image_url": bad_url},
        headers=admin_headers,
    )
    assert update_resp.status_code == 422


def test_authenticated_user_can_retrieve_event_details_by_id_including_past_events(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """GET /api/events/{id} returns full details and media fields for upcoming and past events."""
    admin_headers = _register_and_login(
        client, monkeypatch, email="admin-details-owner@example.com", is_admin=True
    )
    customer_headers = _register_and_login(
        client, monkeypatch, email="customer-details@example.com", is_admin=False
    )

    upcoming_payload = _event_payload(
        description="Immersive acoustic night with curated stage lighting.",
        image_url="https://cdn.example.com/posters/acoustic.jpg",
    )
    past_payload = _event_payload(
        date_time=_past_iso(3),
        description=None,
        image_url=None,
    )

    upcoming = client.post("/api/events", json=upcoming_payload, headers=admin_headers).json()
    past = client.post("/api/events", json=past_payload, headers=admin_headers).json()

    upcoming_resp = client.get(f"/api/events/{upcoming['id']}", headers=customer_headers)
    assert upcoming_resp.status_code == 200
    assert upcoming_resp.json() == upcoming

    past_resp = client.get(f"/api/events/{past['id']}", headers=customer_headers)
    assert past_resp.status_code == 200
    assert past_resp.json()["id"] == past["id"]
    assert past_resp.json()["description"] is None
    assert past_resp.json()["image_url"] is None


def test_get_event_by_id_enforces_authentication_and_handles_missing_or_invalid_ids(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Event details endpoint requires auth (401) and distinguishes missing UUID (404) vs invalid UUID (422)."""
    unauth_resp = client.get(f"/api/events/{uuid.uuid4()}")
    assert unauth_resp.status_code == 401

    user_headers = _register_and_login(
        client, monkeypatch, email="customer-notfound@example.com", is_admin=False
    )

    missing_resp = client.get(f"/api/events/{uuid.uuid4()}", headers=user_headers)
    assert missing_resp.status_code == 404

    invalid_resp = client.get("/api/events/not-a-uuid", headers=user_headers)
    assert invalid_resp.status_code == 422
