"""Authentication and authorization FastAPI dependencies."""

import os
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.security import decode_access_token

# auto_error=False ensures missing credentials consistently yield 401 Unauthorized
# rather than FastAPI's default 403 on absent Authorization headers.
_bearer_scheme = HTTPBearer(auto_error=False)


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
    db: Annotated[Session, Depends(get_db)],
) -> User:
    """Resolve and validate the Bearer JWT against the persisted user account."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized("Authentication credentials were not provided.")

    try:
        user_id = decode_access_token(credentials.credentials)
    except ValueError as exc:
        raise _unauthorized("Invalid or expired authentication token.") from exc

    user = db.get(User, user_id)
    if user is None:
        raise _unauthorized("Authenticated user was not found.")
    return user


def _get_admin_emails() -> set[str]:
    # Read dynamically on each request instead of caching so runtime or test
    # environment overrides (e.g. monkeypatch) take effect immediately.
    raw_emails = os.getenv("ADMIN_EMAILS", "")
    return {email.strip().lower() for email in raw_emails.split(",") if email.strip()}


def is_admin_email(email: str) -> bool:
    """Return whether an email belongs to the server-configured ADMIN_EMAILS allowlist."""
    return email.strip().lower() in _get_admin_emails()


def require_admin(
    current_user: Annotated[User, Depends(get_current_user)],
) -> User:
    """Restrict access to authenticated users designated in ADMIN_EMAILS."""
    if not is_admin_email(current_user.email):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges are required.",
        )
    return current_user
