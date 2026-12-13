import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ACCESS_TOKEN_STORAGE_KEY } from '../../api/client';
import {
  makeSampleEvents,
  makeTestJwt,
  mockJsonResponse,
  renderApp,
  spyOnFetch,
} from '../../test/testUtils';

describe('User Login (/login)', () => {
  it('logs in with valid credentials, stores the JWT, sends it to protected APIs, and redirects to /events', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const events = makeSampleEvents();

    const fetchSpy = spyOnFetch()
      .mockResolvedValueOnce(
        mockJsonResponse(200, {
          access_token: token,
          token_type: 'bearer',
        }),
      )
      .mockResolvedValueOnce(mockJsonResponse(200, events));

    renderApp({ route: '/login' });

    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /log in|sign in/i }));

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/events');
    });

    const [loginUrl, loginInit] = fetchSpy.mock.calls[0];
    expect(String(loginUrl)).toMatch(/\/api\/auth\/login$/);
    expect(loginInit?.method).toBe('POST');
    expect(JSON.parse(String(loginInit?.body))).toEqual({
      email: 'alice@example.com',
      password: 'strongpassword123',
    });

    expect(window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBe(token);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });
    const [eventsUrl, eventsInit] = fetchSpy.mock.calls[1];
    expect(String(eventsUrl)).toMatch(/\/api\/events$/);
    const eventsHeaders = new Headers(eventsInit?.headers);
    expect(eventsHeaders.get('Authorization')).toBe(`Bearer ${token}`);
  });

  it('displays an authentication error on 401 Unauthorized without storing a token', async () => {
    const user = userEvent.setup();
    spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(401, { detail: 'Invalid email or password.' }),
    );

    renderApp({ route: '/login' });

    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'wrongpassword');
    await user.click(screen.getByRole('button', { name: /log in|sign in/i }));

    expect(await screen.findByText(/invalid email or password/i)).toBeInTheDocument();
    expect(window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
  });

  it('validates missing login fields without calling the backend', async () => {
    const user = userEvent.setup();
    const fetchSpy = spyOnFetch();

    renderApp({ route: '/login' });

    await user.click(screen.getByRole('button', { name: /log in|sign in/i }));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await screen.findByText(/email is required/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();
  });

  it('displays backend error messages on unexpected server errors (500)', async () => {
    const user = userEvent.setup();
    spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(500, { detail: 'Internal server error.' }),
    );

    renderApp({ route: '/login' });

    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /log in|sign in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/internal server error/i);
    expect(window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('displays a user-friendly error message on network failure during login', async () => {
    const user = userEvent.setup();
    spyOnFetch().mockRejectedValueOnce(new TypeError('Failed to fetch'));

    renderApp({ route: '/login' });

    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /log in|sign in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to connect|failed to fetch|try again/i);
  });

  it('shows loading state and disables submit while login request is in flight', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    let resolveLogin!: (response: Response) => void;

    spyOnFetch()
      .mockReturnValueOnce(
        new Promise<Response>((resolve) => {
          resolveLogin = resolve;
        }),
      )
      .mockResolvedValueOnce(mockJsonResponse(200, []));

    renderApp({ route: '/login' });

    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');

    const submitButton = screen.getByRole('button', { name: /log in|sign in/i });
    await user.click(submitButton);

    expect(submitButton).toBeDisabled();
    expect(screen.getByRole('button', { name: /logging in|signing in|submitting/i })).toBeDisabled();

    resolveLogin(mockJsonResponse(200, { access_token: token, token_type: 'bearer' }));

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/events');
    });
  });
});
