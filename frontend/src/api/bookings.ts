import { apiRequest } from './client';
import type { BookingCreatePayload, BookingResponse } from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validates that a decoded JSON entry conforms to the backend BookingRead schema. */
export function isValidBooking(value: unknown): value is BookingResponse {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.user_id === 'string' &&
    typeof value.event_id === 'string' &&
    typeof value.tickets === 'number' &&
    Number.isInteger(value.tickets) &&
    typeof value.total_price === 'number' &&
    Number.isFinite(value.total_price) &&
    (value.status === 'confirmed' || value.status === 'cancelled') &&
    typeof value.created_at === 'string'
  );
}

/** Books tickets for an event via POST /api/events/{eventId}/book. */
export async function bookEventTickets(
  eventId: string,
  payload: BookingCreatePayload,
): Promise<BookingResponse> {
  const response = await apiRequest<unknown>(`/api/events/${eventId}/book`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!isValidBooking(response)) {
    throw new Error('Received invalid booking data from the server.');
  }
  return response;
}

/** Fetches the authenticated user's booking history via GET /api/bookings/me. */
export async function fetchMyBookings(): Promise<BookingResponse[]> {
  const payload = await apiRequest<unknown>('/api/bookings/me');
  if (!Array.isArray(payload) || !payload.every(isValidBooking)) {
    throw new Error('Received invalid or unexpected booking history data from the server.');
  }
  return payload;
}

/** Cancels a confirmed booking owned by the current user via POST /api/bookings/{bookingId}/cancel. */
export async function cancelBooking(bookingId: string): Promise<BookingResponse> {
  const response = await apiRequest<unknown>(`/api/bookings/${bookingId}/cancel`, {
    method: 'POST',
  });
  if (!isValidBooking(response)) {
    throw new Error('Received invalid booking data from the server.');
  }
  return response;
}
