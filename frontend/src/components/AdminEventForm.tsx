import type { FormEvent } from 'react';
import type { EventWritePayload } from '../api/types';

export interface EventFormState {
  code: string;
  name: string;
  venue: string;
  category: string;
  dateTime: string;
  ticketPrice: string;
  availableSeats: string;
}

export const EMPTY_EVENT_FORM: EventFormState = {
  code: '',
  name: '',
  venue: '',
  category: '',
  dateTime: '',
  ticketPrice: '',
  availableSeats: '',
};

export function toDateTimeLocalValue(isoDateTime: string): string {
  return isoDateTime.slice(0, 16);
}

function normalizeDateTimeForBackend(rawDateTime: string): string {
  const trimmed = rawDateTime.trim();
  // Normalize HTML datetime-local (YYYY-MM-DDTHH:mm) to UTC ISO expected by FastAPI.
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00Z`;
  }
  return trimmed;
}

export function validateEventForm(
  form: EventFormState,
): { payload?: EventWritePayload; error?: string } {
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

export interface AdminEventFormProps {
  mode: 'create' | 'edit';
  value: EventFormState;
  isSubmitting: boolean;
  onChange: (next: EventFormState) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel?: () => void;
}

const INPUT_CLASS =
  'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20';

/**
 * Shared create/edit event form used in AdminDashboardPage to avoid duplicating
 * identical field markup and validation rules.
 */
export function AdminEventForm({
  mode,
  value,
  isSubmitting,
  onChange,
  onSubmit,
  onCancel,
}: AdminEventFormProps) {
  const isEdit = mode === 'edit';
  const idPrefix = isEdit ? 'edit-event' : 'create-event';
  const labelPrefix = isEdit ? 'Edit ' : '';

  function updateField<K extends keyof EventFormState>(field: K, fieldValue: string) {
    onChange({ ...value, [field]: fieldValue });
  }

  const submitLabel = isEdit
    ? isSubmitting
      ? 'Saving...'
      : 'Save Changes'
    : isSubmitting
      ? 'Creating...'
      : 'Create Event';

  return (
    <section
      className={`rounded-xl border bg-white p-6 shadow-sm ${
        isEdit ? 'border-indigo-200' : 'border-slate-200'
      }`}
    >
      <h2 className="text-lg font-semibold text-slate-900">
        {isEdit ? 'Edit Event' : 'Create New Event'}
      </h2>

      <form
        onSubmit={onSubmit}
        noValidate
        className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div>
          <label htmlFor={`${idPrefix}-code`} className="block text-sm font-medium text-slate-700">
            {`${labelPrefix}Event Code`}
          </label>
          <input
            id={`${idPrefix}-code`}
            type="text"
            value={value.code}
            onChange={(e) => updateField('code', e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-name`} className="block text-sm font-medium text-slate-700">
            {`${labelPrefix}Event Name`}
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            value={value.name}
            onChange={(e) => updateField('name', e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-venue`} className="block text-sm font-medium text-slate-700">
            {`${labelPrefix}Venue`}
          </label>
          <input
            id={`${idPrefix}-venue`}
            type="text"
            value={value.venue}
            onChange={(e) => updateField('venue', e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-category`}
            className="block text-sm font-medium text-slate-700"
          >
            {`${labelPrefix}Category`}
          </label>
          <input
            id={`${idPrefix}-category`}
            type="text"
            value={value.category}
            onChange={(e) => updateField('category', e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-datetime`}
            className="block text-sm font-medium text-slate-700"
          >
            {`${labelPrefix}Date & Time`}
          </label>
          <input
            id={`${idPrefix}-datetime`}
            type="datetime-local"
            value={value.dateTime}
            onChange={(e) => updateField('dateTime', e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-price`} className="block text-sm font-medium text-slate-700">
            {`${labelPrefix}Ticket Price`}
          </label>
          <input
            id={`${idPrefix}-price`}
            type="number"
            step="0.01"
            value={value.ticketPrice}
            onChange={(e) => updateField('ticketPrice', e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-seats`} className="block text-sm font-medium text-slate-700">
            {`${labelPrefix}Available Seats`}
          </label>
          <input
            id={`${idPrefix}-seats`}
            type="number"
            step="1"
            value={value.availableSeats}
            onChange={(e) => updateField('availableSeats', e.target.value)}
            className={INPUT_CLASS}
          />
        </div>

        <div className="flex items-end gap-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex-1 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitLabel}
          </button>
          {isEdit && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel Edit
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
