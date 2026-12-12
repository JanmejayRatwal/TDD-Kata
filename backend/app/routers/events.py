"""Event Management API endpoints."""

import uuid
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user, require_admin
from app.models import Event, User
from app.schemas import AddSeatsRequest, EventBase, EventCreate, EventRead, EventUpdate

router = APIRouter(prefix="/api/events", tags=["events"])


def _get_event_or_404(
    db: Session,
    event_id: uuid.UUID,
    *,
    for_update: bool = False,
) -> Event:
    stmt = select(Event).where(Event.id == event_id)
    if for_update:
        # Row-level lock prevents lost updates during concurrent seat additions.
        stmt = stmt.with_for_update()
    event = db.scalar(stmt)
    if event is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found.",
        )
    return event


def _ensure_unique_event_code(
    db: Session,
    code: str,
    *,
    exclude_event_id: uuid.UUID | None = None,
) -> None:
    stmt = select(Event.id).where(func.lower(Event.code) == code.strip().lower())
    if exclude_event_id is not None:
        stmt = stmt.where(Event.id != exclude_event_id)
    if db.scalar(stmt) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Event code already exists.",
        )


def _apply_event_fields(event: Event, payload: EventBase) -> None:
    event.code = payload.code
    event.name = payload.name
    event.venue = payload.venue
    event.category = payload.category
    event.date_time = payload.date_time
    event.ticket_price = payload.ticket_price
    event.available_seats = payload.available_seats


def _is_unique_violation(exc: IntegrityError) -> bool:
    # Check PostgreSQL SQLSTATE 23505 (unique_violation) with string fallback for
    # other backends so non-unique constraint failures are not masked as 409.
    sqlstate = getattr(exc.orig, "sqlstate", None)
    return sqlstate == "23505" or "unique" in str(exc.orig).lower()


def _commit_safely(db: Session, *, conflict_on_unique: bool = False) -> None:
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        if conflict_on_unique and _is_unique_violation(exc):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Event code already exists.",
            ) from exc
        raise
    except SQLAlchemyError:
        # Ensure failed commits never leave the SQLAlchemy session in PendingRollbackError.
        db.rollback()
        raise


@router.post("", response_model=EventRead, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventCreate,
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[User, Depends(require_admin)],
) -> Event:
    """Create a new event (admin only)."""
    _ensure_unique_event_code(db, payload.code)

    event = Event()
    _apply_event_fields(event, payload)
    db.add(event)
    _commit_safely(db, conflict_on_unique=True)
    db.refresh(event)
    return event


@router.get("", response_model=list[EventRead], status_code=status.HTTP_200_OK)
def list_upcoming_events(
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[User, Depends(get_current_user)],
) -> list[Event]:
    """List upcoming events ordered chronologically (authenticated users)."""
    now = datetime.now(timezone.utc)
    stmt = (
        select(Event)
        .where(Event.date_time > now)
        .order_by(Event.date_time.asc())
    )
    return list(db.scalars(stmt).all())


@router.put("/{event_id}", response_model=EventRead, status_code=status.HTTP_200_OK)
def update_event(
    event_id: uuid.UUID,
    payload: EventUpdate,
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[User, Depends(require_admin)],
) -> Event:
    """Replace event details while preserving case-insensitive code uniqueness (admin only)."""
    event = _get_event_or_404(db, event_id)
    _ensure_unique_event_code(db, payload.code, exclude_event_id=event.id)

    _apply_event_fields(event, payload)
    _commit_safely(db, conflict_on_unique=True)
    db.refresh(event)
    return event


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_event(
    event_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[User, Depends(require_admin)],
) -> Response:
    """Delete an existing event (admin only)."""
    event = _get_event_or_404(db, event_id)
    db.delete(event)
    _commit_safely(db)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{event_id}/add-seats",
    response_model=EventRead,
    status_code=status.HTTP_200_OK,
)
def add_event_seats(
    event_id: uuid.UUID,
    payload: AddSeatsRequest,
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[User, Depends(require_admin)],
) -> Event:
    """Increase available seat capacity for an existing event (admin only)."""
    event = _get_event_or_404(db, event_id, for_update=True)
    event.available_seats += payload.seats
    _commit_safely(db)
    db.refresh(event)
    return event
