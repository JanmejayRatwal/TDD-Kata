import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  makeBooking,
  makeEvent,
  makeTestJwt,
  mockJsonResponse,
  renderApp,
  spyOnFetch,
} from '../../test/testUtils';

const EVENT_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

describe('Ticket Booking (/events/:eventId/book)', () => {
  it('redirects unauthenticated users to /login without fetching events', async () => {
    const fetchSpy = spyOnFetch();

    renderApp({ route: `/events/${EVENT_ID}/book`, token: null });

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('fetches and displays the selected event details and available seat count', async () => {
    const token = makeTestJwt();
    const event = makeEvent({
      id: EVENT_ID,
      code: 'TECH-2026',
      name: 'Tech Summit 2026',
      venue: 'Madison Square Garden',
      category: 'Conference',
      ticket_price: 99.5,
      available_seats: 120,
    });

    const fetchSpy = spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, [event]));

    renderApp({ route: `/events/${EVENT_ID}/book`, token });

    expect(await screen.findByText('Tech Summit 2026')).toBeInTheDocument();
    expect(screen.getByText(/TECH-2026/)).toBeInTheDocument();
    expect(screen.getByText(/Madison Square Garden/)).toBeInTheDocument();
    expect(screen.getByText(/Conference/)).toBeInTheDocument();
    expect(screen.getByText(/99\.50/)).toBeInTheDocument();
    expect(screen.getByText(/120/)).toBeInTheDocument();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toMatch(/\/api\/events$/);
  });

  it('shows a loading indicator while event details are loading', async () => {
    const token = makeTestJwt();
    let resolveEvents!: (response: Response) => void;

    spyOnFetch().mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveEvents = resolve;
      }),
    );

    renderApp({ route: `/events/${EVENT_ID}/book`, token });

    expect(screen.getByText(/loading event/i)).toBeInTheDocument();

    resolveEvents(mockJsonResponse(200, [makeEvent({ id: EVENT_ID })]));

    expect(await screen.findByText('Tech Summit 2026')).toBeInTheDocument();
    expect(screen.queryByText(/loading event/i)).not.toBeInTheDocument();
  });

  it('books tickets using POST /api/events/{id}/book, shows confirmation, and updates available inventory', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const event = makeEvent({ id: EVENT_ID, available_seats: 10, ticket_price: 50 });
    const booking = makeBooking({
      id: '99999999-9999-9999-9999-999999999999',
      event_id: EVENT_ID,
      tickets: 2,
      total_price: 100,
      status: 'confirmed',
    });

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, [event]))
      .mockResolvedValueOnce(mockJsonResponse(201, booking));

    renderApp({ route: `/events/${EVENT_ID}/book`, token });
    await screen.findByText('Tech Summit 2026');

    const quantityInput = screen.getByLabelText(/tickets|quantity/i);
    await user.clear(quantityInput);
    await user.type(quantityInput, '2');
    await user.click(screen.getByRole('button', { name: /confirm booking|book tickets/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    const [bookUrl, bookInit] = fetchSpy.mock.calls[1];
    expect(String(bookUrl)).toMatch(new RegExp(`/api/events/${EVENT_ID}/book$`));
    expect(bookInit?.method).toBe('POST');
    expect(JSON.parse(String(bookInit?.body))).toEqual({ tickets: 2 });
    const headers = new Headers(bookInit?.headers);
    expect(headers.get('Authorization')).toBe(`Bearer ${token}`);

    expect(await screen.findByText(/booking confirmed|confirmed/i)).toBeInTheDocument();
    expect(screen.getByText(/100\.00/)).toBeInTheDocument();
    expect(screen.getByText(/8 seats available|8 remaining|available seats:\s*8/i)).toBeInTheDocument();
  });

  it('validates minimum ticket quantity (at least 1 whole ticket) before submitting', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const fetchSpy = spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(200, [makeEvent({ id: EVENT_ID, available_seats: 10 })]),
    );

    renderApp({ route: `/events/${EVENT_ID}/book`, token });
    await screen.findByText('Tech Summit 2026');

    const quantityInput = screen.getByLabelText(/tickets|quantity/i);
    await user.clear(quantityInput);
    await user.type(quantityInput, '0');
    await user.click(screen.getByRole('button', { name: /confirm booking|book tickets/i }));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('alert')).toHaveTextContent(/at least 1|positive integer/i);

    await user.clear(quantityInput);
    await user.type(quantityInput, '1.5');
    await user.click(screen.getByRole('button', { name: /confirm booking|book tickets/i }));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('alert')).toHaveTextContent(/whole number|integer|valid quantity/i);
  });

  it('rejects ticket quantity exceeding available seats without submitting', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const fetchSpy = spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(200, [makeEvent({ id: EVENT_ID, available_seats: 3 })]),
    );

    renderApp({ route: `/events/${EVENT_ID}/book`, token });
    await screen.findByText('Tech Summit 2026');

    const quantityInput = screen.getByLabelText(/tickets|quantity/i);
    await user.clear(quantityInput);
    await user.type(quantityInput, '5');
    await user.click(screen.getByRole('button', { name: /confirm booking|book tickets/i }));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('alert')).toHaveTextContent(/exceed|only 3|available seats/i);
  });

  it('displays backend 409 insufficient inventory error', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, [makeEvent({ id: EVENT_ID, available_seats: 5 })]))
      .mockResolvedValueOnce(mockJsonResponse(409, { detail: 'Not enough available seats.' }));

    renderApp({ route: `/events/${EVENT_ID}/book`, token });
    await screen.findByText('Tech Summit 2026');

    const quantityInput = screen.getByLabelText(/tickets|quantity/i);
    await user.clear(quantityInput);
    await user.type(quantityInput, '4');
    await user.click(screen.getByRole('button', { name: /confirm booking|book tickets/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/not enough available seats/i);
  });

  it('displays backend 400 past-event booking rejection message', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, [makeEvent({ id: EVENT_ID, available_seats: 5 })]))
      .mockResolvedValueOnce(
        mockJsonResponse(400, { detail: 'Cannot book tickets for an event that has already started.' }),
      );

    renderApp({ route: `/events/${EVENT_ID}/book`, token });
    await screen.findByText('Tech Summit 2026');

    const quantityInput = screen.getByLabelText(/tickets|quantity/i);
    await user.clear(quantityInput);
    await user.type(quantityInput, '1');
    await user.click(screen.getByRole('button', { name: /confirm booking|book tickets/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/already started/i);
  });

  it('handles nonexistent or invalid event ID gracefully with a not-found alert', async () => {
    const token = makeTestJwt();
    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, [makeEvent({ id: EVENT_ID })]));

    renderApp({ route: '/events/not-a-real-event-id/book', token });

    expect(await screen.findByRole('alert')).toHaveTextContent(/event not found|unavailable/i);
  });

  it('handles backend 500 errors and network errors during booking submission', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, [makeEvent({ id: EVENT_ID, available_seats: 5 })]))
      .mockResolvedValueOnce(mockJsonResponse(500, { detail: 'Booking service error.' }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    renderApp({ route: `/events/${EVENT_ID}/book`, token });
    await screen.findByText('Tech Summit 2026');

    const quantityInput = screen.getByLabelText(/tickets|quantity/i);
    await user.clear(quantityInput);
    await user.type(quantityInput, '1');
    await user.click(screen.getByRole('button', { name: /confirm booking|book tickets/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/booking service error/i);

    await user.click(screen.getByRole('button', { name: /confirm booking|book tickets/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to connect|try again/i);
  });

  it('disables submit button while booking is pending to prevent duplicate submissions', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    let resolveBooking!: (response: Response) => void;

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, [makeEvent({ id: EVENT_ID, available_seats: 10 })]))
      .mockReturnValueOnce(
        new Promise<Response>((resolve) => {
          resolveBooking = resolve;
        }),
      );

    renderApp({ route: `/events/${EVENT_ID}/book`, token });
    await screen.findByText('Tech Summit 2026');

    const quantityInput = screen.getByLabelText(/tickets|quantity/i);
    await user.clear(quantityInput);
    await user.type(quantityInput, '2');

    const submitButton = screen.getByRole('button', { name: /confirm booking|book tickets/i });
    await user.click(submitButton);

    expect(submitButton).toBeDisabled();
    expect(screen.getByRole('button', { name: /booking|submitting|processing/i })).toBeDisabled();

    // Clicking again while disabled/loading must not trigger a second POST request.
    await user.click(submitButton);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    resolveBooking(mockJsonResponse(201, makeBooking({ event_id: EVENT_ID, tickets: 2 })));
    expect(await screen.findByText(/booking confirmed|confirmed/i)).toBeInTheDocument();
  });
});
