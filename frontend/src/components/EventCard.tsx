import { Link } from 'react-router-dom';
import type { EventResponse } from '../api/types';

function formatEventDate(dateTime: string): string {
  const parsed = new Date(dateTime);
  if (Number.isNaN(parsed.getTime())) {
    return dateTime;
  }
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(parsed);
}

export function EventCard({ event }: { event: EventResponse }) {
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
            <dd className="text-right">{formatEventDate(event.date_time)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="font-medium text-slate-700">Price:</dt>
            <dd className="text-right font-semibold text-slate-900">
              ${event.ticket_price.toFixed(2)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="font-medium text-slate-700">Available Seats:</dt>
            <dd className="text-right">{event.available_seats} seats available</dd>
          </div>
        </dl>
      </div>

      <div className="mt-5">
        <Link
          to={`/events/${event.id}/book`}
          className="inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Book Tickets
        </Link>
      </div>
    </article>
  );
}
