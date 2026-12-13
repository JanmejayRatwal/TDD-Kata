import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { bookEventTickets } from '../api/bookings';
import { ApiError } from '../api/client';
import { fetchUpcomingEvents } from '../api/events';
import type { BookingResponse, EventResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { AppHeader } from '../components/AppHeader';
import { getErrorMessage } from '../utils/errors';
import { formatCurrency, formatUtcDateTime } from '../utils/formatters';

export function BookEventPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const navigate = useNavigate();
  const { logout } = useAuth();

  const [event, setEvent] = useState<EventResponse | null>(null);
  const [isLoadingEvent, setIsLoadingEvent] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [ticketInput, setTicketInput] = useState('1');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<BookingResponse | null>(null);

  const handleUnauthorized = useCallback(
    (error: unknown): boolean => {
      if (error instanceof ApiError && error.status === 401) {
        logout();
        navigate('/login', { replace: true });
        return true;
      }
      return false;
    },
    [logout, navigate],
  );

  useEffect(() => {
    let cancelled = false;

    async function loadEvent() {
      setIsLoadingEvent(true);
      setLoadError(null);
      try {
        // Backend exposes upcoming event listing (GET /api/events) rather than GET /api/events/{id}.
        const events = await fetchUpcomingEvents();
        if (cancelled) {
          return;
        }
        const matched = events.find((item) => item.id === eventId) ?? null;
        if (!matched) {
          setLoadError('Event not found or unavailable for booking.');
        } else {
          setEvent(matched);
        }
      } catch (error) {
        if (!cancelled && !handleUnauthorized(error)) {
          setLoadError(getErrorMessage(error, 'Unable to load event details.'));
        }
      } finally {
        if (!cancelled) {
          setIsLoadingEvent(false);
        }
      }
    }

    void loadEvent();
    return () => {
      cancelled = true;
    };
  }, [eventId, handleUnauthorized]);

  function validateQuantity(rawValue: string, availableSeats: number): number | null {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setSubmitError('Please enter a valid whole number quantity (at least 1).');
      return null;
    }

    const parsed = Number(trimmed);
    if (Number.isNaN(parsed) || !Number.isInteger(parsed)) {
      setSubmitError('Ticket quantity must be a whole number.');
      return null;
    }
    if (parsed < 1) {
      setSubmitError('Ticket quantity must be at least 1.');
      return null;
    }
    if (parsed > availableSeats) {
      setSubmitError(
        `Requested quantity exceeds the ${availableSeats} available seats (only ${availableSeats} left).`,
      );
      return null;
    }

    return parsed;
  }

  async function handleSubmit(formEvent: FormEvent<HTMLFormElement>) {
    formEvent.preventDefault();
    if (!event || isSubmitting) {
      return;
    }

    setSubmitError(null);
    setConfirmation(null);

    const quantity = validateQuantity(ticketInput, event.available_seats);
    if (quantity === null) {
      return;
    }

    setIsSubmitting(true);
    try {
      const booking = await bookEventTickets(event.id, { tickets: quantity });
      setConfirmation(booking);
      setEvent((prev) =>
        prev ? { ...prev, available_seats: prev.available_seats - booking.tickets } : prev,
      );
    } catch (error) {
      if (!handleUnauthorized(error)) {
        setSubmitError(getErrorMessage(error, 'Failed to book tickets. Please try again.'));
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader
        title="Book Tickets"
        subtitle="Review event availability and confirm your reservation."
      />

      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
        {isLoadingEvent && <p className="text-sm font-medium text-slate-600">Loading event...</p>}

        {!isLoadingEvent && loadError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {loadError}
          </div>
        )}

        {!isLoadingEvent && event && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
                {event.category}
              </span>
              <span className="text-xs font-mono text-slate-500">{event.code}</span>
            </div>

            <h2 className="mt-3 text-xl font-bold text-slate-900">{event.name}</h2>

            <dl className="mt-4 grid grid-cols-1 gap-3 text-sm text-slate-600 sm:grid-cols-2">
              <div>
                <dt className="font-medium text-slate-700">Venue</dt>
                <dd>{event.venue}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Date &amp; Time</dt>
                <dd>{formatUtcDateTime(event.date_time)}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Ticket Price</dt>
                <dd className="font-semibold text-slate-900">
                  {formatCurrency(event.ticket_price)}
                </dd>
              </div>
              <div>
                <dt className="font-medium text-slate-700">Availability</dt>
                <dd className="font-semibold text-slate-900">
                  {event.available_seats} seats available
                </dd>
              </div>
            </dl>

            {submitError && (
              <div
                role="alert"
                className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {submitError}
              </div>
            )}

            {confirmation && (
              <div
                role="status"
                className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
              >
                <p className="font-semibold">Booking confirmed!</p>
                <p className="mt-1">
                  Booking ID: <span className="font-mono">{confirmation.id}</span> ·{' '}
                  {confirmation.tickets} {confirmation.tickets === 1 ? 'ticket' : 'tickets'} · Total{' '}
                  {formatCurrency(confirmation.total_price)}
                </p>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="booking-tickets"
                  className="block text-sm font-medium text-slate-700"
                >
                  Number of Tickets
                </label>
                <input
                  id="booking-tickets"
                  type="number"
                  min={1}
                  step={1}
                  value={ticketInput}
                  onChange={(e) => setTicketInput(e.target.value)}
                  className="mt-1 w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting ? 'Booking...' : 'Confirm Booking'}
                </button>
                <Link
                  to="/events"
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Back to Events
                </Link>
              </div>
            </form>
          </section>
        )}
      </main>
    </div>
  );
}
