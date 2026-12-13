"""Authentication API endpoints for user registration and login."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import is_admin_email
from app.models import User
from app.schemas import TokenResponse, UserCreate, UserLogin, UserRead
from app.security import (
    create_access_token,
    get_dummy_password_hash,
    hash_password,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _normalize_email(email: str) -> str:
    """Canonicalize emails so registration and login share case-insensitive matching."""
    return email.strip().lower()


def _get_user_by_email(db: Session, normalized_email: str) -> User | None:
    return db.scalar(select(User).where(func.lower(User.email) == normalized_email))


@router.post("/register", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def register_user(
    payload: UserCreate,
    db: Annotated[Session, Depends(get_db)],
) -> User:
    """Register a new user account with case-insensitive email uniqueness."""
    normalized_email = _normalize_email(payload.email)

    if _get_user_by_email(db, normalized_email) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email is already registered.",
        )

    user = User(
        name=payload.name,
        email=normalized_email,
        hashed_password=hash_password(payload.password),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        # Roll back the failed transaction and map concurrent unique-email races to 409.
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email is already registered.",
        ) from exc

    db.refresh(user)
    # response_model=UserRead serializes only public fields (id, name, email).
    return user


@router.post("/login", response_model=TokenResponse, status_code=status.HTTP_200_OK)
def login_user(
    payload: UserLogin,
    db: Annotated[Session, Depends(get_db)],
) -> TokenResponse:
    """Authenticate credentials and issue an HS256 Bearer access token."""
    normalized_email = _normalize_email(payload.email)
    user = _get_user_by_email(db, normalized_email)

    # Always run scrypt verification (even for unknown emails) and return the same
    # 401 response so account existence cannot be inferred via timing or status.
    password_hash = (
        user.hashed_password if user is not None else get_dummy_password_hash()
    )
    password_valid = verify_password(payload.password, password_hash)
    if user is None or not password_valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Derive is_admin exclusively from DB user email + server ADMIN_EMAILS allowlist.
    access_token = create_access_token(user.id, is_admin=is_admin_email(user.email))
    return TokenResponse(access_token=access_token, token_type="bearer")
