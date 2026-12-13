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

function getCalledSearchParams(fetchSpy: ReturnType<typeof spyOnFetch>, callIndex = 1): URLSearchParams {
  const [url] = fetchSpy.mock.calls[callIndex];
  return new URL(String(url)).searchParams;
}

describe('Event Search and Filtering (/events -> GET /api/events/search)', () => {
  it('searches events by name using the name query parameter', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const filtered = [makeEvent({ name: 'Tech Summit 2026' })];

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()))
      .mockResolvedValueOnce(mockJsonResponse(200, filtered));

    renderApp({ route: '/events', token });
    await screen.findByText('Indie Rock Night');

    await user.type(screen.getByLabelText(/event name|search by name|^name$/i), 'Tech');
    await user.click(screen.getByRole('button', { name: /search|apply filters/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    const [searchUrl] = fetchSpy.mock.calls[1];
    expect(new URL(String(searchUrl)).pathname).toBe('/api/events/search');
    expect(getCalledSearchParams(fetchSpy).get('name')).toBe('Tech');

    expect(await screen.findByText('Tech Summit 2026')).toBeInTheDocument();
    expect(screen.queryByText('Indie Rock Night')).not.toBeInTheDocument();
  });

  it('filters events by venue using the venue query parameter', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()))
      .mockResolvedValueOnce(mockJsonResponse(200, [makeEvent({ venue: 'Madison Square Garden' })]));

    renderApp({ route: '/events', token });
    await screen.findByText('Tech Summit 2026');

    await user.type(screen.getByLabelText(/venue/i), 'Madison');
    await user.click(screen.getByRole('button', { name: /search|apply filters/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
    expect(getCalledSearchParams(fetchSpy).get('venue')).toBe('Madison');
  });

  it('filters events by category using the category query parameter', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()))
      .mockResolvedValueOnce(mockJsonResponse(200, [makeEvent({ category: 'Concert', name: 'Indie Rock Night' })]));

    renderApp({ route: '/events', token });
    await screen.findByText('Tech Summit 2026');

    await user.type(screen.getByLabelText(/category/i), 'Concert');
    await user.click(screen.getByRole('button', { name: /search|apply filters/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
    expect(getCalledSearchParams(fetchSpy).get('category')).toBe('Concert');
  });

  it('filters events by start_date and end_date using backend query parameter names', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()))
      .mockResolvedValueOnce(mockJsonResponse(200, [makeEvent()]));

    renderApp({ route: '/events', token });
    await screen.findByText('Tech Summit 2026');

    await user.type(screen.getByLabelText(/start date/i), '2027-06-01');
    await user.type(screen.getByLabelText(/end date/i), '2027-06-30');
    await user.click(screen.getByRole('button', { name: /search|apply filters/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
    const params = getCalledSearchParams(fetchSpy);
    expect(params.get('start_date')).toContain('2027-06-01');
    expect(params.get('end_date')).toContain('2027-06-30');
  });

  it('filters events by min_price and max_price', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()))
      .mockResolvedValueOnce(mockJsonResponse(200, [makeEvent({ ticket_price: 99.5 })]));

    renderApp({ route: '/events', token });
    await screen.findByText('Tech Summit 2026');

    await user.type(screen.getByLabelText(/min(?:imum)? price/i), '50');
    await user.type(screen.getByLabelText(/max(?:imum)? price/i), '120');
    await user.click(screen.getByRole('button', { name: /search|apply filters/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
    const params = getCalledSearchParams(fetchSpy);
    expect(params.get('min_price')).toBe('50');
    expect(params.get('max_price')).toBe('120');
  });

  it('combines all populated filters and omits empty filter query parameters', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()))
      .mockResolvedValueOnce(mockJsonResponse(200, [makeEvent()]));

    renderApp({ route: '/events', token });
    await screen.findByText('Tech Summit 2026');

    await user.type(screen.getByLabelText(/event name|search by name|^name$/i), 'Summit');
    await user.type(screen.getByLabelText(/category/i), 'Conference');
    await user.type(screen.getByLabelText(/min(?:imum)? price/i), '80');
    await user.click(screen.getByRole('button', { name: /search|apply filters/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
    const params = getCalledSearchParams(fetchSpy);
    expect(params.get('name')).toBe('Summit');
    expect(params.get('category')).toBe('Conference');
    expect(params.get('min_price')).toBe('80');
    expect(params.has('venue')).toBe(false);
    expect(params.has('start_date')).toBe(false);
    expect(params.has('end_date')).toBe(false);
    expect(params.has('max_price')).toBe(false);
  });

  it('displays an empty state when no events match the search criteria', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()))
      .mockResolvedValueOnce(mockJsonResponse(200, []));

    renderApp({ route: '/events', token });
    await screen.findByText('Tech Summit 2026');

    await user.type(screen.getByLabelText(/event name|search by name|^name$/i), 'NonExistentEvent');
    await user.click(screen.getByRole('button', { name: /search|apply filters/i }));

    expect(await screen.findByText(/no matching events|no events match/i)).toBeInTheDocument();
  });

  it('clears all filters and reloads upcoming events when clear filters is clicked', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const initialEvents = makeSampleEvents();

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, initialEvents))
      .mockResolvedValueOnce(mockJsonResponse(200, [initialEvents[0]]))
      .mockResolvedValueOnce(mockJsonResponse(200, initialEvents));

    renderApp({ route: '/events', token });
    await screen.findByText('Indie Rock Night');

    const nameInput = screen.getByLabelText(/event name|search by name|^name$/i);
    await user.type(nameInput, 'Tech');
    await user.click(screen.getByRole('button', { name: /search|apply filters/i }));

    await waitFor(() => {
      expect(screen.queryByText('Indie Rock Night')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /clear|reset/i }));

    expect(nameInput).toHaveValue('');
    expect(await screen.findByText('Indie Rock Night')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(new URL(String(fetchSpy.mock.calls[2][0])).pathname).toBe('/api/events');
  });

  it('displays loading state while search results are pending', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    let resolveSearch!: (response: Response) => void;

    spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()))
      .mockReturnValueOnce(
        new Promise<Response>((resolve) => {
          resolveSearch = resolve;
        }),
      );

    renderApp({ route: '/events', token });
    await screen.findByText('Tech Summit 2026');

    await user.type(screen.getByLabelText(/event name|search by name|^name$/i), 'Tech');
    await user.click(screen.getByRole('button', { name: /search|apply filters/i }));

    expect(screen.getByText(/searching|loading events/i)).toBeInTheDocument();

    resolveSearch(mockJsonResponse(200, [makeEvent()]));

    await waitFor(() => {
      expect(screen.queryByText(/searching|loading events/i)).not.toBeInTheDocument();
    });
  });

  it('displays an error alert when the search API fails', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    spyOnFetch()
      .mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()))
      .mockResolvedValueOnce(mockJsonResponse(500, { detail: 'Search service unavailable.' }));

    renderApp({ route: '/events', token });
    await screen.findByText('Tech Summit 2026');

    await user.type(screen.getByLabelText(/event name|search by name|^name$/i), 'Tech');
    await user.click(screen.getByRole('button', { name: /search|apply filters/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/search service unavailable|failed to search/i);
  });

  it('validates invalid date ranges (start_date after end_date) without calling the backend', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    const fetchSpy = spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()));

    renderApp({ route: '/events', token });
    await screen.findByText('Tech Summit 2026');

    await user.type(screen.getByLabelText(/start date/i), '2027-07-10');
    await user.type(screen.getByLabelText(/end date/i), '2027-07-01');
    await user.click(screen.getByRole('button', { name: /search|apply filters/i }));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('alert')).toHaveTextContent(/start date.*end date|invalid date range/i);
  });

  it('validates min_price greater than max_price without calling the backend', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    const fetchSpy = spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()));

    renderApp({ route: '/events', token });
    await screen.findByText('Tech Summit 2026');

    await user.type(screen.getByLabelText(/min(?:imum)? price/i), '200');
    await user.type(screen.getByLabelText(/max(?:imum)? price/i), '50');
    await user.click(screen.getByRole('button', { name: /search|apply filters/i }));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('alert')).toHaveTextContent(/min.*price.*max.*price|invalid price range/i);
  });

  it('rejects negative price filters without calling the backend', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();

    const fetchSpy = spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()));

    renderApp({ route: '/events', token });
    await screen.findByText('Tech Summit 2026');

    await user.type(screen.getByLabelText(/min(?:imum)? price/i), '-5');
    await user.click(screen.getByRole('button', { name: /search|apply filters/i }));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('alert')).toHaveTextContent(/non-negative|0 or greater|negative/i);
  });
});
