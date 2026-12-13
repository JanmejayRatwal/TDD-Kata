import { useEffect, useState } from 'react';
import { cancelBooking, fetchMyBookings } from '../api/bookings';
import { ApiError } from '../api/client';
import { fetchUpcomingEvents } from '../api/events';
import type { BookingResponse, EventResponse } from '../api/types';
import { AppHeader } from '../components/AppHeader';
import { ErrorAlert } from '../components/ErrorAlert';
import { LoadingState } from '../components/LoadingState';
import { useApiErrorHandler } from '../hooks/useApiErrorHandler';
import { formatCurrency, formatUtcDateTime } from '../utils/formatters';

export function MyBookingsPage() {
  const { handleApiError } = useApiErrorHandler();

  const [bookings, setBookings] = useState<BookingResponse[]>([]);
  const [eventsById, setEventsById] = useState<Record<string, EventResponse>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [cancellingBookingId, setCancellingBookingId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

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
        if (!cancelled) {
          const message = handleApiError(error, 'Unable to load bookings.');
          if (message !== null) {
            setErrorMessage(message);
          }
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
  }, [handleApiError]);

  async function handleCancelBooking(bookingId: string) {
    if (cancellingBookingId !== null) {
      return;
    }

    setCancelError(null);
    setStatusMessage(null);
    setCancellingBookingId(bookingId);
    try {
      const updated = await cancelBooking(bookingId);
      setBookings((prev) =>
        prev.map((item) => (item.id === bookingId ? updated : item)),
      );
      setStatusMessage('Reservation updated and seats restored.');
    } catch (error) {
      const message = handleApiError(error, 'Unable to cancel booking. Please try again.');
      if (message !== null) {
        setCancelError(message);
      }
    } finally {
      setCancellingBookingId(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#f6f5f1]">
      <AppHeader
        title="My Bookings"
        subtitle="Your digital ticket passes, reservation totals, and cancellation controls."
      />

      <main className="relative z-10 mx-auto -mt-6 max-w-5xl space-y-5 px-4 pb-12 sm:px-6">
        {isLoading && <LoadingState message="Loading bookings..." />}

        <ErrorAlert message={errorMessage} />
        <ErrorAlert message={cancelError} />

        {statusMessage && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50/95 px-4 py-3 text-sm font-medium text-emerald-800 shadow-xs"
          >
            {statusMessage}
          </div>
        )}

        {!isLoading && !errorMessage && bookings.length === 0 && (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center shadow-sm">
            <p className="text-base font-semibold text-slate-800">
              No bookings yet. You haven&apos;t booked any tickets.
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Reserve seats from Upcoming Events and your digital passes will appear here.
            </p>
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
                  className={`overflow-hidden rounded-2xl border shadow-sm transition-shadow md:flex ${
                    isConfirmed
                      ? 'border-stone-200/90 bg-white hover:shadow-md'
                      : 'border-stone-200 bg-stone-100/80 opacity-85'
                  }`}
                >
                  <div
                    className={`flex-1 border-l-4 p-5 sm:p-6 ${
                      isConfirmed ? 'border-l-indigo-600' : 'border-l-slate-400'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset ${
                          isConfirmed
                            ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                            : 'bg-stone-200 text-slate-600 ring-stone-300'
                        }`}
                      >
                        {booking.status}
                      </span>
                      <span className="text-xs font-mono text-slate-500">
                        Pass #{booking.id.slice(0, 8)}
                      </span>
                    </div>

                    <h2 className="mt-3 text-lg font-bold tracking-tight text-slate-950 sm:text-xl">
                      {matchedEvent ? matchedEvent.name : `Event ${booking.event_id}`}
                    </h2>

                    {matchedEvent ? (
                      <p className="mt-1 text-sm font-medium text-slate-600">
                        {matchedEvent.venue} · {formatUtcDateTime(matchedEvent.date_time)}
                      </p>
                    ) : (
                      <p className="mt-1 truncate text-xs font-mono text-slate-500">
                        Event ID: {booking.event_id}
                      </p>
                    )}

                    <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                      <span className="inline-flex rounded-md bg-stone-100 px-2.5 py-1 font-semibold text-slate-800 ring-1 ring-inset ring-stone-200/80 tabular-nums">
                        {booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'}
                      </span>
                      <span>Booked on {formatUtcDateTime(booking.created_at)}</span>
                    </div>
                  </div>

                  {/* Perforated ticket stub */}
                  <div
                    className={`flex flex-col justify-between gap-3 border-t border-dashed border-stone-300 p-5 sm:p-6 md:w-56 md:border-t-0 md:border-l ${
                      isConfirmed ? 'bg-[#fafaf8]' : 'bg-stone-100/70'
                    }`}
                  >
                    <div>
                      <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                        Total Paid
                      </p>
                      <p className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">
                        {formatCurrency(booking.total_price)}
                      </p>
                    </div>

                    {isConfirmed && (
                      <button
                        type="button"
                        disabled={cancellingBookingId !== null}
                        onClick={() => void handleCancelBooking(booking.id)}
                        className="inline-flex h-10 w-full items-center justify-center rounded-lg border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {isCancellingThis ? 'Cancelling...' : 'Cancel Booking'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
