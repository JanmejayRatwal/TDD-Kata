import { Link } from 'react-router-dom';
import type { EventResponse } from '../api/types';
import { formatCurrency, formatUtcDateTime } from '../utils/formatters';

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

export function EventCard({ event }: { event: EventResponse }) {
  const disabledLabel = getDisabledBookingLabel(event);

  return (
    <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div>
        <div className="flex items-start justify-between gap-3">
          <span className="inline-flex rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
            {event.category}
          </span>
          <span className="text-xs font-mono text-slate-500">{event.code}</span>
        </div>

        <h2 className="mt-3 text-lg font-semibold text-slate-900">{event.name}</h2>

        <dl className="mt-3 space-y-1.5 text-sm text-slate-600">
          <div className="flex justify-between gap-2">
            <dt className="font-medium text-slate-700">Venue:</dt>
            <dd className="text-right">{event.venue}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="font-medium text-slate-700">Date &amp; Time:</dt>
            <dd className="text-right">{formatUtcDateTime(event.date_time)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="font-medium text-slate-700">Price:</dt>
            <dd className="text-right font-semibold text-slate-900">
              {formatCurrency(event.ticket_price)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="font-medium text-slate-700">Available Seats:</dt>
            <dd className="text-right">{event.available_seats} seats available</dd>
          </div>
        </dl>
      </div>

      <div className="mt-5">
        {disabledLabel ? (
          <button
            type="button"
            disabled
            className="inline-flex w-full cursor-not-allowed items-center justify-center rounded-lg bg-slate-200 px-4 py-2 text-sm font-semibold text-slate-500"
          >
            {disabledLabel}
          </button>
        ) : (
          <Link
            to={`/events/${event.id}/book`}
            className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Book Tickets
          </Link>
        )}
      </div>
    </article>
  );
}
