import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import {
  addEventSeats,
  createEvent,
  deleteEvent,
  fetchUpcomingEvents,
  updateEvent,
} from '../api/events';
import type { EventResponse, EventWritePayload } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { AppHeader } from '../components/AppHeader';
import { getErrorMessage } from '../utils/errors';
import { formatCurrency, formatUtcDateTime } from '../utils/formatters';

interface EventFormState {
  code: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: string;
  availableSeats: string;
}

const EMPTY_FORM: EventFormState = {
  code: '',
  name: '',
  venue: '',
  category: '',
  dateTime: '',
  ticketPrice: '',
  availableSeats: '',
};

function toDateTimeLocalValue(isoDateTime: string): string {
  // Format UTC ISO datetime strings into YYYY-MM-DDTHH:mm for datetime-local inputs.
  return isoDateTime.slice(0, 16);
}

function normalizeDateTimeForBackend(rawDateTime: string): string {
  const trimmed = rawDateTime.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00Z`;
  }
  return trimmed;
}

function validateEventForm(form: EventFormState): { payload?: EventWritePayload; error?: string } {
  if (
    !form.code.trim() ||
    !form.name.trim() ||
    !form.venue.trim() ||
    !form.category.trim() ||
    !form.dateTime.trim() ||
    form.ticketPrice.trim() === '' ||
    form.availableSeats.trim() === ''
  ) {
    return { error: 'All event fields are required.' };
  }

  const normalizedDate = normalizeDateTimeForBackend(form.dateTime);
  if (Number.isNaN(Date.parse(normalizedDate))) {
    return { error: 'Please provide a valid date and time.' };
  }

  const ticketPrice = Number(form.ticketPrice);
  const availableSeats = Number(form.availableSeats);
  if (Number.isNaN(ticketPrice) || ticketPrice < 0) {
    return { error: 'Ticket price must be non-negative (0 or greater).' };
  }
  if (Number.isNaN(availableSeats) || !Number.isInteger(availableSeats) || availableSeats < 0) {
    return { error: 'Available seats must be a non-negative whole number (0 or greater).' };
  }

  return {
    payload: {
      code: form.code.trim(),
      name: form.name.trim(),
      venue: form.venue.trim(),
      category: form.category.trim(),
      date_time: normalizedDate,
      ticket_price: ticketPrice,
      available_seats: availableSeats,
    },
  };
}

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const { logout } = useAuth();

  const [events, setEvents] = useState<EventResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState<EventFormState>(EMPTY_FORM);
  const [isCreating, setIsCreating] = useState(false);

  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EventFormState>(EMPTY_FORM);
  const [isUpdating, setIsUpdating] = useState(false);

  const [seatInputs, setSeatInputs] = useState<Record<string, string>>({});
  const [addingSeatsEventId, setAddingSeatsEventId] = useState<string | null>(null);

  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);

  const handleRequestError = useCallback(
    (error: unknown, fallback: string) => {
      if (error instanceof ApiError && error.status === 401) {
        logout();
        navigate('/login', { replace: true });
        return;
      }
      setErrorMessage(getErrorMessage(error, fallback));
    },
    [logout, navigate],
  );

  useEffect(() => {
    let cancelled = false;

    async function loadManagedEvents() {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const list = await fetchUpcomingEvents();
        if (!cancelled) {
          setEvents(list);
        }
      } catch (error) {
        if (!cancelled) {
          handleRequestError(error, 'Failed to load events.');
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadManagedEvents();
    return () => {
      cancelled = true;
    };
  }, [handleRequestError]);

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isCreating) {
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);

    const { payload, error } = validateEventForm(createForm);
    if (error || !payload) {
      setErrorMessage(error ?? 'Invalid event details.');
      return;
    }

    setIsCreating(true);
    try {
      const created = await createEvent(payload);
      setEvents((prev) => [...prev, created]);
      setCreateForm(EMPTY_FORM);
      setStatusMessage(`Created event "${created.name}".`);
    } catch (err) {
      handleRequestError(err, 'Failed to create event.');
    } finally {
      setIsCreating(false);
    }
  }

  function startEditing(target: EventResponse) {
    setErrorMessage(null);
    setStatusMessage(null);
    setEditingEventId(target.id);
    setEditForm({
      code: target.code,
      name: target.name,
      venue: target.venue,
      category: target.category,
      dateTime: toDateTimeLocalValue(target.date_time),
      ticketPrice: String(target.ticket_price),
      availableSeats: String(target.available_seats),
    });
  }

  async function handleUpdateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingEventId || isUpdating) {
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);

    const { payload, error } = validateEventForm(editForm);
    if (error || !payload) {
      setErrorMessage(error ?? 'Invalid event details.');
      return;
    }

    setIsUpdating(true);
    try {
      const updated = await updateEvent(editingEventId, payload);
      setEvents((prev) => prev.map((item) => (item.id === editingEventId ? updated : item)));
      setEditingEventId(null);
      setStatusMessage(`Updated event "${updated.name}".`);
    } catch (err) {
      handleRequestError(err, 'Failed to update event.');
    } finally {
      setIsUpdating(false);
    }
  }

  async function handleAddSeats(eventId: string) {
    if (addingSeatsEventId !== null) {
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);

    const rawSeats = (seatInputs[eventId] ?? '').trim();
    const seats = Number(rawSeats);
    if (!rawSeats || Number.isNaN(seats) || !Number.isInteger(seats) || seats <= 0) {
      setErrorMessage('Seats to add must be a whole number greater than 0 (at least 1).');
      return;
    }

    setAddingSeatsEventId(eventId);
    try {
      const updated = await addEventSeats(eventId, { seats });
      setEvents((prev) => prev.map((item) => (item.id === eventId ? updated : item)));
      setSeatInputs((prev) => ({ ...prev, [eventId]: '' }));
      setStatusMessage(`Added ${seats} seats to "${updated.name}".`);
    } catch (err) {
      handleRequestError(err, 'Failed to add seats.');
    } finally {
      setAddingSeatsEventId(null);
    }
  }

  async function handleConfirmDelete(eventId: string) {
    if (deletingEventId !== null) {
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setDeletingEventId(eventId);
    try {
      await deleteEvent(eventId);
      setEvents((prev) => prev.filter((item) => item.id !== eventId));
      setConfirmDeleteEventId(null);
      if (editingEventId === eventId) {
        setEditingEventId(null);
      }
      setStatusMessage('Event deleted successfully.');
    } catch (err) {
      handleRequestError(err, 'Failed to delete event.');
    } finally {
      setDeletingEventId(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <AppHeader
        title="Admin Event Management"
        subtitle="Create, update, expand seat capacity, and delete upcoming events."
      />

      <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {statusMessage && (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            {statusMessage}
          </div>
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Create New Event</h2>
          <form onSubmit={handleCreateSubmit} noValidate className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="create-event-code" className="block text-sm font-medium text-slate-700">
                Event Code
              </label>
              <input
                id="create-event-code"
                type="text"
                value={createForm.code}
                onChange={(e) => setCreateForm((p) => ({ ...p, code: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>

            <div>
              <label htmlFor="create-event-name" className="block text-sm font-medium text-slate-700">
                Event Name
              </label>
              <input
                id="create-event-name"
                type="text"
                value={createForm.name}
                onChange={(e) => setCreateForm((p) => ({ ...p, name: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>

            <div>
              <label htmlFor="create-event-venue" className="block text-sm font-medium text-slate-700">
                Venue
              </label>
              <input
                id="create-event-venue"
                type="text"
                value={createForm.venue}
                onChange={(e) => setCreateForm((p) => ({ ...p, venue: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>

            <div>
              <label htmlFor="create-event-category" className="block text-sm font-medium text-slate-700">
                Category
              </label>
              <input
                id="create-event-category"
                type="text"
                value={createForm.category}
                onChange={(e) => setCreateForm((p) => ({ ...p, category: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>

            <div>
              <label htmlFor="create-event-datetime" className="block text-sm font-medium text-slate-700">
                Date &amp; Time
              </label>
              <input
                id="create-event-datetime"
                type="datetime-local"
                value={createForm.dateTime}
                onChange={(e) => setCreateForm((p) => ({ ...p, dateTime: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>

            <div>
              <label htmlFor="create-event-price" className="block text-sm font-medium text-slate-700">
                Ticket Price
              </label>
              <input
                id="create-event-price"
                type="number"
                step="0.01"
                value={createForm.ticketPrice}
                onChange={(e) => setCreateForm((p) => ({ ...p, ticketPrice: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>

            <div>
              <label htmlFor="create-event-seats" className="block text-sm font-medium text-slate-700">
                Available Seats
              </label>
              <input
                id="create-event-seats"
                type="number"
                step="1"
                value={createForm.availableSeats}
                onChange={(e) => setCreateForm((p) => ({ ...p, availableSeats: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={isCreating}
                className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isCreating ? 'Creating...' : 'Create Event'}
              </button>
            </div>
          </form>
        </section>

        {editingEventId && (
          <section className="rounded-xl border border-indigo-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">Edit Event</h2>
            <form onSubmit={handleUpdateSubmit} noValidate className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="edit-event-code" className="block text-sm font-medium text-slate-700">
                  Edit Event Code
                </label>
                <input
                  id="edit-event-code"
                  type="text"
                  value={editForm.code}
                  onChange={(e) => setEditForm((p) => ({ ...p, code: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="edit-event-name" className="block text-sm font-medium text-slate-700">
                  Edit Event Name
                </label>
                <input
                  id="edit-event-name"
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm((p) => ({ ...p, name: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="edit-event-venue" className="block text-sm font-medium text-slate-700">
                  Edit Venue
                </label>
                <input
                  id="edit-event-venue"
                  type="text"
                  value={editForm.venue}
                  onChange={(e) => setEditForm((p) => ({ ...p, venue: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="edit-event-category" className="block text-sm font-medium text-slate-700">
                  Edit Category
                </label>
                <input
                  id="edit-event-category"
                  type="text"
                  value={editForm.category}
                  onChange={(e) => setEditForm((p) => ({ ...p, category: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="edit-event-datetime" className="block text-sm font-medium text-slate-700">
                  Edit Date &amp; Time
                </label>
                <input
                  id="edit-event-datetime"
                  type="datetime-local"
                  value={editForm.dateTime}
                  onChange={(e) => setEditForm((p) => ({ ...p, dateTime: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="edit-event-price" className="block text-sm font-medium text-slate-700">
                  Edit Ticket Price
                </label>
                <input
                  id="edit-event-price"
                  type="number"
                  step="0.01"
                  value={editForm.ticketPrice}
                  onChange={(e) => setEditForm((p) => ({ ...p, ticketPrice: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label htmlFor="edit-event-seats" className="block text-sm font-medium text-slate-700">
                  Edit Available Seats
                </label>
                <input
                  id="edit-event-seats"
                  type="number"
                  step="1"
                  value={editForm.availableSeats}
                  onChange={(e) => setEditForm((p) => ({ ...p, availableSeats: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="flex items-end gap-2">
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="flex-1 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isUpdating ? 'Saving...' : 'Save Changes'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingEventId(null)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel Edit
                </button>
              </div>
            </form>
          </section>
        )}

        <section aria-label="Managed events" className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Manage Upcoming Events</h2>

          {isLoading && <p className="text-sm font-medium text-slate-600">Loading events...</p>}

          {!isLoading && events.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
              No upcoming events found. Create one above to get started.
            </div>
          )}

          {!isLoading &&
            events.map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900">{item.name}</h3>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-mono text-slate-600">
                        {item.code}
                      </span>
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                        {item.category}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600">
                      {item.venue} · {formatUtcDateTime(item.date_time)} ·{' '}
                      <span className="font-semibold text-slate-900">
                        {formatCurrency(item.ticket_price)}
                      </span>{' '}
                      · <span>{item.available_seats} seats available</span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-end gap-3">
                    <div className="flex items-end gap-2">
                      <div>
                        <label
                          htmlFor={`add-seats-${item.id}`}
                          className="block text-xs font-medium text-slate-600"
                        >
                          Seats to add
                        </label>
                        <input
                          id={`add-seats-${item.id}`}
                          type="number"
                          step="1"
                          value={seatInputs[item.id] ?? ''}
                          onChange={(e) =>
                            setSeatInputs((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="mt-1 w-24 rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={addingSeatsEventId !== null}
                        onClick={() => void handleAddSeats(item.id)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Add Seats
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => startEditing(item)}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-100"
                    >
                      Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteEventId(item.id)}
                      className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-100"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {confirmDeleteEventId === item.id && (
                  <div
                    role="dialog"
                    aria-label="Confirm event deletion"
                    className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                  >
                    <span>Are you sure you want to delete &ldquo;{item.name}&rdquo;?</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={deletingEventId !== null}
                        onClick={() => void handleConfirmDelete(item.id)}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                      >
                        {deletingEventId === item.id ? 'Deleting...' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteEventId(null)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ))}
        </section>
      </main>
    </div>
  );
}
