import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  makeEvent,
  makeSampleEvents,
  makeTestJwt,
  mockJsonResponse,
  renderApp,
  spyOnFetch,
} from '../../test/testUtils';

describe('Event Dashboard (/events)', () => {
  it('fetches and displays upcoming events with full event details for authenticated users', async () => {
    const token = makeTestJwt();
    const events = [
      makeEvent({
        id: '11111111-2222-3333-4444-555555555555',
        code: 'SUMMIT-26',
        name: 'Cloud Architecture Summit',
        venue: 'Moscone Center',
        category: 'Conference',
        date_time: '2027-08-10T15:00:00Z',
        ticket_price: 149.99,
        available_seats: 75,
      }),
    ];

    const fetchSpy = spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, events));

    renderApp({ route: '/events', token });

    expect(await screen.findByText('Cloud Architecture Summit')).toBeInTheDocument();
    expect(screen.getByText(/SUMMIT-26/)).toBeInTheDocument();
    expect(screen.getByText(/Moscone Center/)).toBeInTheDocument();
    expect(screen.getByText(/Conference/)).toBeInTheDocument();
    expect(screen.getByText(/149\.99/)).toBeInTheDocument();
    expect(screen.getByText(/75/)).toBeInTheDocument();
    expect(screen.getByText(/2027|Aug/i)).toBeInTheDocument();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [requestUrl, requestInit] = fetchSpy.mock.calls[0];
    expect(String(requestUrl)).toMatch(/\/api\/events$/);
    const headers = new Headers(requestInit?.headers);
    expect(headers.get('Authorization')).toBe(`Bearer ${token}`);
  });

  it('shows a loading indicator while upcoming events are being fetched', async () => {
    const token = makeTestJwt();
    let resolveFetch!: (response: Response) => void;

    spyOnFetch().mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );

    renderApp({ route: '/events', token });

    expect(screen.getByText(/loading events/i)).toBeInTheDocument();

    resolveFetch(mockJsonResponse(200, makeSampleEvents()));

    expect(await screen.findByText('Tech Summit 2026')).toBeInTheDocument();
    expect(screen.queryByText(/loading events/i)).not.toBeInTheDocument();
  });

  it('displays an empty state message when no upcoming events are available', async () => {
    const token = makeTestJwt();
    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, []));

    renderApp({ route: '/events', token });

    expect(await screen.findByText(/no upcoming events/i)).toBeInTheDocument();
  });

  it('displays an error alert when fetching events fails', async () => {
    const token = makeTestJwt();
    spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(500, { detail: 'Database connection error.' }),
    );

    renderApp({ route: '/events', token });

    expect(await screen.findByRole('alert')).toHaveTextContent(/database connection error|failed to load events/i);
  });

  it('redirects unauthenticated users to /login instead of showing events', async () => {
    const fetchSpy = spyOnFetch();

    renderApp({ route: '/events', token: null });

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('handles malformed or incomplete event API responses gracefully without crashing', async () => {
    const token = makeTestJwt();
    spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(200, { unexpected: 'shape' }),
    );

    renderApp({ route: '/events', token });

    expect(await screen.findByRole('alert')).toHaveTextContent(/invalid|unexpected|unable to load events/i);
  });

  it('navigates to the booking route when clicking book on an event', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const event = makeEvent({
      id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
      name: 'Jazz Evening',
    });
    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, [event]));

    renderApp({ route: '/events', token });

    await screen.findByText('Jazz Evening');

    const bookAction =
      screen.queryByRole('link', { name: /book/i }) ??
      screen.getByRole('button', { name: /book/i });
    await user.click(bookAction);

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent(
        '/events/cccccccc-cccc-cccc-cccc-cccccccccccc/book',
      );
    });
  });
});
