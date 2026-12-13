"""Password hashing, password verification, and HS256 JWT helpers."""

import base64
import binascii
import hashlib
import hmac
import json
import os
import secrets
import time
import uuid
from functools import lru_cache

# Use Python's built-in scrypt KDF to avoid extra hashing dependencies while
# embedding parameters in the digest for verification.
_SALT_BYTES = 16
_SCRYPT_N = 16384
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_DKLEN = 32
_DEFAULT_ACCESS_TOKEN_EXPIRE_SECONDS = 1800


def hash_password(password: str) -> str:
    """Hash a plaintext password with a random salt as scrypt$N$r$p$salt$key."""
    salt = secrets.token_bytes(_SALT_BYTES)
    derived_key = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=_SCRYPT_DKLEN,
    )
    salt_b64 = base64.b64encode(salt).decode("ascii")
    key_b64 = base64.b64encode(derived_key).decode("ascii")
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${salt_b64}${key_b64}"


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against a stored scrypt digest in constant time."""
    try:
        algorithm, n_str, r_str, p_str, salt_b64, key_b64 = hashed_password.split("$")
        if algorithm != "scrypt":
            return False
        n, r, p = int(n_str), int(r_str), int(p_str)
        salt = base64.b64decode(salt_b64.encode("ascii"), validate=True)
        expected_key = base64.b64decode(key_b64.encode("ascii"), validate=True)
        if not expected_key:
            return False
        derived_key = hashlib.scrypt(
            plain_password.encode("utf-8"),
            salt=salt,
            n=n,
            r=r,
            p=p,
            dklen=len(expected_key),
        )
    except (ValueError, TypeError):
        return False

    return hmac.compare_digest(derived_key, expected_key)


@lru_cache(maxsize=1)
def get_dummy_password_hash() -> str:
    """Return a cached scrypt digest used to equalize login timing on unknown emails."""
    return hash_password(secrets.token_hex(16))


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(segment: str) -> bytes:
    # Reject empty segments, embedded padding, or non-base64url characters rather than
    # letting Python's default urlsafe_b64decode silently ignore invalid bytes.
    if not segment or "=" in segment:
        raise ValueError("Invalid base64url segment.")
    padding = "=" * (-len(segment) % 4)
    return base64.b64decode(
        (segment + padding).encode("ascii"),
        altchars=b"-_",
        validate=True,
    )


def _b64url_encode_json(data: dict[str, object]) -> str:
    return _b64url_encode(
        json.dumps(data, separators=(",", ":")).encode("utf-8")
    )


def _get_jwt_secret_key() -> str:
    # Require explicit configuration instead of falling back to an insecure default secret.
    secret_key = os.getenv("JWT_SECRET_KEY")
    if not secret_key:
        raise RuntimeError("JWT_SECRET_KEY environment variable is not set.")
    return secret_key


def _sign_hs256(signing_input: str) -> bytes:
    return hmac.new(
        _get_jwt_secret_key().encode("utf-8"),
        signing_input.encode("ascii"),
        hashlib.sha256,
    ).digest()


def create_access_token(
    subject: uuid.UUID,
    *,
    is_admin: bool = False,
    expires_in_seconds: int = _DEFAULT_ACCESS_TOKEN_EXPIRE_SECONDS,
) -> str:
    """Issue an HS256-signed JWT containing sub, exp, and server-derived is_admin."""
    header_b64 = _b64url_encode_json({"alg": "HS256", "typ": "JWT"})
    payload_b64 = _b64url_encode_json(
        {
            "sub": str(subject),
            "exp": int(time.time()) + expires_in_seconds,
            "is_admin": bool(is_admin),
        }
    )
    signing_input = f"{header_b64}.{payload_b64}"
    signature = _sign_hs256(signing_input)
    return f"{signing_input}.{_b64url_encode(signature)}"


def decode_access_token(token: str) -> uuid.UUID:
    """Validate an HS256 JWT signature and expiration, returning the subject UUID."""
    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("Invalid token format.")

    try:
        header = json.loads(_b64url_decode(parts[0]).decode("utf-8"))
        claims = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
        actual_signature = _b64url_decode(parts[2])
    except (binascii.Error, ValueError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValueError("Malformed token payload.") from exc

    if not isinstance(header, dict) or header.get("alg") != "HS256":
        raise ValueError("Unsupported JWT signing algorithm.")

    signing_input = f"{parts[0]}.{parts[1]}"
    expected_signature = _sign_hs256(signing_input)
    if not hmac.compare_digest(actual_signature, expected_signature):
        raise ValueError("Invalid token signature.")

    if not isinstance(claims, dict):
        raise ValueError("Invalid token claims.")

    exp = claims.get("exp")
    if not isinstance(exp, (int, float)) or isinstance(exp, bool):
        raise ValueError("Missing expiration claim.")
    if time.time() >= exp:
        raise ValueError("Token has expired.")

    sub = claims.get("sub")
    if not isinstance(sub, str):
        raise ValueError("Missing subject claim.")
    return uuid.UUID(sub)
