"""Event Management API endpoints."""

import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import Select, func, select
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


def _normalize_utc(value: datetime) -> datetime:
    # Align naive query timestamps with TIMESTAMPTZ values stored in UTC.
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _escape_like(term: str) -> str:
    # Escape SQL LIKE wildcards so literal %, _, and \ in search text match literally.
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _build_event_search_query(
    *,
    name: str | None,
    venue: str | None,
    category: str | None,
    start_date: datetime | None,
    end_date: datetime | None,
    min_price: Decimal | None,
    max_price: Decimal | None,
) -> Select[tuple[Event]]:
    """Build the SQLAlchemy query for searching upcoming events."""
    # Always restrict search results to upcoming events even if start_date is in the past.
    now = datetime.now(timezone.utc)
    stmt = select(Event).where(Event.date_time > now)

    for column, term in ((Event.name, name), (Event.venue, venue)):
        if term is not None and term.strip():
            stmt = stmt.where(
                column.ilike(f"%{_escape_like(term.strip())}%", escape="\\")
            )

    if category is not None and category.strip():
        stmt = stmt.where(func.lower(Event.category) == category.strip().lower())

    if start_date is not None:
        stmt = stmt.where(Event.date_time >= start_date)

    if end_date is not None:
        stmt = stmt.where(Event.date_time <= end_date)

    if min_price is not None:
        stmt = stmt.where(Event.ticket_price >= min_price)

    if max_price is not None:
        stmt = stmt.where(Event.ticket_price <= max_price)

    return stmt.order_by(Event.date_time.asc())


# Registered before /{event_id} routes so FastAPI does not capture "search" as an ID.
@router.get("/search", response_model=list[EventRead], status_code=status.HTTP_200_OK)
def search_events(
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[User, Depends(get_current_user)],
    name: Annotated[str | None, Query()] = None,
    venue: Annotated[str | None, Query()] = None,
    category: Annotated[str | None, Query()] = None,
    start_date: Annotated[datetime | None, Query()] = None,
    end_date: Annotated[datetime | None, Query()] = None,
    min_price: Annotated[Decimal | None, Query(ge=0)] = None,
    max_price: Annotated[Decimal | None, Query(ge=0)] = None,
) -> list[Event]:
    """Search and filter upcoming events using SQLAlchemy predicates (authenticated users)."""
    normalized_start = _normalize_utc(start_date) if start_date is not None else None
    normalized_end = _normalize_utc(end_date) if end_date is not None else None

    if (
        normalized_start is not None
        and normalized_end is not None
        and normalized_start > normalized_end
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="start_date must not be later than end_date.",
        )

    if min_price is not None and max_price is not None and min_price > max_price:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="min_price must not be greater than max_price.",
        )

    stmt = _build_event_search_query(
        name=name,
        venue=venue,
        category=category,
        start_date=normalized_start,
        end_date=normalized_end,
        min_price=min_price,
        max_price=max_price,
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
