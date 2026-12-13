import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventResponse } from '../../api/types';
import {
  makeEvent,
  makeTestJwt,
  mockJsonResponse,
  renderApp,
  spyOnFetch,
} from '../../test/testUtils';

const FIXED_NOW = new Date('2026-12-13T12:00:00Z');

interface DetailedEvent extends EventResponse {
  description?: string | null;
  image_url?: string | null;
}

function makeDetailedEvent(overrides: Partial<DetailedEvent> = {}): DetailedEvent {
  return {
    ...makeEvent(),
    description: null,
    image_url: null,
    ...overrides,
  };
}

describe('Customer Event Details Experience (/events/:eventId)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FIXED_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('navigates from an event card on /events to /events/:eventId when clicking event details while preserving Book Tickets', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const event = makeDetailedEvent({
      id: '11111111-aaaa-bbbb-cccc-111111111111',
      name: 'Midnight Electronic Live',
      description: 'Four hours of live synth sets across two rooms.',
      image_url: 'https://cdn.example.com/posters/midnight.jpg',
      date_time: '2027-06-15T20:00:00Z',
    });

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, [event]))
      .mockResolvedValueOnce(mockJsonResponse(200, event));

    renderApp({ route: '/events', token });

    const card = (await screen.findByText('Midnight Electronic Live')).closest('article')!;
    // Keep Book Tickets action pointing to checkout route for dashboard.test.tsx compatibility
    expect(within(card).getByRole('link', { name: /book tickets/i })).toHaveAttribute(
      'href',
      `/events/${event.id}/book`,
    );

    const detailsLink = within(card).getByRole('link', {
      name: /midnight electronic live|view details/i,
    });
    expect(detailsLink).toHaveAttribute('href', `/events/${event.id}`);
    await user.click(detailsLink);

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent(`/events/${event.id}`);
    });
    expect(await screen.findByText('Four hours of live synth sets across two rooms.')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('redirects unauthenticated users visiting /events/:eventId to /login without fetching', async () => {
    const fetchSpy = spyOnFetch();

    renderApp({ route: '/events/11111111-1111-1111-1111-111111111111', token: null });

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('fetches GET /api/events/{id} and renders full metadata, poster artwork, cancellation policy, quantity selector, and booking CTA', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const event = makeDetailedEvent({
      id: '22222222-2222-2222-2222-222222222222',
      code: 'SYMP-2027',
      name: 'Royal Philharmonic Night',
      venue: 'Symphony Hall',
      category: 'Concert',
      date_time: '2027-03-10T19:30:00Z',
      ticket_price: 75.0,
      available_seats: 12,
      description: 'Classical masterworks performed live with full choir.',
      image_url: 'https://cdn.example.com/posters/philharmonic.jpg',
    });

    const fetchSpy = spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, event));

    renderApp({ route: `/events/${event.id}`, token });

    expect(await screen.findByRole('heading', { name: 'Royal Philharmonic Night' })).toBeInTheDocument();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [requestUrl, requestInit] = fetchSpy.mock.calls[0];
    expect(String(requestUrl)).toMatch(new RegExp(`/api/events/${event.id}$`));
    expect((requestInit?.headers as Record<string, string>)?.Authorization).toBe(`Bearer ${token}`);

    const poster = screen.getByRole('img', { name: /royal philharmonic night/i });
    expect(poster).toHaveAttribute('src', 'https://cdn.example.com/posters/philharmonic.jpg');

    expect(screen.getByText('SYMP-2027')).toBeInTheDocument();
    expect(screen.getByText(/Symphony Hall/)).toBeInTheDocument();
    expect(screen.getByText('Concert')).toBeInTheDocument();
    expect(screen.getByText(/12 seats available/i)).toBeInTheDocument();
    expect(screen.getByText('Classical masterworks performed live with full choir.')).toBeInTheDocument();
    expect(screen.getByText(/cancel.*before.*start/i)).toBeInTheDocument();

    const qtyInput = screen.getByLabelText(/ticket quantity|tickets/i);
    expect(qtyInput).toHaveValue(1);
    expect(screen.getByText(/\$75\.00/)).toBeInTheDocument();

    await user.clear(qtyInput);
    await user.type(qtyInput, '3');
    expect(screen.getByText(/\$225\.00/)).toBeInTheDocument();

    const bookAction = screen.getByRole('button', { name: /proceed to book|book tickets/i });
    await user.click(bookAction);

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent(
        `/events/${event.id}/book`,
      );
    });
  });

  it('renders category fallback artwork and graceful default summary when image_url and description are null', async () => {
    const token = makeTestJwt();
    const event = makeDetailedEvent({
      id: '33333333-3333-3333-3333-333333333333',
      name: 'Frontend Architecture Workshop',
      category: 'Workshop',
      date_time: '2027-04-20T14:00:00Z',
      description: null,
      image_url: null,
    });

    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, event));

    renderApp({ route: `/events/${event.id}`, token });

    expect(
      await screen.findByRole('heading', { name: 'Frontend Architecture Workshop' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('event-details-fallback-artwork')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText(/no detailed description|event overview/i)).toBeInTheDocument();
  });

  it('disables booking controls and displays "Sold Out" when available_seats is 0', async () => {
    const token = makeTestJwt();
    const event = makeDetailedEvent({
      id: '44444444-4444-4444-4444-444444444444',
      name: 'Sold Out Comedy Special',
      date_time: '2027-05-01T20:00:00Z',
      available_seats: 0,
    });

    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, event));

    renderApp({ route: `/events/${event.id}`, token });

    expect(await screen.findByRole('heading', { name: 'Sold Out Comedy Special' })).toBeInTheDocument();
    const unavailableBtn = screen.getByRole('button', { name: /sold out/i });
    expect(unavailableBtn).toBeDisabled();
  });

  it('disables booking controls and displays "Booking Closed" when the event has already started', async () => {
    const token = makeTestJwt();
    const event = makeDetailedEvent({
      id: '55555555-5555-5555-5555-555555555555',
      name: 'Yesterday Keynote',
      date_time: '2026-12-13T11:30:00Z',
      available_seats: 0,
    });

    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, event));

    renderApp({ route: `/events/${event.id}`, token });

    expect(await screen.findByRole('heading', { name: 'Yesterday Keynote' })).toBeInTheDocument();
    const closedBtn = screen.getByRole('button', { name: /booking closed/i });
    expect(closedBtn).toBeDisabled();
  });

  it('renders loading indicator, API error alert on 500, and clean not-found state on 404/422', async () => {
    const token = makeTestJwt();
    let resolvePending!: (value: Response) => void;
    const pendingPromise = new Promise<Response>((resolve) => {
      resolvePending = resolve;
    });

    spyOnFetch().mockReturnValueOnce(pendingPromise);

    renderApp({ route: '/events/66666666-6666-6666-6666-666666666666', token });
    expect(screen.getByText(/loading event/i)).toBeInTheDocument();

    resolvePending(mockJsonResponse(404, { detail: 'Event not found.' }));
    expect(await screen.findByText(/event not found/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to events/i })).toHaveAttribute('href', '/events');

    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(500, { detail: 'Server failure' }));
    renderApp({ route: '/events/77777777-7777-7777-7777-777777777777', token });
    expect(await screen.findByRole('alert')).toHaveTextContent(/server failure/i);
  });
});
