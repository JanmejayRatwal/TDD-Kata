"""Ticket Booking, Booking History, and Booking Cancellation endpoints."""

import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import Booking, BookingStatus, Event, User
from app.schemas import BookingCreate, BookingRead

router = APIRouter(prefix="/api", tags=["bookings"])


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _commit_safely(db: Session) -> None:
    try:
        db.commit()
    except SQLAlchemyError:
        # Ensure failed commits never leave the session in PendingRollbackError.
        db.rollback()
        raise


def _ensure_event_bookable(db: Session, event_id: uuid.UUID, now: datetime) -> None:
    """Verify the target event exists and has not started yet.

    Reads only Event.date_time rather than loading the full Event ORM instance so
    subsequent atomic UPDATEs with synchronize_session=False never leave stale
    inventory attributes in the session identity map.
    """
    event_date_time = db.scalar(select(Event.date_time).where(Event.id == event_id))
    if event_date_time is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Event not found.",
        )

    if _ensure_utc(event_date_time) <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot book tickets for an event that has already started.",
        )


def _get_cancellable_booking(
    db: Session,
    booking_id: uuid.UUID,
    user_id: uuid.UUID,
    now: datetime,
) -> Booking:
    """Validate ownership, current status, and event start time before cancellation."""
    booking = db.get(Booking, booking_id)
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found.",
        )

    if booking.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to cancel this booking.",
        )

    if booking.status == BookingStatus.CANCELLED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Booking is already cancelled.",
        )

    # Read only Event.date_time so the later seat-restoration UPDATE leaves no stale Event ORM state.
    event_date_time = db.scalar(
        select(Event.date_time).where(Event.id == booking.event_id)
    )
    if event_date_time is None or _ensure_utc(event_date_time) <= now:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot cancel a booking after the event has started.",
        )

    return booking


@router.post(
    "/events/{event_id}/book",
    response_model=BookingRead,
    status_code=status.HTTP_201_CREATED,
)
def book_event_tickets(
    event_id: uuid.UUID,
    payload: BookingCreate,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Booking:
    """Atomically deduct available seats and create a confirmed booking."""
    now = datetime.now(timezone.utc)
    _ensure_event_bookable(db, event_id, now)

    # Perform an atomic conditional UPDATE in PostgreSQL so concurrent requests
    # serialize at the row lock and can never oversell or produce negative seats.
    deduct_stmt = (
        update(Event)
        .where(
            Event.id == event_id,
            Event.date_time > now,
            Event.available_seats >= payload.tickets,
        )
        .values(available_seats=Event.available_seats - payload.tickets)
        .returning(Event.ticket_price)
        .execution_options(synchronize_session=False)
    )
    snapshot_price = db.scalar(deduct_stmt)
    if snapshot_price is None:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Not enough available seats.",
        )

    total_price = (snapshot_price * payload.tickets).quantize(Decimal("0.01"))
    booking = Booking(
        user_id=current_user.id,
        event_id=event_id,
        tickets=payload.tickets,
        total_price=total_price,
        status=BookingStatus.CONFIRMED,
        created_at=now,
    )
    db.add(booking)
    _commit_safely(db)
    db.refresh(booking)
    return booking


@router.get(
    "/bookings/me",
    response_model=list[BookingRead],
    status_code=status.HTTP_200_OK,
)
def list_my_bookings(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[Booking]:
    """Return all confirmed and cancelled bookings belonging to the current user."""
    stmt = (
        select(Booking)
        .where(Booking.user_id == current_user.id)
        .order_by(Booking.created_at.desc())
    )
    return list(db.scalars(stmt).all())


@router.post(
    "/bookings/{booking_id}/cancel",
    response_model=BookingRead,
    status_code=status.HTTP_200_OK,
)
def cancel_booking(
    booking_id: uuid.UUID,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> Booking:
    """Cancel an owned confirmed booking and atomically restore event seats."""
    now = datetime.now(timezone.utc)
    booking = _get_cancellable_booking(db, booking_id, current_user.id, now)

    # Conditionally transition status='confirmed' -> 'cancelled' in PostgreSQL so
    # concurrent cancel requests can never restore inventory twice.
    cancel_stmt = (
        update(Booking)
        .where(Booking.id == booking_id, Booking.status == BookingStatus.CONFIRMED)
        .values(status=BookingStatus.CANCELLED)
        .returning(Booking.tickets, Booking.event_id)
        .execution_options(synchronize_session=False)
    )
    cancelled_row = db.execute(cancel_stmt).one_or_none()
    if cancelled_row is None:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Booking is already cancelled.",
        )

    cancelled_tickets, cancelled_event_id = cancelled_row
    db.execute(
        update(Event)
        .where(Event.id == cancelled_event_id)
        .values(available_seats=Event.available_seats + cancelled_tickets)
        .execution_options(synchronize_session=False)
    )
    _commit_safely(db)
    db.refresh(booking)
    return booking
