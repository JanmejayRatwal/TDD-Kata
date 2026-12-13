import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  makeBooking,
  makeEvent,
  makeSampleBookings,
  makeSampleEvents,
  makeTestJwt,
  mockJsonResponse,
  renderApp,
  spyOnFetch,
} from '../../test/testUtils';

function mockBookingsAndEventsFetch(options: {
  bookings?: ReturnType<typeof makeSampleBookings>;
  events?: ReturnType<typeof makeSampleEvents>;
}) {
  const bookings = options.bookings ?? makeSampleBookings();
  const events = options.events ?? makeSampleEvents();

  return spyOnFetch().mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/api/bookings/me')) {
      return mockJsonResponse(200, bookings);
    }
    if (url.endsWith('/api/events')) {
      return mockJsonResponse(200, events);
    }
    return mockJsonResponse(404, { detail: 'Not found.' });
  });
}

describe('My Bookings and Cancellation (/bookings)', () => {
  it('redirects unauthenticated users to /login without calling the backend', async () => {
    const fetchSpy = spyOnFetch();

    renderApp({ route: '/bookings', token: null });

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('fetches GET /api/bookings/me and displays booking details including event, quantity, total price, date, and status', async () => {
    const token = makeTestJwt();
    const events = [
      makeEvent({
        id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        name: 'Tech Summit 2026',
      }),
    ];
    const bookings = [
      makeBooking({
        id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
        event_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        tickets: 3,
        total_price: 298.5,
        status: 'confirmed',
        created_at: '2026-12-13T10:00:00Z',
      }),
      makeBooking({
        id: 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee',
        event_id: 'ffffffff-ffff-ffff-ffff-ffffffffffff',
        tickets: 1,
        total_price: 45,
        status: 'cancelled',
        created_at: '2026-12-10T09:00:00Z',
      }),
    ];

    const fetchSpy = mockBookingsAndEventsFetch({ bookings, events });

    renderApp({ route: '/bookings', token });

    expect(await screen.findByText('Tech Summit 2026')).toBeInTheDocument();
    expect(screen.getByText(/3\s*tickets?/i)).toBeInTheDocument();
    expect(screen.getByText(/298\.50/)).toBeInTheDocument();
    expect(screen.getByText(/confirmed/i)).toBeInTheDocument();
    expect(screen.getByText(/cancelled/i)).toBeInTheDocument();
    expect(screen.getByText(/Dec 13, 2026|2026/i)).toBeInTheDocument();

    const bookingsCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).endsWith('/api/bookings/me'),
    );
    expect(bookingsCalls).toHaveLength(1);
    const headers = new Headers(bookingsCalls[0][1]?.headers);
    expect(headers.get('Authorization')).toBe(`Bearer ${token}`);
  });

  it('shows loading indicator while fetching booking history', async () => {
    const token = makeTestJwt();
    let resolveBookings!: (response: Response) => void;

    spyOnFetch().mockImplementation((input) => {
      if (String(input).endsWith('/api/bookings/me')) {
        return new Promise<Response>((resolve) => {
          resolveBookings = resolve;
        });
      }
      return Promise.resolve(mockJsonResponse(200, makeSampleEvents()));
    });

    renderApp({ route: '/bookings', token });

    expect(screen.getByText(/loading bookings/i)).toBeInTheDocument();

    resolveBookings(mockJsonResponse(200, makeSampleBookings()));

    expect(await screen.findByText(/199\.00/)).toBeInTheDocument();
    expect(screen.queryByText(/loading bookings/i)).not.toBeInTheDocument();
  });

  it('displays empty state when user has no bookings', async () => {
    const token = makeTestJwt();
    mockBookingsAndEventsFetch({ bookings: [] });

    renderApp({ route: '/bookings', token });

    expect(await screen.findByText(/no bookings yet|haven't booked any tickets/i)).toBeInTheDocument();
  });

  it('displays an error alert when fetching booking history fails', async () => {
    const token = makeTestJwt();
    spyOnFetch().mockImplementation(async (input) => {
      if (String(input).endsWith('/api/bookings/me')) {
        return mockJsonResponse(500, { detail: 'Unable to load bookings.' });
      }
      return mockJsonResponse(200, []);
    });

    renderApp({ route: '/bookings', token });

    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to load bookings/i);
  });

  it('cancels a confirmed booking via POST /api/bookings/{id}/cancel and reflects restored event inventory on navigation to /events', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const bookingId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
    const eventId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    let currentSeats = 10;

    const initialBooking = makeBooking({
      id: bookingId,
      event_id: eventId,
      tickets: 2,
      total_price: 199,
      status: 'confirmed',
    });

    const fetchSpy = spyOnFetch().mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/bookings/me')) {
        return mockJsonResponse(200, [initialBooking]);
      }
      if (url.endsWith('/api/events')) {
        return mockJsonResponse(200, [
          makeEvent({ id: eventId, available_seats: currentSeats }),
        ]);
      }
      if (url.endsWith(`/api/bookings/${bookingId}/cancel`) && init?.method === 'POST') {
        currentSeats += 2;
        return mockJsonResponse(200, {
          ...initialBooking,
          status: 'cancelled',
        });
      }
      return mockJsonResponse(404, { detail: 'Not found.' });
    });

    renderApp({ route: '/bookings', token });

    const cancelButton = await screen.findByRole('button', { name: /cancel booking/i });
    await user.click(cancelButton);

    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(
          ([url, init]) =>
            String(url).endsWith(`/api/bookings/${bookingId}/cancel`) && init?.method === 'POST',
        ),
      ).toBe(true);
    });

    expect(await screen.findByText(/cancelled/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel booking/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /browse events|upcoming events|events/i }));
    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/events');
    });
    expect(await screen.findByText(/12 seats available/i)).toBeInTheDocument();
  });

  it('does not show a cancel button on already-cancelled bookings', async () => {
    const token = makeTestJwt();
    mockBookingsAndEventsFetch({
      bookings: [makeBooking({ status: 'cancelled' })],
    });

    renderApp({ route: '/bookings', token });

    expect(await screen.findByText(/cancelled/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancel booking/i })).not.toBeInTheDocument();
  });

  it('displays 403 Forbidden error when attempting to cancel another user booking', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const bookingId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

    spyOnFetch().mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/bookings/me')) {
        return mockJsonResponse(200, [makeBooking({ id: bookingId, status: 'confirmed' })]);
      }
      if (url.endsWith('/api/events')) {
        return mockJsonResponse(200, makeSampleEvents());
      }
      if (url.endsWith(`/api/bookings/${bookingId}/cancel`)) {
        return mockJsonResponse(403, { detail: 'You are not authorized to cancel this booking.' });
      }
      return mockJsonResponse(404, { detail: 'Not found.' });
    });

    renderApp({ route: '/bookings', token });
    await user.click(await screen.findByRole('button', { name: /cancel booking/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/not authorized to cancel/i);
  });

  it('displays 404 Not Found error when cancelling a nonexistent booking', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const bookingId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

    spyOnFetch().mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/bookings/me')) {
        return mockJsonResponse(200, [makeBooking({ id: bookingId, status: 'confirmed' })]);
      }
      if (url.endsWith('/api/events')) {
        return mockJsonResponse(200, makeSampleEvents());
      }
      if (url.endsWith(`/api/bookings/${bookingId}/cancel`)) {
        return mockJsonResponse(404, { detail: 'Booking not found.' });
      }
      return mockJsonResponse(404, { detail: 'Not found.' });
    });

    renderApp({ route: '/bookings', token });
    await user.click(await screen.findByRole('button', { name: /cancel booking/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/booking not found/i);
  });

  it('displays 400 error when cancelling after the event has started and preserves booking status', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const bookingId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

    spyOnFetch().mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/bookings/me')) {
        return mockJsonResponse(200, [makeBooking({ id: bookingId, status: 'confirmed' })]);
      }
      if (url.endsWith('/api/events')) {
        return mockJsonResponse(200, makeSampleEvents());
      }
      if (url.endsWith(`/api/bookings/${bookingId}/cancel`)) {
        return mockJsonResponse(400, {
          detail: 'Cannot cancel a booking after the event has started.',
        });
      }
      return mockJsonResponse(404, { detail: 'Not found.' });
    });

    renderApp({ route: '/bookings', token });
    const bookingCard = (await screen.findByRole('button', { name: /cancel booking/i })).closest('article')!;
    await user.click(within(bookingCard).getByRole('button', { name: /cancel booking/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/already started|after the event has started/i);
    expect(within(bookingCard).getByText(/confirmed/i)).toBeInTheDocument();
  });

  it('handles 409 Conflict on repeated cancellation and network/500 errors gracefully', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const bookingId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
    let attempt = 0;

    spyOnFetch().mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/bookings/me')) {
        return mockJsonResponse(200, [makeBooking({ id: bookingId, status: 'confirmed' })]);
      }
      if (url.endsWith('/api/events')) {
        return mockJsonResponse(200, makeSampleEvents());
      }
      if (url.endsWith(`/api/bookings/${bookingId}/cancel`)) {
        attempt += 1;
        if (attempt === 1) {
          return mockJsonResponse(409, { detail: 'Booking is already cancelled.' });
        }
        return Promise.reject(new TypeError('Failed to fetch'));
      }
      return mockJsonResponse(404, { detail: 'Not found.' });
    });

    renderApp({ route: '/bookings', token });
    const cancelBtn = await screen.findByRole('button', { name: /cancel booking/i });
    await user.click(cancelBtn);

    expect(await screen.findByRole('alert')).toHaveTextContent(/already cancelled/i);

    await user.click(screen.getByRole('button', { name: /cancel booking/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to connect|try again/i);
  });

  it('prevents duplicate cancellation requests while cancellation is in progress', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const bookingId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
    let resolveCancel!: (response: Response) => void;

    const fetchSpy = spyOnFetch().mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/api/bookings/me')) {
        return Promise.resolve(
          mockJsonResponse(200, [makeBooking({ id: bookingId, status: 'confirmed' })]),
        );
      }
      if (url.endsWith('/api/events')) {
        return Promise.resolve(mockJsonResponse(200, makeSampleEvents()));
      }
      return new Promise<Response>((resolve) => {
        resolveCancel = resolve;
      });
    });

    renderApp({ route: '/bookings', token });
    const cancelButton = await screen.findByRole('button', { name: /cancel booking/i });
    await user.click(cancelButton);

    expect(cancelButton).toBeDisabled();
    await user.click(cancelButton);

    const cancelCalls = fetchSpy.mock.calls.filter(([url]) =>
      String(url).endsWith(`/api/bookings/${bookingId}/cancel`),
    );
    expect(cancelCalls).toHaveLength(1);

    resolveCancel(mockJsonResponse(200, makeBooking({ id: bookingId, status: 'cancelled' })));
    expect(await screen.findByText(/cancelled/i)).toBeInTheDocument();
  });
});
