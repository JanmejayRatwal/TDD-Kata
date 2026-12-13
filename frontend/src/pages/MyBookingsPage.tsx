import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { cancelBooking, fetchMyBookings } from '../api/bookings';
import { ApiError } from '../api/client';
import { fetchUpcomingEvents } from '../api/events';
import type { BookingResponse, EventResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { AppHeader } from '../components/AppHeader';
import { getErrorMessage } from '../utils/errors';
import { formatCurrency, formatUtcDateTime } from '../utils/formatters';

export function MyBookingsPage() {
  const navigate = useNavigate();
  const { logout } = useAuth();

  const [bookings, setBookings] = useState<BookingResponse[]>([]);
  const [eventsById, setEventsById] = useState<Record<string, EventResponse>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cancellingBookingId, setCancellingBookingId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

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

    async function loadHistory() {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const [bookingList, eventList] = await Promise.all([
          fetchMyBookings(),
          // BookingRead omits event titles; cross-reference upcoming events when available.
          fetchUpcomingEvents().catch((error) => {
            if (error instanceof ApiError && error.status === 401) {
              throw error;
            }
            return [] as EventResponse[];
          }),
        ]);

        if (cancelled) {
          return;
        }

        const lookup: Record<string, EventResponse> = {};
        for (const item of eventList) {
          lookup[item.id] = item;
        }
        setEventsById(lookup);
        setBookings(bookingList);
      } catch (error) {
        if (!cancelled && !handleUnauthorized(error)) {
          setErrorMessage(getErrorMessage(error, 'Unable to load bookings.'));
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [handleUnauthorized]);

  async function handleCancelBooking(bookingId: string) {
    if (cancellingBookingId !== null) {
      return;
    }

    setCancelError(null);
    setCancellingBookingId(bookingId);
    try {
      const updated = await cancelBooking(bookingId);
      setBookings((prev) =>
        prev.map((item) => (item.id === bookingId ? updated : item)),
      );
    } catch (error) {
      if (!handleUnauthorized(error)) {
        setCancelError(getErrorMessage(error, 'Unable to cancel booking. Please try again.'));
      }
    } finally {
      setCancellingBookingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader
        title="My Bookings"
        subtitle="View your ticket reservations and manage cancellations."
      />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        {isLoading && <p className="text-sm font-medium text-slate-600">Loading bookings...</p>}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {cancelError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {cancelError}
          </div>
        )}

        {!isLoading && !errorMessage && bookings.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
            No bookings yet. You haven&apos;t booked any tickets.
          </div>
        )}

        {!isLoading && !errorMessage && bookings.length > 0 && (
          <section aria-label="Booking history" className="space-y-4">
            {bookings.map((booking) => {
              const matchedEvent = eventsById[booking.event_id];
              const isConfirmed = booking.status === 'confirmed';
              const isCancellingThis = cancellingBookingId === booking.id;

              return (
                <article
                  key={booking.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-slate-900">
                        {matchedEvent ? matchedEvent.name : `Event ${booking.event_id}`}
                      </h2>
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                          isConfirmed
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {booking.status}
                      </span>
                    </div>

                    {matchedEvent ? (
                      <p className="text-sm text-slate-600">
                        {matchedEvent.venue} · {formatUtcDateTime(matchedEvent.date_time)}
                      </p>
                    ) : (
                      <p className="text-xs font-mono text-slate-500">
                        Event ID: {booking.event_id}
                      </p>
                    )}

                    <p className="text-sm text-slate-700">
                      {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'} · Total{' '}
                      <span className="font-semibold text-slate-900">
                        {formatCurrency(booking.total_price)}
                      </span>{' '}
                      · Booked on {formatUtcDateTime(booking.created_at)}
                    </p>
                  </div>

                  {isConfirmed && (
                    <div>
                      <button
                        type="button"
                        disabled={cancellingBookingId !== null}
                        onClick={() => void handleCancelBooking(booking.id)}
                        className="rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isCancellingThis ? 'Cancelling...' : 'Cancel Booking'}
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
