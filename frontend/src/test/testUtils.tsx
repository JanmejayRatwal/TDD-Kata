import { render, type RenderResult } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import { AppRoutes } from '../App';
import { ACCESS_TOKEN_STORAGE_KEY } from '../api/client';
import type { BookingResponse, EventResponse } from '../api/types';

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="location-display">{`${location.pathname}${location.search}`}</div>;
}

export interface RenderAppOptions {
  route?: string;
  token?: string | null;
}

/**
 * Renders the router tree at an isolated initial route and optional persisted JWT.
 */
export function renderApp(options: RenderAppOptions = {}): RenderResult {
  const { route = '/', token = null } = options;

  if (token !== null) {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
  }

  return render(
    <MemoryRouter initialEntries={[route]}>
      <AppRoutes />
      <LocationDisplay />
    </MemoryRouter>,
  );
}

function toBase64Url(value: object): string {
  const json = JSON.stringify(value);
  return btoa(json).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/**
 * Creates a syntactically valid unsigned test JWT string matching backend claim keys.
 */
export function makeTestJwt(
  overrides: { sub?: string; exp?: number; iat?: number; is_admin?: boolean } = {},
): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = toBase64Url({ alg: 'HS256', typ: 'JWT' });
  const claims: Record<string, unknown> = {
    sub: overrides.sub ?? '11111111-1111-1111-1111-111111111111',
    iat: overrides.iat ?? nowSeconds,
    exp: overrides.exp ?? nowSeconds + 1800,
  };
  if (overrides.is_admin !== undefined) {
    claims.is_admin = overrides.is_admin;
  }
  const payload = toBase64Url(claims);
  return `${header}.${payload}.test-signature`;
}

export function makeExpiredTestJwt(): string {
  const pastSeconds = Math.floor(Date.now() / 1000) - 3600;
  return makeTestJwt({ exp: pastSeconds, iat: pastSeconds - 1800 });
}

export function mockJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export function mockNoContentResponse(): Response {
  return new Response(null, { status: 204 });
}

export function makeBooking(overrides: Partial<BookingResponse> = {}): BookingResponse {
  return {
    id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
    user_id: '11111111-1111-1111-1111-111111111111',
    event_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    tickets: 2,
    total_price: 199,
    status: 'confirmed',
    created_at: '2026-12-13T10:00:00Z',
    ...overrides,
  };
}

export function makeSampleBookings(): BookingResponse[] {
  return [
    makeBooking(),
    makeBooking({
      id: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
      event_id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      tickets: 1,
      total_price: 45,
      status: 'cancelled',
      created_at: '2026-12-12T15:30:00Z',
    }),
  ];
}

export function makeEvent(overrides: Partial<EventResponse> = {}): EventResponse {
  return {
    id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    code: 'TECH-2026',
    name: 'Tech Summit 2026',
    venue: 'Madison Square Garden',
    category: 'Conference',
    date_time: '2027-06-15T18:30:00Z',
    ticket_price: 99.5,
    available_seats: 120,
    ...overrides,
  };
}

export function makeSampleEvents(): EventResponse[] {
  return [
    makeEvent(),
    makeEvent({
      id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      code: 'ROCK-2026',
      name: 'Indie Rock Night',
      venue: 'Beacon Theatre',
      category: 'Concert',
      date_time: '2027-07-20T20:00:00Z',
      ticket_price: 45,
      available_seats: 50,
    }),
  ];
}

export function spyOnFetch() {
  return vi.spyOn(globalThis, 'fetch');
}
