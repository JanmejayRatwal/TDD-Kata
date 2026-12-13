import { render, type RenderResult } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { vi } from 'vitest';
import { AppRoutes } from '../App';
import { ACCESS_TOKEN_STORAGE_KEY } from '../api/client';
import type { EventResponse } from '../api/types';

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
export function makeTestJwt(overrides: { sub?: string; exp?: number; iat?: number } = {}): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = toBase64Url({ alg: 'HS256', typ: 'JWT' });
  const payload = toBase64Url({
    sub: overrides.sub ?? '11111111-1111-1111-1111-111111111111',
    iat: overrides.iat ?? nowSeconds,
    exp: overrides.exp ?? nowSeconds + 1800,
  });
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
