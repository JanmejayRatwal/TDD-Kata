import { Link, useParams } from 'react-router-dom';

/**
 * Target route placeholder for event booking navigation; ticket booking UI
 * will be implemented in the next milestone.
 */
export function EventBookingPlaceholderPage() {
  const { eventId } = useParams<{ eventId: string }>();

  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">Book Tickets</h1>
        <p className="mt-2 text-sm text-slate-600">Selected event ID: {eventId}</p>
        <Link
          to="/events"
          className="mt-6 inline-block text-sm font-medium text-indigo-600 hover:text-indigo-700"
        >
          Back to Upcoming Events
        </Link>
      </div>
    </main>
  );
}
