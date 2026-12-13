import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACCESS_TOKEN_STORAGE_KEY } from '../../api/client';
import type { BookingResponse, EventResponse } from '../../api/types';
import {
  makeEvent,
  makeTestJwt,
  mockJsonResponse,
  mockNoContentResponse,
  renderApp,
  spyOnFetch,
} from '../../test/testUtils';

describe('End-to-End Frontend Integration Journeys', () => {
  it('supports registration -> login -> search -> booking -> booking history -> cancellation -> restored inventory', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt({ sub: '11111111-1111-1111-1111-111111111111' });

    const eventsStore: EventResponse[] = [
      makeEvent({
        id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
        code: 'SUMMIT-27',
        name: 'Tech Summit 2027',
        venue: 'Grand Arena',
        category: 'Conference',
        ticket_price: 50,
        available_seats: 10,
      }),
      makeEvent({
        id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        code: 'JAZZ-27',
        name: 'Midnight Jazz',
        venue: 'Blue Note',
        category: 'Concert',
        ticket_price: 30,
        available_seats: 20,
      }),
    ];
    const bookingsStore: BookingResponse[] = [];

    spyOnFetch().mockImplementation(async (input, init) => {
      const url = new URL(String(input));

      if (url.pathname === '/api/auth/register' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return mockJsonResponse(201, {
          id: '11111111-1111-1111-1111-111111111111',
          name: body.name,
          email: body.email,
        });
      }

      if (url.pathname === '/api/auth/login' && init?.method === 'POST') {
        return mockJsonResponse(200, { access_token: token, token_type: 'bearer' });
      }

      if (url.pathname === '/api/events' && (!init?.method || init.method === 'GET')) {
        return mockJsonResponse(200, eventsStore.map((e) => ({ ...e })));
      }

      if (url.pathname === '/api/events/search') {
        const nameTerm = (url.searchParams.get('name') ?? '').toLowerCase();
        const matches = eventsStore.filter((e) => e.name.toLowerCase().includes(nameTerm));
        return mockJsonResponse(200, matches.map((e) => ({ ...e })));
      }

      if (url.pathname === `/api/events/${eventsStore[0].id}/book` && init?.method === 'POST') {
        const { tickets } = JSON.parse(String(init.body)) as { tickets: number };
        eventsStore[0].available_seats -= tickets;
        const createdBooking: BookingResponse = {
          id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
          user_id: '11111111-1111-1111-1111-111111111111',
          event_id: eventsStore[0].id,
          tickets,
          total_price: eventsStore[0].ticket_price * tickets,
          status: 'confirmed',
          created_at: '2026-12-13T12:00:00Z',
        };
        bookingsStore.push(createdBooking);
        return mockJsonResponse(201, createdBooking);
      }

      if (url.pathname === '/api/bookings/me') {
        return mockJsonResponse(200, bookingsStore.map((b) => ({ ...b })));
      }

      if (
        url.pathname === '/api/bookings/dddddddd-dddd-dddd-dddd-dddddddddddd/cancel' &&
        init?.method === 'POST'
      ) {
        bookingsStore[0].status = 'cancelled';
        eventsStore[0].available_seats += bookingsStore[0].tickets;
        return mockJsonResponse(200, { ...bookingsStore[0] });
      }

      return mockJsonResponse(404, { detail: 'Not found.' });
    });

    // 1. Register
    renderApp({ route: '/register' });
    await user.type(screen.getByLabelText(/name/i), 'Alice');
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /register/i }));

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });

    // 2. Login
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /log in/i }));

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/events');
    });
    expect(await screen.findByText('Tech Summit 2027')).toBeInTheDocument();

    // 3. Search and select event
    await user.type(screen.getByLabelText(/event name/i), 'Summit');
    await user.click(screen.getByRole('button', { name: /search/i }));
    await waitFor(() => {
      expect(screen.queryByText('Midnight Jazz')).not.toBeInTheDocument();
    });

    const bookAction =
      screen.queryByRole('link', { name: /book/i }) ??
      screen.getByRole('button', { name: /book/i });
    await user.click(bookAction);

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent(
        `/events/${eventsStore[0].id}/book`,
      );
    });

    // 4. Book 2 tickets
    const qtyInput = await screen.findByLabelText(/tickets|quantity/i);
    await user.clear(qtyInput);
    await user.type(qtyInput, '2');
    await user.click(screen.getByRole('button', { name: /confirm booking|book tickets/i }));

    expect(await screen.findByText(/booking confirmed|confirmed/i)).toBeInTheDocument();
    expect(screen.getByText(/8 seats available|available seats:\s*8/i)).toBeInTheDocument();

    // 5. View Booking History and cancel booking
    await user.click(screen.getByRole('link', { name: /my tickets|my bookings/i }));
    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/bookings');
    });
    expect(await screen.findByText('Tech Summit 2027')).toBeInTheDocument();
    expect(screen.getByText(/100\.00/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /cancel booking/i }));
    expect(await screen.findByText(/cancelled/i)).toBeInTheDocument();

    // 6. Verify restored seats back in dashboard
    await user.click(screen.getByRole('link', { name: /upcoming events|browse events|events/i }));
    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/events');
    });
    const summitCard = (await screen.findByText('Tech Summit 2027')).closest('article')!;
    expect(within(summitCard).getByText(/10 seats available/i)).toBeInTheDocument();
  });

  it('reflects admin event create, update, seat addition, and deletion on the user dashboard', async () => {
    const user = userEvent.setup();
    const adminToken = makeTestJwt({ is_admin: true });
    const eventsStore: EventResponse[] = [];
    const createdId = '77777777-7777-7777-7777-777777777777';

    spyOnFetch().mockImplementation(async (input, init) => {
      const url = new URL(String(input));

      if (url.pathname === '/api/events' && (!init?.method || init.method === 'GET')) {
        return mockJsonResponse(200, eventsStore.map((e) => ({ ...e })));
      }

      if (url.pathname === '/api/events' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        const created: EventResponse = { id: createdId, ...body };
        eventsStore.push(created);
        return mockJsonResponse(201, created);
      }

      if (url.pathname === `/api/events/${createdId}` && init?.method === 'PUT') {
        const body = JSON.parse(String(init.body));
        eventsStore[0] = { id: createdId, ...body };
        return mockJsonResponse(200, eventsStore[0]);
      }

      if (url.pathname === `/api/events/${createdId}/add-seats` && init?.method === 'POST') {
        const { seats } = JSON.parse(String(init.body)) as { seats: number };
        eventsStore[0].available_seats += seats;
        return mockJsonResponse(200, { ...eventsStore[0] });
      }

      if (url.pathname === `/api/events/${createdId}` && init?.method === 'DELETE') {
        eventsStore.splice(0, 1);
        return mockNoContentResponse();
      }

      return mockJsonResponse(404, { detail: 'Not found.' });
    });

    renderApp({ route: '/admin', token: adminToken });
    await screen.findByRole('heading', { name: /admin/i });

    // Create
    await user.type(screen.getByLabelText(/event code/i), 'GALA-27');
    await user.type(screen.getByLabelText(/event name/i), 'Spring Gala');
    await user.type(screen.getByLabelText(/venue/i), 'City Hall');
    await user.type(screen.getByLabelText(/category/i), 'Gala');
    await user.type(screen.getByLabelText(/date.*time/i), '2027-05-01T19:00');
    await user.type(screen.getByLabelText(/ticket price/i), '80');
    await user.type(screen.getByLabelText(/available seats/i), '40');
    await user.click(screen.getByRole('button', { name: /create event/i }));
    expect(await screen.findByText('Spring Gala')).toBeInTheDocument();

    // Update
    const row = screen.getByText('Spring Gala').closest<HTMLElement>('article, tr, li')!;
    await user.click(within(row).getByRole('button', { name: /edit/i }));
    const editName = screen.getByLabelText(/edit event name/i);
    await user.clear(editName);
    await user.type(editName, 'Spring Charity Gala');
    await user.click(screen.getByRole('button', { name: /save changes|update event/i }));
    expect(await screen.findByText('Spring Charity Gala')).toBeInTheDocument();

    // Add seats
    const updatedRow = screen.getByText('Spring Charity Gala').closest<HTMLElement>('article, tr, li')!;
    await user.type(within(updatedRow).getByLabelText(/seats to add|add seats/i), '10');
    await user.click(within(updatedRow).getByRole('button', { name: /add seats/i }));
    expect(await within(updatedRow).findByText(/50/)).toBeInTheDocument();

    // Verify in user dashboard
    await user.click(screen.getByRole('link', { name: /events dashboard|upcoming events|events/i }));
    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/events');
    });
    expect(await screen.findByText('Spring Charity Gala')).toBeInTheDocument();
    expect(screen.getByText(/50 seats available/i)).toBeInTheDocument();

    // Return to admin, delete event, and verify removal on user dashboard
    await user.click(screen.getByRole('link', { name: /admin/i }));
    const rowToDelete = (await screen.findByText('Spring Charity Gala')).closest<HTMLElement>('article, tr, li')!;
    await user.click(within(rowToDelete).getByRole('button', { name: /^delete$/i }));
    await user.click(screen.getByRole('button', { name: /confirm delete/i }));
    await waitFor(() => {
      expect(screen.queryByText('Spring Charity Gala')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('link', { name: /events dashboard|upcoming events|events/i }));
    expect(await screen.findByText(/no upcoming events/i)).toBeInTheDocument();
  });

  it('enforces auth boundaries and exposes semantic landmarks for accessibility and responsive layouts', async () => {
    const token = makeTestJwt();
    spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(401, { detail: 'Invalid or expired authentication token.' }),
    );

    renderApp({ route: '/bookings', token });

    // Expired/invalid backend session redirects to /login and clears token
    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
    expect(window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBeNull();

    // Essential semantic accessibility landmarks on login view
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
  });
});
