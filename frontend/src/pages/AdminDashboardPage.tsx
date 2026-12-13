import { useEffect, useState, type FormEvent } from 'react';
import {
  addEventSeats,
  createEvent,
  deleteEvent,
  fetchUpcomingEvents,
  updateEvent,
} from '../api/events';
import type { EventResponse } from '../api/types';
import {
  AdminEventForm,
  EMPTY_EVENT_FORM,
  toDateTimeLocalValue,
  validateEventForm,
  type EventFormState,
} from '../components/AdminEventForm';
import { AppHeader } from '../components/AppHeader';
import { ErrorAlert } from '../components/ErrorAlert';
import { useApiErrorHandler } from '../hooks/useApiErrorHandler';
import { formatCurrency, formatUtcDateTime } from '../utils/formatters';

export function AdminDashboardPage() {
  const { handleApiError } = useApiErrorHandler();

  const [events, setEvents] = useState<EventResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState<EventFormState>(EMPTY_EVENT_FORM);
  const [isCreating, setIsCreating] = useState(false);

  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<EventFormState>(EMPTY_EVENT_FORM);
  const [isUpdating, setIsUpdating] = useState(false);

  const [seatInputs, setSeatInputs] = useState<Record<string, string>>({});
  const [addingSeatsEventId, setAddingSeatsEventId] = useState<string | null>(null);

  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);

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
          const message = handleApiError(error, 'Failed to load events.');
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

    void loadManagedEvents();
    return () => {
      cancelled = true;
    };
  }, [handleApiError]);

  function reportRequestError(error: unknown, fallback: string) {
    const message = handleApiError(error, fallback);
    if (message !== null) {
      setErrorMessage(message);
    }
  }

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
      setCreateForm(EMPTY_EVENT_FORM);
      setStatusMessage(`Created event "${created.name}".`);
    } catch (err) {
      reportRequestError(err, 'Failed to create event.');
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
      reportRequestError(err, 'Failed to update event.');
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
      reportRequestError(err, 'Failed to add seats.');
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
      reportRequestError(err, 'Failed to delete event.');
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
        <ErrorAlert message={errorMessage} />

        {statusMessage && (
          <div
            role="status"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
          >
            {statusMessage}
          </div>
        )}

        <AdminEventForm
          mode="create"
          value={createForm}
          isSubmitting={isCreating}
          onChange={setCreateForm}
          onSubmit={handleCreateSubmit}
        />

        {editingEventId && (
          <AdminEventForm
            mode="edit"
            value={editForm}
            isSubmitting={isUpdating}
            onChange={setEditForm}
            onSubmit={handleUpdateSubmit}
            onCancel={() => setEditingEventId(null)}
          />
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
