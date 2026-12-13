import { apiRequest } from './client';
import type { EventResponse, EventSearchParams } from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validates that a decoded JSON entry conforms to the backend EventRead schema. */
export function isValidEvent(value: unknown): value is EventResponse {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value.code === 'string' &&
    typeof value.name === 'string' &&
    typeof value.venue === 'string' &&
    typeof value.category === 'string' &&
    typeof value.date_time === 'string' &&
    typeof value.ticket_price === 'number' &&
    Number.isFinite(value.ticket_price) &&
    typeof value.available_seats === 'number' &&
    Number.isInteger(value.available_seats)
  );
}

/** Ensures the API returned a well-formed list of EventRead objects. */
export function parseEventsResponse(payload: unknown): EventResponse[] {
  if (!Array.isArray(payload) || !payload.every(isValidEvent)) {
    throw new Error('Received invalid or unexpected event data from the server.');
  }
  return payload;
}

function formatDateFilterBoundary(rawDate: string, boundary: 'start' | 'end'): string {
  const trimmed = rawDate.trim();
  // Expand date-only picker values (YYYY-MM-DD) into inclusive UTC day bounds for FastAPI datetime parsing.
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return boundary === 'start' ? `${trimmed}T00:00:00Z` : `${trimmed}T23:59:59Z`;
  }
  return trimmed;
}

/** Constructs URLSearchParams matching GET /api/events/search while omitting empty values. */
export function buildEventSearchQuery(params: EventSearchParams): string {
  const query = new URLSearchParams();

  if (params.name?.trim()) {
    query.set('name', params.name.trim());
  }
  if (params.venue?.trim()) {
    query.set('venue', params.venue.trim());
  }
  if (params.category?.trim()) {
    query.set('category', params.category.trim());
  }
  if (params.start_date?.trim()) {
    query.set('start_date', formatDateFilterBoundary(params.start_date, 'start'));
  }
  if (params.end_date?.trim()) {
    query.set('end_date', formatDateFilterBoundary(params.end_date, 'end'));
  }
  if (params.min_price !== undefined && String(params.min_price).trim() !== '') {
    query.set('min_price', String(params.min_price).trim());
  }
  if (params.max_price !== undefined && String(params.max_price).trim() !== '') {
    query.set('max_price', String(params.max_price).trim());
  }

  return query.toString();
}

/** Fetches upcoming events from GET /api/events. */
export async function fetchUpcomingEvents(): Promise<EventResponse[]> {
  const payload = await apiRequest<unknown>('/api/events');
  return parseEventsResponse(payload);
}

/** Searches and filters upcoming events via GET /api/events/search. */
export async function searchEvents(params: EventSearchParams): Promise<EventResponse[]> {
  const queryString = buildEventSearchQuery(params);
  const path = queryString ? `/api/events/search?${queryString}` : '/api/events/search';
  const payload = await apiRequest<unknown>(path);
  return parseEventsResponse(payload);
}
