import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { makeTestJwt, mockJsonResponse, renderApp, spyOnFetch } from '../../test/testUtils';

describe('Authentication Right-Panel Visual Refinement', () => {
  it('renders subtle non-interactive ticket backdrop artwork on /login while keeping the left navy panel and sign-in form dominant', () => {
    renderApp({ route: '/login' });

    // Preserve left dark navy stage identity
    expect(screen.getByText('EventPass')).toBeInTheDocument();
    expect(screen.getByText(/live events & instant passes/i)).toBeInTheDocument();

    // Right panel includes dedicated decorative artwork hidden from assistive technology
    const rightPanel = screen.getByTestId('auth-right-panel');
    const artwork = within(rightPanel).getByTestId('auth-right-artwork');
    expect(artwork).toHaveAttribute('aria-hidden', 'true');
    expect(artwork.className).toMatch(/pointer-events-none/);

    // Form controls remain readable and interactive inside the right panel
    expect(within(rightPanel).getByRole('heading', { name: /sign in/i })).toBeInTheDocument();
    expect(within(rightPanel).getByLabelText(/email/i)).toBeVisible();
    expect(within(rightPanel).getByRole('button', { name: /sign in/i })).toBeEnabled();
  });

  it('renders subtle right-panel decorative artwork on /register and preserves registration submission', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const fetchSpy = spyOnFetch().mockResolvedValueOnce(
      mockJsonResponse(201, {
        id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        name: 'Alice Wonder',
        email: 'alice@example.com',
      }),
    );

    renderApp({ route: '/register' });

    const rightPanel = screen.getByTestId('auth-right-panel');
    const artwork = within(rightPanel).getByTestId('auth-right-artwork');
    expect(artwork).toHaveAttribute('aria-hidden', 'true');

    await user.type(screen.getByLabelText(/full name|name/i), 'Alice Wonder');
    await user.type(screen.getByLabelText(/email/i), 'alice@example.com');
    await user.type(screen.getByLabelText(/^password/i), 'SecurePass123');
    await user.click(screen.getByRole('button', { name: /create account|register/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
    expect(token).toBeTruthy();
  });
});
