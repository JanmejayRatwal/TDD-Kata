import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { mockJsonResponse, renderApp, spyOnFetch } from '../../test/testUtils';

describe('User Registration (/register)', () => {
  it('registers a new user with valid details and redirects to login', async () => {
    const user = userEvent.setup();
    const fetchSpy = spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(201, {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Alice Johnson',
        email: 'alice@example.com',
      }),
    );

    renderApp({ route: '/register' });

    await user.type(screen.getByLabelText(/name/i), 'Alice Johnson');
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /register|create account|sign up/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    const [requestUrl, requestInit] = fetchSpy.mock.calls[0];
    expect(String(requestUrl)).toMatch(/\/api\/auth\/register$/);
    expect(requestInit?.method).toBe('POST');
    expect(JSON.parse(String(requestInit?.body))).toEqual({
      name: 'Alice Johnson',
      email: 'alice@example.com',
      password: 'strongpassword123',
    });

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
  });

  it('validates required fields without submitting to the backend', async () => {
    const user = userEvent.setup();
    const fetchSpy = spyOnFetch();

    renderApp({ route: '/register' });

    await user.click(screen.getByRole('button', { name: /register|create account|sign up/i }));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await screen.findByText(/name is required/i)).toBeInTheDocument();
    expect(screen.getByText(/email is required/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();
  });

  it('rejects an invalid email format before calling the API', async () => {
    const user = userEvent.setup();
    const fetchSpy = spyOnFetch();

    renderApp({ route: '/register' });

    await user.type(screen.getByLabelText(/name/i), 'Alice');
    await user.type(screen.getByLabelText(/email/i), 'not-an-email');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /register|create account|sign up/i }));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await screen.findByText(/valid email/i)).toBeInTheDocument();
  });

  it('enforces minimum password length of 8 characters', async () => {
    const user = userEvent.setup();
    const fetchSpy = spyOnFetch();

    renderApp({ route: '/register' });

    await user.type(screen.getByLabelText(/name/i), 'Alice');
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'short7');
    await user.click(screen.getByRole('button', { name: /register|create account|sign up/i }));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await screen.findByText(/at least 8 characters/i)).toBeInTheDocument();
  });

  it('displays duplicate email error when the backend returns 409 Conflict', async () => {
    const user = userEvent.setup();
    spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(409, { detail: 'Email is already registered.' }),
    );

    renderApp({ route: '/register' });

    await user.type(screen.getByLabelText(/name/i), 'Alice');
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /register|create account|sign up/i }));

    expect(await screen.findByText(/email is already registered/i)).toBeInTheDocument();
    expect(screen.getByTestId('location-display')).toHaveTextContent('/register');
  });

  it('displays backend 422 validation errors returned by FastAPI', async () => {
    const user = userEvent.setup();
    spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(422, {
        detail: [
          {
            loc: ['body', 'email'],
            msg: 'Value error, Invalid email address format.',
            type: 'value_error',
          },
        ],
      }),
    );

    renderApp({ route: '/register' });

    await user.type(screen.getByLabelText(/name/i), 'Alice');
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /register|create account|sign up/i }));

    expect(await screen.findByText(/invalid email address format/i)).toBeInTheDocument();
  });

  it('displays a user-friendly error message on network failure', async () => {
    const user = userEvent.setup();
    spyOnFetch().mockRejectedValueOnce(new TypeError('Failed to fetch'));

    renderApp({ route: '/register' });

    await user.type(screen.getByLabelText(/name/i), 'Alice');
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');
    await user.click(screen.getByRole('button', { name: /register|create account|sign up/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/unable to connect|failed to fetch|try again/i);
  });

  it('shows a loading state and disables submit while registration is in progress', async () => {
    const user = userEvent.setup();
    let resolveRequest!: (response: Response) => void;
    spyOnFetch().mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveRequest = resolve;
      }),
    );

    renderApp({ route: '/register' });

    await user.type(screen.getByLabelText(/name/i), 'Alice');
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/password/i), 'strongpassword123');

    const submitButton = screen.getByRole('button', { name: /register|create account|sign up/i });
    await user.click(submitButton);

    expect(submitButton).toBeDisabled();
    expect(screen.getByRole('button', { name: /registering|creating|submitting/i })).toBeDisabled();

    resolveRequest(
      mockJsonResponse(201, {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Alice',
        email: 'alice@example.com',
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent('/login');
    });
  });
});
