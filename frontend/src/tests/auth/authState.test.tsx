import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACCESS_TOKEN_STORAGE_KEY } from '../../api/client';
import {
  makeExpiredTestJwt,
  makeSampleEvents,
  makeTestJwt,
  mockJsonResponse,
  renderApp,
  spyOnFetch,
} from '../../test/testUtils';

describe('Authentication State and Route Protection', () => {
  it('persists authenticated session across page reload when a valid JWT is stored', async () => {
    const token = makeTestJwt();
    const events = makeSampleEvents();
    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, events));

    renderApp({ route: '/events', token });

    expect(await screen.findByText('Tech Summit 2026')).toBeInTheDocument();
    expect(screen.getByTestId('location-display')).toHaveTextContent('/events');
  });

  it('redirects unauthenticated users away from protected routes to /login', async () => {
    const fetchSpy = spyOnFetch();

    renderApp({ route: '/events', token: null });

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('allows authenticated users to access protected event routes', async () => {
    const token = makeTestJwt();
    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()));

    renderApp({ route: '/events', token });

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/events');
    });
    expect(await screen.findByRole('heading', { name: /events/i })).toBeInTheDocument();
  });

  it('logs out the user, removes the stored token, and redirects to /login', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()));

    renderApp({ route: '/events', token });

    const logoutButton = await screen.findByRole('button', { name: /log out|sign out/i });
    await user.click(logoutButton);

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
    expect(window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('clears a pre-existing expired JWT and redirects to /login', async () => {
    const expiredToken = makeExpiredTestJwt();
    const fetchSpy = spyOnFetch();

    renderApp({ route: '/events', token: expiredToken });

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
    expect(window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('clears a malformed JWT stored in localStorage and redirects to /login', async () => {
    const fetchSpy = spyOnFetch();

    renderApp({ route: '/events', token: 'not-a-valid-jwt' });

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
    expect(window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('clears session and redirects to /login when a protected endpoint responds with 401 Unauthorized', async () => {
    const token = makeTestJwt();
    spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(401, { detail: 'Invalid or expired authentication token.' }),
    );

    renderApp({ route: '/events', token });

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
    expect(window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBeNull();
  });
});
