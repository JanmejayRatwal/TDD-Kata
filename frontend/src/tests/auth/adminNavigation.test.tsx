import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACCESS_TOKEN_STORAGE_KEY } from '../../api/client';
import {
  makeExpiredTestJwt,
  makeSampleBookings,
  makeSampleEvents,
  mockJsonResponse,
  renderApp,
  spyOnFetch,
} from '../../test/testUtils';

function encodeBase64Url(value: object): string {
  return btoa(JSON.stringify(value))
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

/**
 * Builds a synthetic test JWT with an explicit server-issued `is_admin` claim
 * (or omitted claim to mirror legacy/minimal `{ sub, exp }` tokens).
 */
function makeTokenWithAdminClaim(isAdmin?: boolean): string {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = encodeBase64Url({ alg: 'HS256', typ: 'JWT' });
  const claims: Record<string, unknown> = {
    sub: '11111111-1111-1111-1111-111111111111',
    iat: nowSeconds,
    exp: nowSeconds + 1800,
  };
  if (isAdmin !== undefined) {
    claims.is_admin = isAdmin;
  }
  const payload = encodeBase64Url(claims);
  return `${header}.${payload}.test-signature`;
}

function mockAuthenticatedNavigationApis() {
  return spyOnFetch().mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith('/api/events')) {
      return mockJsonResponse(200, makeSampleEvents());
    }
    if (url.endsWith('/api/bookings/me')) {
      return mockJsonResponse(200, makeSampleBookings());
    }
    return mockJsonResponse(404, { detail: 'Not found.' });
  });
}

describe('Admin Navigation Visibility', () => {
  it('hides the Admin navigation link for normal authenticated users with is_admin=false', async () => {
    const userToken = makeTokenWithAdminClaim(false);
    mockAuthenticatedNavigationApis();

    renderApp({ route: '/events', token: userToken });

    expect(await screen.findByText('Tech Summit 2026')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /upcoming events/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /my tickets/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();
  });

  it('hides the Admin navigation link when is_admin claim is absent', async () => {
    const basicToken = makeTokenWithAdminClaim(undefined);
    mockAuthenticatedNavigationApis();

    renderApp({ route: '/events', token: basicToken });

    expect(await screen.findByText('Tech Summit 2026')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();
  });

  it('hides the Admin navigation link after a normal user logs in via POST /api/auth/login', async () => {
    const user = userEvent.setup();
    const userToken = makeTokenWithAdminClaim(false);

    spyOnFetch()
      .mockResolvedValueOnce(
        mockJsonResponse(200, { access_token: userToken, token_type: 'bearer' }),
      )
      .mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()));

    renderApp({ route: '/login' });

    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /log in/i }));

    expect(await screen.findByText('Tech Summit 2026')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /upcoming events/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /my tickets/i })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();
  });

  it('shows the Admin navigation link for admin users with is_admin=true and allows navigating to /admin', async () => {
    const user = userEvent.setup();
    const adminToken = makeTokenWithAdminClaim(true);
    mockAuthenticatedNavigationApis();

    renderApp({ route: '/events', token: adminToken });

    expect(await screen.findByText('Tech Summit 2026')).toBeInTheDocument();
    const adminLink = screen.getByRole('link', { name: /^admin$/i });
    expect(adminLink).toBeInTheDocument();

    await user.click(adminLink);
    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/admin');
    });
    expect(await screen.findByRole('heading', { name: /admin/i })).toBeInTheDocument();
  });

  it('shows the Admin navigation link after an admin user logs in via POST /api/auth/login', async () => {
    const user = userEvent.setup();
    const adminToken = makeTokenWithAdminClaim(true);

    spyOnFetch()
      .mockResolvedValueOnce(
        mockJsonResponse(200, { access_token: adminToken, token_type: 'bearer' }),
      )
      .mockResolvedValueOnce(mockJsonResponse(200, makeSampleEvents()));

    renderApp({ route: '/login' });

    await user.type(screen.getByLabelText(/email/i), 'admin@example.com');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /log in/i }));

    expect(await screen.findByText('Tech Summit 2026')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^admin$/i })).toBeInTheDocument();
  });

  it('does not show the Admin navigation link for unauthenticated users or expired tokens', async () => {
    const firstRender = renderApp({ route: '/login', token: null });
    expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();
    firstRender.unmount();

    renderApp({ route: '/events', token: makeExpiredTestJwt() });
    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
    expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();
  });

  it('preserves standard navigation and logout behavior for normal users without showing Admin', async () => {
    const user = userEvent.setup();
    const userToken = makeTokenWithAdminClaim(false);
    mockAuthenticatedNavigationApis();

    renderApp({ route: '/events', token: userToken });

    await screen.findByText('Tech Summit 2026');
    expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: /my tickets/i }));
    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/bookings');
    });
    expect(screen.queryByRole('link', { name: /^admin$/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /log out/i }));
    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
    expect(window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBeNull();
  });
});
