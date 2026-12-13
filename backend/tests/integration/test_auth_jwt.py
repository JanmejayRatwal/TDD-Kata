"""Integration tests for HS256 JWT generation, claims, signature, and expiry."""

import base64
import hashlib
import hmac
import json
import time
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

_TEST_JWT_SECRET = "test-jwt-secret-key-minimum-32-bytes"


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    padding = "=" * (-len(segment) % 4)
    return base64.urlsafe_b64decode(segment + padding)


def _verify_hs256_jwt(
    token: str,
    secret: str,
    *,
    current_time: float | None = None,
) -> dict[str, object]:
    """Validate an HS256 JWT structure, signature, and exp claim."""
    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("Invalid JWT structure.")

    header = json.loads(_b64url_decode(parts[0]).decode("utf-8"))
    if header.get("alg") != "HS256":
        raise ValueError("Unexpected JWT signing algorithm.")

    signing_input = f"{parts[0]}.{parts[1]}"
    expected_signature = hmac.new(
        secret.encode("utf-8"),
        signing_input.encode("ascii"),
        hashlib.sha256,
    ).digest()
    actual_signature = _b64url_decode(parts[2])
    if not hmac.compare_digest(actual_signature, expected_signature):
        raise ValueError("Invalid token signature.")

    claims = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
    exp = claims.get("exp")
    if not isinstance(exp, (int, float)):
        raise ValueError("Missing numeric expiration claim.")

    now = time.time() if current_time is None else current_time
    if now >= exp:
        raise ValueError("Token has expired.")

    return claims


def _register_and_login(
    client: TestClient,
    email: str = "alice@example.com",
    password: str = "StrongPassword123!",
) -> tuple[dict[str, object], str]:
    register_response = client.post(
        "/api/auth/register",
        json={"name": "Alice Johnson", "email": email, "password": password},
    )
    assert register_response.status_code == 201

    login_response = client.post(
        "/api/auth/login",
        json={"email": email, "password": password},
    )
    assert login_response.status_code == 200
    token = login_response.json()["access_token"]
    return register_response.json(), token


def test_login_generates_valid_hs256_jwt_with_user_identity_and_expiration(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        registered_user, token = _register_and_login(client)
        claims = _verify_hs256_jwt(token, _TEST_JWT_SECRET)

        assert claims.get("sub") == str(registered_user["id"])
        assert str(uuid.UUID(str(claims["sub"]))) == str(registered_user["id"])
        assert isinstance(claims.get("exp"), (int, float))
        assert claims["exp"] > time.time()
    finally:
        db_session.rollback()


def test_login_jwt_rejects_invalid_signature_and_tampered_payload(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        _, token = _register_and_login(client)

        with pytest.raises(ValueError, match="signature"):
            _verify_hs256_jwt(token, "wrong-signing-secret-key-minimum-32-bytes")

        header_b64, payload_b64, sig_b64 = token.split(".")
        tampered_payload = _b64url_encode(
            json.dumps({"sub": str(uuid.uuid4()), "exp": int(time.time()) + 3600}).encode("utf-8")
        )
        tampered_token = f"{header_b64}.{tampered_payload}.{sig_b64}"

        with pytest.raises(ValueError, match="signature"):
            _verify_hs256_jwt(tampered_token, _TEST_JWT_SECRET)
    finally:
        db_session.rollback()


def test_login_jwt_rejects_expired_token(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)

    try:
        _, token = _register_and_login(client)
        claims = _verify_hs256_jwt(token, _TEST_JWT_SECRET)

        # Confirm the issued token becomes invalid once current time passes exp.
        with pytest.raises(ValueError, match="expired"):
            _verify_hs256_jwt(
                token,
                _TEST_JWT_SECRET,
                current_time=float(claims["exp"]) + 1.0,
            )
    finally:
        db_session.rollback()


def test_login_jwt_sets_is_admin_claim_from_admin_emails(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)
    monkeypatch.setenv("ADMIN_EMAILS", "Admin@Example.com, ops@example.com")

    try:
        _, admin_token = _register_and_login(client, email="admin@example.com")
        admin_claims = _verify_hs256_jwt(admin_token, _TEST_JWT_SECRET)
        assert admin_claims.get("is_admin") is True

        _, user_token = _register_and_login(client, email="normal.user@example.com")
        user_claims = _verify_hs256_jwt(user_token, _TEST_JWT_SECRET)
        assert user_claims.get("is_admin") is False
    finally:
        db_session.rollback()


def test_client_supplied_is_admin_cannot_grant_admin_jwt_or_privileges(
    client: TestClient,
    db_session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("JWT_SECRET_KEY", _TEST_JWT_SECRET)
    monkeypatch.setenv("ADMIN_EMAILS", "real.admin@example.com")

    try:
        register_response = client.post(
            "/api/auth/register",
            json={
                "name": "Normal User",
                "email": "attacker@example.com",
                "password": "StrongPassword123!",
                "is_admin": True,
                "role": "admin",
            },
        )
        assert register_response.status_code == 201

        login_response = client.post(
            "/api/auth/login",
            json={
                "email": "attacker@example.com",
                "password": "StrongPassword123!",
                "is_admin": True,
                "role": "admin",
            },
        )
        assert login_response.status_code == 200
        token = login_response.json()["access_token"]
        claims = _verify_hs256_jwt(token, _TEST_JWT_SECRET)
        assert claims.get("is_admin") is False

        # Even if a client crafts a token with is_admin=True signed with the secret,
        # require_admin still enforces ADMIN_EMAILS against the DB user's email.
        from app.security import create_access_token
        import uuid

        forged_claims_token = create_access_token(
            uuid.UUID(str(claims["sub"])),
            is_admin=True,
        )
        create_event_response = client.post(
            "/api/events",
            headers={"Authorization": f"Bearer {forged_claims_token}"},
            json={
                "code": "FORGE-1",
                "name": "Forged Admin Event",
                "venue": "Main Hall",
                "category": "Tech",
                "date_time": "2027-06-15T18:30:00Z",
                "ticket_price": 10.0,
                "available_seats": 10,
            },
        )
        assert create_event_response.status_code == 403
    finally:
        db_session.rollback()
