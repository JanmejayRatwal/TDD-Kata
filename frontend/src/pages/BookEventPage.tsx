import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { bookEventTickets } from '../api/bookings';
import { fetchUpcomingEvents } from '../api/events';
import type { BookingResponse, EventResponse } from '../api/types';
import { AppHeader } from '../components/AppHeader';
import { ErrorAlert } from '../components/ErrorAlert';
import { EventArtwork } from '../components/EventArtwork';
import { LoadingState } from '../components/LoadingState';
import { useApiErrorHandler } from '../hooks/useApiErrorHandler';
import { formatCurrency, formatUtcDateTime } from '../utils/formatters';

export function BookEventPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { handleApiError } = useApiErrorHandler();

  const [event, setEvent] = useState<EventResponse | null>(null);
  const [isLoadingEvent, setIsLoadingEvent] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [ticketInput, setTicketInput] = useState('1');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<BookingResponse | null>(null);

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
        if (!cancelled) {
          const message = handleApiError(error, 'Unable to load event details.');
          if (message !== null) {
            setLoadError(message);
          }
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
  }, [eventId, handleApiError]);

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

  function stepQuantity(delta: number) {
    if (!event) {
      return;
    }
    const current = Number(ticketInput.trim());
    const base = Number.isInteger(current) && current >= 1 ? current : 1;
    const maxSeats = Math.max(1, event.available_seats);
    const next = Math.min(maxSeats, Math.max(1, base + delta));
    setTicketInput(String(next));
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
      const message = handleApiError(error, 'Failed to book tickets. Please try again.');
      if (message !== null) {
        setSubmitError(message);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  const parsedPreviewQty = Number(ticketInput.trim());
  const hasMultiTicketPreview =
    event !== null &&
    confirmation === null &&
    Number.isInteger(parsedPreviewQty) &&
    parsedPreviewQty > 1 &&
    parsedPreviewQty <= event.available_seats;

  return (
    <div className="min-h-screen bg-[#f6f5f1]">
      <AppHeader
        title="Book Tickets"
        subtitle="Review event availability and confirm your seats."
      />

      <main className="relative z-10 mx-auto -mt-6 max-w-5xl space-y-6 px-4 pb-12 sm:px-6">
        {isLoadingEvent && <LoadingState message="Loading event..." />}

        {!isLoadingEvent && loadError && (
          <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
            <ErrorAlert message={loadError} />
            <Link
              to="/events"
              className="inline-flex h-10 items-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-stone-50"
            >
              Back to Events
            </Link>
          </div>
        )}

        {!isLoadingEvent && event && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-lg shadow-slate-900/5 lg:col-span-7">
              <EventArtwork category={event.category} code={event.code} className="h-32 p-6" />

              <div className="p-6 sm:p-8">
                <h2 className="text-2xl font-bold tracking-tight text-slate-950">{event.name}</h2>

                <dl className="mt-6 grid grid-cols-1 gap-5 border-t border-stone-100 pt-6 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                      Venue
                    </dt>
                    <dd className="mt-1 font-semibold text-slate-900">{event.venue}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                      Date &amp; Time
                    </dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {formatUtcDateTime(event.date_time)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                      Ticket Price
                    </dt>
                    <dd className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
                      {formatCurrency(event.ticket_price)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                      Availability
                    </dt>
                    <dd className="mt-1 inline-flex items-center rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200 tabular-nums">
                      {event.available_seats} seats available
                    </dd>
                  </div>
                </dl>
              </div>
            </section>

            <section className="overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-lg shadow-slate-900/5 lg:col-span-5">
              <div className="bg-[#0b1020] px-6 py-4 text-white">
                <h3 className="text-base font-semibold">Order Summary</h3>
                <p className="text-xs text-slate-300">Instant digital pass on confirmation</p>
              </div>

              <div className="p-6">
                <ErrorAlert message={submitError} className="mb-4" />

                {confirmation && (
                  <div
                    role="status"
                    className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50/90 p-4 text-sm text-emerald-900"
                  >
                    <p className="font-bold">Booking confirmed!</p>
                    <p className="mt-1 text-xs text-emerald-800">
                      Booking ID: <span className="font-mono">{confirmation.id}</span>
                    </p>
                    <p className="mt-1.5 font-semibold tabular-nums">
                      {confirmation.tickets} {confirmation.tickets === 1 ? 'ticket' : 'tickets'} · Total{' '}
                      {formatCurrency(confirmation.total_price)}
                    </p>
                  </div>
                )}

                <form onSubmit={handleSubmit} noValidate className="space-y-5">
                  <div>
                    <label
                      htmlFor="booking-tickets"
                      className="block text-xs font-semibold tracking-wider text-slate-600 uppercase"
                    >
                      Number of Tickets
                    </label>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Subtract one"
                        disabled={isSubmitting || parsedPreviewQty <= 1}
                        onClick={() => stepQuantity(-1)}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-stone-300 bg-[#fafaf8] text-base font-semibold text-slate-700 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        -
                      </button>
                      <input
                        id="booking-tickets"
                        type="number"
                        min={1}
                        step={1}
                        value={ticketInput}
                        onChange={(e) => setTicketInput(e.target.value)}
                        className="h-11 w-full rounded-lg border border-stone-300 bg-white px-3 text-center text-base font-semibold text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                      />
                      <button
                        type="button"
                        aria-label="Add one"
                        disabled={
                          isSubmitting ||
                          event.available_seats <= 0 ||
                          parsedPreviewQty >= event.available_seats
                        }
                        onClick={() => stepQuantity(1)}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-stone-300 bg-[#fafaf8] text-base font-semibold text-slate-700 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {hasMultiTicketPreview && (
                    <div className="flex items-center justify-between rounded-xl border border-dashed border-stone-300 bg-[#fafaf8] px-4 py-3 text-sm text-slate-700">
                      <span>Estimated total ({parsedPreviewQty} tickets)</span>
                      <span className="text-lg font-bold text-slate-950 tabular-nums">
                        {formatCurrency(event.ticket_price * parsedPreviewQty)}
                      </span>
                    </div>
                  )}

                  <div className="space-y-2.5 border-t border-stone-100 pt-4">
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="inline-flex h-11 w-full items-center justify-center rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isSubmitting ? 'Booking...' : 'Confirm Booking'}
                    </button>
                    <Link
                      to="/events"
                      className="inline-flex h-10 w-full items-center justify-center rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                    >
                      Back to Events
                    </Link>
                  </div>
                </form>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
