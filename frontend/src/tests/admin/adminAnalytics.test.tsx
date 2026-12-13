import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  makeEvent,
  makeTestJwt,
  mockJsonResponse,
  renderApp,
  spyOnFetch,
} from '../../test/testUtils';

function makeAnalyticsPayload(overrides: Record<string, unknown> = {}) {
  return {
    summary: {
      total_events: 4,
      total_tickets_sold: 42,
      total_confirmed_bookings: 15,
      gross_booking_value: 3150.0,
      upcoming_events: 3,
      available_ticket_inventory: 240,
    },
    time_series: [
      {
        bucket: '2026-10-05',
        tickets_sold: 18,
        confirmed_bookings: 6,
        gross_booking_value: 1350.0,
      },
      {
        bucket: '2026-10-12',
        tickets_sold: 24,
        confirmed_bookings: 9,
        gross_booking_value: 1800.0,
      },
    ],
    top_events: [
      {
        event_id: '11111111-1111-1111-1111-111111111111',
        code: 'ROCK-26',
        name: 'Indie Rock Night',
        category: 'Concert',
        tickets_sold: 28,
        gross_booking_value: 2100.0,
        available_seats: 12,
      },
    ],
    low_inventory_events: [
      {
        event_id: '22222222-2222-2222-2222-222222222222',
        code: 'JAZZ-09',
        name: 'Blue Note Acoustic',
        category: 'Concert',
        date_time: '2027-01-15T19:00:00Z',
        available_seats: 4,
      },
    ],
    recent_bookings: [
      {
        booking_id: '33333333-3333-3333-3333-333333333333',
        event_id: '11111111-1111-1111-1111-111111111111',
        event_name: 'Indie Rock Night',
        user_email: 'fan@example.com',
        tickets: 3,
        total_price: 225.0,
        status: 'confirmed',
        created_at: '2026-10-12T14:20:00Z',
      },
    ],
    upcoming_events_overview: [
      {
        event_id: '11111111-1111-1111-1111-111111111111',
        code: 'ROCK-26',
        name: 'Indie Rock Night',
        date_time: '2027-02-01T19:00:00Z',
        available_seats: 12,
        confirmed_tickets_sold: 28,
        gross_booking_value: 2100.0,
      },
    ],
    ...overrides,
  };
}

describe('Admin Analytics Overview & Media Form Extensions', () => {
  it('opens Analytics Overview from /admin, renders KPI summary cards, Gross Booking Value & Ticket charts, and insight tables', async () => {
    const user = userEvent.setup();
    const adminToken = makeTestJwt({ is_admin: true });

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, []))
      .mockResolvedValueOnce(mockJsonResponse(200, makeAnalyticsPayload()));

    renderApp({ route: '/admin', token: adminToken });

    await screen.findByRole('heading', { name: /admin/i });
    await user.click(screen.getByRole('button', { name: /analytics overview/i }));

    expect(await screen.findByText(/gross booking value/i)).toBeInTheDocument();
    expect(screen.getByText(/\$3,150\.00|\$3150\.00/)).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByText('15')).toBeInTheDocument();
    expect(screen.getByText('240')).toBeInTheDocument();

    // Separate visual chart regions for Gross Booking Value and Tickets Sold
    const valueChart = screen.getByRole('region', { name: /gross booking value over time/i });
    const ticketsChart = screen.getByRole('region', { name: /ticket sales over time/i });
    expect(within(valueChart).getByText('2026-10-05')).toBeInTheDocument();
    expect(within(ticketsChart).getByText('2026-10-12')).toBeInTheDocument();

    // Insights sections
    expect(screen.getByRole('heading', { name: /most booked events/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /low inventory alerts|low inventory events/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /recent bookings/i })).toBeInTheDocument();
    expect(screen.getByText('Blue Note Acoustic')).toBeInTheDocument();
    expect(screen.getByText('fan@example.com')).toBeInTheDocument();

    expect(String(fetchSpy.mock.calls[1][0])).toMatch(/\/api\/admin\/analytics/);
  });

  it('switches analytics period between Daily, Weekly, and Monthly and filters by date range', async () => {
    const user = userEvent.setup();
    const adminToken = makeTestJwt({ is_admin: true });

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, makeAnalyticsPayload()))
      .mockResolvedValueOnce(
        mockJsonResponse(
          200,
          makeAnalyticsPayload({
            time_series: [
              {
                bucket: '2026-10-05',
                tickets_sold: 42,
                confirmed_bookings: 15,
                gross_booking_value: 3150.0,
              },
            ],
          }),
        ),
      )
      .mockResolvedValueOnce(
        mockJsonResponse(
          200,
          makeAnalyticsPayload({
            time_series: [
              {
                bucket: '2026-10',
                tickets_sold: 42,
                confirmed_bookings: 15,
                gross_booking_value: 3150.0,
              },
            ],
          }),
        ),
      )
      .mockResolvedValueOnce(mockJsonResponse(200, makeAnalyticsPayload()));

    renderApp({ route: '/admin/analytics', token: adminToken });

    await screen.findByText(/gross booking value/i);

    await user.click(screen.getByRole('button', { name: /^weekly$/i }));
    await waitFor(() => {
      expect(String(fetchSpy.mock.calls[1][0])).toContain('period=weekly');
    });

    await user.click(screen.getByRole('button', { name: /^monthly$/i }));
    await waitFor(() => {
      expect(String(fetchSpy.mock.calls[2][0])).toContain('period=monthly');
    });

    await user.type(screen.getByLabelText(/start date/i), '2026-10-01');
    await user.type(screen.getByLabelText(/end date/i), '2026-10-31');
    await user.click(screen.getByRole('button', { name: /apply filter/i }));

    await waitFor(() => {
      expect(String(fetchSpy.mock.calls[3][0])).toContain('start_date=2026-10-01');
      expect(String(fetchSpy.mock.calls[3][0])).toContain('end_date=2026-10-31');
    });
  });

  it('rejects an inverted date range client-side before sending /api/admin/analytics request', async () => {
    const user = userEvent.setup();
    const adminToken = makeTestJwt({ is_admin: true });

    const fetchSpy = spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(200, makeAnalyticsPayload()),
    );

    renderApp({ route: '/admin/analytics', token: adminToken });
    await screen.findByText(/gross booking value/i);

    await user.type(screen.getByLabelText(/start date/i), '2026-11-20');
    await user.type(screen.getByLabelText(/end date/i), '2026-11-01');
    await user.click(screen.getByRole('button', { name: /apply filter/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /start date.*after.*end date|invalid date range/i,
    );
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('renders clean empty analytics state, loading state, API errors, and 403 non-admin denial', async () => {
    const adminToken = makeTestJwt({ is_admin: true });
    let resolvePending!: (value: Response) => void;
    const pendingPromise = new Promise<Response>((resolve) => {
      resolvePending = resolve;
    });

    spyOnFetch().mockReturnValueOnce(pendingPromise);
    renderApp({ route: '/admin/analytics', token: adminToken });
    expect(screen.getByText(/loading analytics/i)).toBeInTheDocument();

    resolvePending(
      mockJsonResponse(
        200,
        makeAnalyticsPayload({
          summary: {
            total_events: 0,
            total_tickets_sold: 0,
            total_confirmed_bookings: 0,
            gross_booking_value: 0,
            upcoming_events: 0,
            available_ticket_inventory: 0,
          },
          time_series: [],
          top_events: [],
          low_inventory_events: [],
          recent_bookings: [],
          upcoming_events_overview: [],
        }),
      ),
    );
    expect(await screen.findByText(/no booking activity recorded yet/i)).toBeInTheDocument();

    const regularToken = makeTestJwt({ is_admin: false });
    spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(403, { detail: 'Admin privileges required.' }),
    );
    renderApp({ route: '/admin/analytics', token: regularToken });
    expect(await screen.findByRole('alert')).toHaveTextContent(/admin privileges required|403/i);
  });

  it('allows admin to create and edit description and optional image_url and validates malformed image URLs', async () => {
    const user = userEvent.setup();
    const adminToken = makeTestJwt({ is_admin: true });
    const created = {
      ...makeEvent({
        id: '99999999-aaaa-bbbb-cccc-999999999999',
        code: 'DESC-27',
        name: 'Jazz Loft Night',
        venue: 'Blue Loft',
        category: 'Concert',
        date_time: '2027-08-18T20:00:00Z',
        ticket_price: 55,
        available_seats: 60,
      }),
      description: 'Intimate rooftop jazz quartet session.',
      image_url: 'https://cdn.example.com/posters/jazz-loft.jpg',
    };
    const updated = {
      ...created,
      description: 'Extended late-night vinyl and brass set.',
      image_url: 'https://cdn.example.com/posters/jazz-loft-v2.jpg',
    };

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, []))
      .mockResolvedValueOnce(mockJsonResponse(201, created))
      .mockResolvedValueOnce(mockJsonResponse(200, updated));

    renderApp({ route: '/admin', token: adminToken });
    await screen.findByRole('heading', { name: /admin/i });

    await user.type(screen.getByLabelText(/event code/i), 'DESC-27');
    await user.type(screen.getByLabelText(/event name/i), 'Jazz Loft Night');
    await user.type(screen.getByLabelText(/venue/i), 'Blue Loft');
    await user.type(screen.getByLabelText(/category/i), 'Concert');
    await user.type(screen.getByLabelText(/date.*time/i), '2027-08-18T20:00');
    await user.type(screen.getByLabelText(/ticket price/i), '55');
    await user.type(screen.getByLabelText(/available seats/i), '60');
    await user.type(
      screen.getByLabelText(/^description/i),
      'Intimate rooftop jazz quartet session.',
    );
    await user.type(screen.getByLabelText(/^image url/i), 'not-a-valid-url');
    await user.click(screen.getByRole('button', { name: /create event/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/valid.*http.*url/i);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const imageInput = screen.getByLabelText(/^image url/i);
    await user.clear(imageInput);
    await user.type(imageInput, 'https://cdn.example.com/posters/jazz-loft.jpg');
    await user.click(screen.getByRole('button', { name: /create event/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
    expect(JSON.parse(String(fetchSpy.mock.calls[1][1]?.body))).toMatchObject({
      description: 'Intimate rooftop jazz quartet session.',
      image_url: 'https://cdn.example.com/posters/jazz-loft.jpg',
    });

    const row = (await screen.findByText('Jazz Loft Night')).closest<HTMLElement>('article, tr, li')!;
    await user.click(within(row).getByRole('button', { name: /edit/i }));

    const editDesc = screen.getByLabelText(/edit description/i);
    const editImage = screen.getByLabelText(/edit image url/i);
    expect(editDesc).toHaveValue('Intimate rooftop jazz quartet session.');
    expect(editImage).toHaveValue('https://cdn.example.com/posters/jazz-loft.jpg');

    await user.clear(editDesc);
    await user.type(editDesc, 'Extended late-night vinyl and brass set.');
    await user.clear(editImage);
    await user.type(editImage, 'https://cdn.example.com/posters/jazz-loft-v2.jpg');
    await user.click(screen.getByRole('button', { name: /save changes|update event/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });
    expect(JSON.parse(String(fetchSpy.mock.calls[2][1]?.body))).toMatchObject({
      description: 'Extended late-night vinyl and brass set.',
      image_url: 'https://cdn.example.com/posters/jazz-loft-v2.jpg',
    });
  });
});
