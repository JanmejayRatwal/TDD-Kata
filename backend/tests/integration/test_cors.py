"""Integration tests for FastAPI CORS and preflight behaviour."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

FRONTEND_ORIGIN = "http://localhost:5173"
UNTRUSTED_ORIGIN = "https://untrusted.example.com"


def _parse_header_tokens(header_value: str | None) -> set[str]:
    if not header_value:
        return set()
    return {token.strip().lower() for token in header_value.split(",") if token.strip()}


def test_actual_request_from_frontend_origin_receives_cors_header(
    client: TestClient,
) -> None:
    response = client.get(
        "/openapi.json",
        headers={"Origin": FRONTEND_ORIGIN},
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == FRONTEND_ORIGIN


def test_preflight_options_register_succeeds_for_frontend_origin(
    client: TestClient,
) -> None:
    response = client.options(
        "/api/auth/register",
        headers={
            "Origin": FRONTEND_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type",
        },
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == FRONTEND_ORIGIN


@pytest.mark.parametrize("method", ["GET", "POST", "PUT", "DELETE"])
def test_preflight_allows_required_http_methods(
    client: TestClient,
    method: str,
) -> None:
    response = client.options(
        "/api/auth/register",
        headers={
            "Origin": FRONTEND_ORIGIN,
            "Access-Control-Request-Method": method,
        },
    )

    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == FRONTEND_ORIGIN
    allowed_methods = {
        token.upper()
        for token in _parse_header_tokens(response.headers.get("access-control-allow-methods"))
    }
    assert {"GET", "POST", "PUT", "DELETE"}.issubset(allowed_methods)


def test_preflight_allows_content_type_and_authorization_headers(
    client: TestClient,
) -> None:
    response = client.options(
        "/api/auth/register",
        headers={
            "Origin": FRONTEND_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type, Authorization",
        },
    )

    assert response.status_code == 200
    allowed_headers = _parse_header_tokens(
        response.headers.get("access-control-allow-headers")
    )
    assert {"content-type", "authorization"}.issubset(allowed_headers)


def test_untrusted_origin_is_rejected_on_preflight_and_omitted_on_actual_request(
    client: TestClient,
) -> None:
    preflight_response = client.options(
        "/api/auth/register",
        headers={
            "Origin": UNTRUSTED_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type, Authorization",
        },
    )

    assert preflight_response.status_code == 400
    assert "access-control-allow-origin" not in preflight_response.headers

    actual_response = client.get(
        "/openapi.json",
        headers={"Origin": UNTRUSTED_ORIGIN},
    )

    assert actual_response.status_code == 200
    assert "access-control-allow-origin" not in actual_response.headers


def test_non_cors_request_without_origin_is_unaffected(client: TestClient) -> None:
    response = client.get("/openapi.json")

    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers


def test_register_endpoint_with_frontend_origin_preserves_existing_api_behaviour(
    client: TestClient,
    db_session: Session,
) -> None:
    payload = {
        "name": "CORS Test User",
        "email": "cors.user@example.com",
        "password": "StrongPassword123!",
    }

    response = client.post(
        "/api/auth/register",
        json=payload,
        headers={"Origin": FRONTEND_ORIGIN},
    )

    assert response.status_code == 201
    assert response.headers.get("access-control-allow-origin") == FRONTEND_ORIGIN

    data = response.json()
    assert data["name"] == payload["name"]
    assert data["email"] == payload["email"]
    assert "password" not in data
    assert "hashed_password" not in data

    persisted = (
        db_session.execute(
            text("SELECT email FROM users WHERE email = :email"),
            {"email": payload["email"]},
        )
        .scalar_one_or_none()
    )
    assert persisted == payload["email"]
