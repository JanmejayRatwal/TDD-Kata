import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  makeEvent,
  makeSampleEvents,
  makeTestJwt,
  mockJsonResponse,
  mockNoContentResponse,
  renderApp,
  spyOnFetch,
} from '../../test/testUtils';

describe('Admin Event Management Dashboard (/admin)', () => {
  it('redirects unauthenticated users to /login without fetching events', async () => {
    const fetchSpy = spyOnFetch();

    renderApp({ route: '/admin', token: null });

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('loads and displays managed events on /admin for authenticated sessions', async () => {
    const token = makeTestJwt();
    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()));

    renderApp({ route: '/admin', token });

    expect(await screen.findByRole('heading', { name: /admin/i })).toBeInTheDocument();
    expect(await screen.findByText('Tech Summit 2026')).toBeInTheDocument();
    expect(screen.getByText('Indie Rock Night')).toBeInTheDocument();
  });

  it('creates a new event via POST /api/events and adds it to the managed list', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const created = makeEvent({
      id: '99999999-1111-2222-3333-444444444444',
      code: 'DEV-2027',
      name: 'DevConf Global',
      venue: 'Convention Center',
      category: 'Technology',
      date_time: '2027-09-12T18:00:00Z',
      ticket_price: 75.5,
      available_seats: 200,
    });

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, []))
      .mockResolvedValueOnce(mockJsonResponse(201, created));

    renderApp({ route: '/admin', token });
    await screen.findByRole('heading', { name: /admin/i });

    await user.type(screen.getByLabelText(/event code/i), 'DEV-2027');
    await user.type(screen.getByLabelText(/event name/i), 'DevConf Global');
    await user.type(screen.getByLabelText(/venue/i), 'Convention Center');
    await user.type(screen.getByLabelText(/category/i), 'Technology');
    await user.type(screen.getByLabelText(/date.*time/i), '2027-09-12T18:00');
    await user.type(screen.getByLabelText(/ticket price/i), '75.50');
    await user.type(screen.getByLabelText(/available seats/i), '200');
    await user.click(screen.getByRole('button', { name: /create event/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    const [createUrl, createInit] = fetchSpy.mock.calls[1];
    expect(String(createUrl)).toMatch(/\/api\/events$/);
    expect(createInit?.method).toBe('POST');
    const body = JSON.parse(String(createInit?.body));
    expect(body).toMatchObject({
      code: 'DEV-2027',
      name: 'DevConf Global',
      venue: 'Convention Center',
      category: 'Technology',
      ticket_price: 75.5,
      available_seats: 200,
    });
    expect(String(body.date_time)).toContain('2027-09-12T18:00');

    expect(await screen.findByText('DevConf Global')).toBeInTheDocument();
  });

  it('validates required fields, negative prices, and negative seats before calling POST /api/events', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const fetchSpy = spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, []));

    renderApp({ route: '/admin', token });
    await screen.findByRole('heading', { name: /admin/i });

    await user.click(screen.getByRole('button', { name: /create event/i }));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('alert')).toHaveTextContent(/required/i);

    await user.type(screen.getByLabelText(/event code/i), 'BAD-01');
    await user.type(screen.getByLabelText(/event name/i), 'Bad Price Event');
    await user.type(screen.getByLabelText(/venue/i), 'Main Hall');
    await user.type(screen.getByLabelText(/category/i), 'Music');
    await user.type(screen.getByLabelText(/date.*time/i), '2027-09-12T18:00');
    await user.type(screen.getByLabelText(/ticket price/i), '-10');
    await user.type(screen.getByLabelText(/available seats/i), '-5');
    await user.click(screen.getByRole('button', { name: /create event/i }));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('alert')).toHaveTextContent(/non-negative|0 or greater/i);
  });

  it('displays duplicate event code conflict (409) when backend rejects duplicate code', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()))
      .mockResolvedValueOnce(mockJsonResponse(409, { detail: 'Event code already exists.' }));

    renderApp({ route: '/admin', token });
    await screen.findByText('Tech Summit 2026');

    await user.type(screen.getByLabelText(/event code/i), 'TECH-2026');
    await user.type(screen.getByLabelText(/event name/i), 'Duplicate Code Event');
    await user.type(screen.getByLabelText(/venue/i), 'Main Hall');
    await user.type(screen.getByLabelText(/category/i), 'Conference');
    await user.type(screen.getByLabelText(/date.*time/i), '2027-09-12T18:00');
    await user.type(screen.getByLabelText(/ticket price/i), '25');
    await user.type(screen.getByLabelText(/available seats/i), '50');
    await user.click(screen.getByRole('button', { name: /create event/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/event code already exists/i);
  });

  it('updates an existing event using PUT /api/events/{id}', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const existing = makeEvent({
      id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      name: 'Tech Summit 2026',
      venue: 'Old Hall',
      ticket_price: 99.5,
    });
    const updated = {
      ...existing,
      name: 'Tech Summit Updated',
      venue: 'New Convention Hall',
      ticket_price: 125,
    };

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, [existing]))
      .mockResolvedValueOnce(mockJsonResponse(200, updated));

    renderApp({ route: '/admin', token });
    const row = (await screen.findByText('Tech Summit 2026')).closest<HTMLElement>('article, tr, li')!;
    await user.click(within(row).getByRole('button', { name: /edit/i }));

    const nameInput = screen.getByLabelText(/edit event name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Tech Summit Updated');

    const venueInput = screen.getByLabelText(/edit venue/i);
    await user.clear(venueInput);
    await user.type(venueInput, 'New Convention Hall');

    const priceInput = screen.getByLabelText(/edit ticket price/i);
    await user.clear(priceInput);
    await user.type(priceInput, '125');

    await user.click(screen.getByRole('button', { name: /save changes|update event/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    const [updateUrl, updateInit] = fetchSpy.mock.calls[1];
    expect(String(updateUrl)).toMatch(/\/api\/events\/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa$/);
    expect(updateInit?.method).toBe('PUT');
    expect(JSON.parse(String(updateInit?.body))).toMatchObject({
      name: 'Tech Summit Updated',
      venue: 'New Convention Hall',
      ticket_price: 125,
    });

    expect(await screen.findByText('Tech Summit Updated')).toBeInTheDocument();
  });

  it('adds seats via POST /api/events/{id}/add-seats with {"seats": quantity} and rejects invalid seat counts', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const existing = makeEvent({
      id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      available_seats: 30,
    });

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, [existing]))
      .mockResolvedValueOnce(mockJsonResponse(200, { ...existing, available_seats: 80 }));

    renderApp({ route: '/admin', token });
    const row = (await screen.findByText('Tech Summit 2026')).closest<HTMLElement>('article, tr, li')!;

    const seatsInput = within(row).getByLabelText(/seats to add|add seats/i);
    await user.type(seatsInput, '0');
    await user.click(within(row).getByRole('button', { name: /add seats/i }));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('alert')).toHaveTextContent(/at least 1|greater than 0/i);

    await user.clear(seatsInput);
    await user.type(seatsInput, '50');
    await user.click(within(row).getByRole('button', { name: /add seats/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
    const [seatsUrl, seatsInit] = fetchSpy.mock.calls[1];
    expect(String(seatsUrl)).toMatch(
      /\/api\/events\/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa\/add-seats$/,
    );
    expect(seatsInit?.method).toBe('POST');
    expect(JSON.parse(String(seatsInit?.body))).toEqual({ seats: 50 });

    expect(await within(row).findByText(/80/)).toBeInTheDocument();
  });

  it('requires confirmation before deleting an event via DELETE /api/events/{id}', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const existing = makeEvent({
      id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      name: 'Tech Summit 2026',
    });

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, [existing]))
      .mockResolvedValueOnce(mockNoContentResponse());

    renderApp({ route: '/admin', token });
    const row = (await screen.findByText('Tech Summit 2026')).closest<HTMLElement>('article, tr, li')!;
    await user.click(within(row).getByRole('button', { name: /^delete$/i }));

    // Clicking Delete opens confirmation without deleting immediately.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/are you sure|confirm deletion/i)).toBeInTheDocument();

    // Cancelling confirmation leaves the event untouched.
    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Tech Summit 2026')).toBeInTheDocument();

    // Confirming triggers DELETE /api/events/{id} and removes the event.
    await user.click(within(row).getByRole('button', { name: /^delete$/i }));
    await user.click(screen.getByRole('button', { name: /confirm delete/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
    const [deleteUrl, deleteInit] = fetchSpy.mock.calls[1];
    expect(String(deleteUrl)).toMatch(/\/api\/events\/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa$/);
    expect(deleteInit?.method).toBe('DELETE');

    await waitFor(() => {
      expect(screen.queryByText('Tech Summit 2026')).not.toBeInTheDocument();
    });
  });

  it('displays 403 Forbidden authorization failure when a non-admin attempts admin actions', async () => {
    const user = userEvent.setup();
    const nonAdminToken = makeTestJwt({ sub: '22222222-2222-2222-2222-222222222222' });

    spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()))
      .mockResolvedValueOnce(mockJsonResponse(403, { detail: 'Admin privileges are required.' }));

    renderApp({ route: '/admin', token: nonAdminToken });
    await screen.findByText('Tech Summit 2026');

    await user.type(screen.getByLabelText(/event code/i), 'BLOCKED-1');
    await user.type(screen.getByLabelText(/event name/i), 'Unauthorized Event');
    await user.type(screen.getByLabelText(/venue/i), 'Main Hall');
    await user.type(screen.getByLabelText(/category/i), 'Music');
    await user.type(screen.getByLabelText(/date.*time/i), '2027-09-12T18:00');
    await user.type(screen.getByLabelText(/ticket price/i), '50');
    await user.type(screen.getByLabelText(/available seats/i), '10');
    await user.click(screen.getByRole('button', { name: /create event/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/admin privileges are required/i);
    expect(screen.queryByText('Unauthorized Event')).not.toBeInTheDocument();
  });

  it('handles loading, 500 server errors, and network failures on admin event submission', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    let resolveCreate!: (response: Response) => void;

    spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, []))
      .mockReturnValueOnce(
        new Promise<Response>((resolve) => {
          resolveCreate = resolve;
        }),
      )
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    renderApp({ route: '/admin', token });
    await screen.findByRole('heading', { name: /admin/i });

    await user.type(screen.getByLabelText(/event code/i), 'EVT-1');
    await user.type(screen.getByLabelText(/event name/i), 'Server Error Event');
    await user.type(screen.getByLabelText(/venue/i), 'Arena');
    await user.type(screen.getByLabelText(/category/i), 'Concert');
    await user.type(screen.getByLabelText(/date.*time/i), '2027-09-12T18:00');
    await user.type(screen.getByLabelText(/ticket price/i), '40');
    await user.type(screen.getByLabelText(/available seats/i), '20');

    const submitButton = screen.getByRole('button', { name: /create event/i });
    await user.click(submitButton);

    expect(submitButton).toBeDisabled();
    resolveCreate(mockJsonResponse(500, { detail: 'Database write error.' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/database write error/i);

    await user.click(submitButton);
    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to connect|try again/i);
  });
});
