import { Link } from 'react-router-dom';
import type { EventResponse } from '../api/types';
import { formatCurrency, formatUtcDateTime } from '../utils/formatters';
import { EventArtwork } from './EventArtwork';

function getDisabledBookingLabel(event: EventResponse): 'Booking Closed' | 'Sold Out' | null {
  const startTimeMs = Date.parse(event.date_time);
  // Past/started status takes precedence over sold-out status when both apply.
  if (Number.isNaN(startTimeMs) || startTimeMs <= Date.now()) {
    return 'Booking Closed';
  }
  if (event.available_seats <= 0) {
    return 'Sold Out';
  }
  return null;
}

export interface EventCardProps {
  event: EventResponse;
  featured?: boolean;
}

export function EventCard({ event, featured = false }: EventCardProps) {
  const disabledLabel = getDisabledBookingLabel(event);
  const lowSeats = event.available_seats > 0 && event.available_seats <= 10;

  return (
    <article
      className={`group overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-sm transition-all duration-150 hover:shadow-lg hover:shadow-slate-900/5 ${
        featured ? 'grid grid-cols-1 md:grid-cols-12' : 'flex flex-col justify-between'
      }`}
    >
      <EventArtwork
        category={event.category}
        code={event.code}
        className={featured ? 'min-h-40 md:col-span-5 md:min-h-full md:p-6' : 'h-24'}
      />

      <div
        className={`flex flex-1 flex-col justify-between p-5 sm:p-6 ${
          featured ? 'md:col-span-7' : ''
        }`}
      >
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-950 sm:text-xl">
            {event.name}
          </h2>

          <dl className="mt-4 grid grid-cols-1 gap-3 border-t border-stone-100 pt-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                Venue
              </dt>
              <dd className="mt-0.5 font-medium text-slate-800">{event.venue}</dd>
            </div>
            <div>
              <dt className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
                Date &amp; Time
              </dt>
              <dd className="mt-0.5 text-slate-800">{formatUtcDateTime(event.date_time)}</dd>
            </div>
          </dl>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-stone-100 pt-4">
          <div className="space-y-0.5">
            <p className="text-xl font-bold text-slate-950 tabular-nums">
              {formatCurrency(event.ticket_price)}
            </p>
            <p
              className={`text-xs font-semibold tabular-nums ${
                event.available_seats <= 0
                  ? 'text-slate-500'
                  : lowSeats
                    ? 'text-amber-700'
                    : 'text-emerald-700'
              }`}
            >
              {event.available_seats} seats available
            </p>
          </div>

          <div className={featured ? 'w-full sm:w-auto sm:min-w-44' : 'w-full sm:w-auto'}>
            {disabledLabel ? (
              <button
                type="button"
                disabled
                className="inline-flex h-10 w-full cursor-not-allowed items-center justify-center rounded-lg bg-stone-100 px-5 text-sm font-semibold text-slate-500 ring-1 ring-inset ring-stone-200"
              >
                {disabledLabel}
              </button>
            ) : (
              <Link
                to={`/events/${event.id}/book`}
                className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                Book Tickets
              </Link>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
