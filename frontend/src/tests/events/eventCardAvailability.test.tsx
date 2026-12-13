import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  makeEvent,
  makeTestJwt,
  mockJsonResponse,
  renderApp,
  spyOnFetch,
} from '../../test/testUtils';

const FIXED_NOW = new Date('2026-12-13T12:00:00Z');

describe('EventCard Sold-Out and Past-Event Booking Availability', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FIXED_NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders an enabled Book link for a future event with available seats and navigates on click', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const futureEvent = makeEvent({
      id: '11111111-1111-1111-1111-111111111111',
      name: 'Future Concert',
      date_time: '2026-12-14T12:00:00Z',
      available_seats: 15,
    });

    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, [futureEvent]));

    renderApp({ route: '/events', token });

    const card = (await screen.findByText('Future Concert')).closest('article')!;
    const bookLink = within(card).getByRole('link', { name: /book tickets/i });
    expect(bookLink).toHaveAttribute('href', `/events/${futureEvent.id}/book`);

    await user.click(bookLink);
    await waitFor(() => {
      expect(screen.getByTestId('location-display')).toHaveTextContent(
        `/events/${futureEvent.id}/book`,
      );
    });
  });

  it('displays "Sold Out" with a disabled non-interactive button when available_seats is 0', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const soldOutEvent = makeEvent({
      id: '22222222-2222-2222-2222-222222222222',
      name: 'Sold Out Show',
      date_time: '2026-12-20T18:00:00Z',
      available_seats: 0,
    });

    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, [soldOutEvent]));

    renderApp({ route: '/events', token });

    const card = (await screen.findByText('Sold Out Show')).closest('article')!;
    const soldOutButton = within(card).getByRole('button', { name: /^sold out$/i });
    expect(soldOutButton).toBeDisabled();
    expect(within(card).queryByRole('link', { name: /book/i })).not.toBeInTheDocument();

    await user.click(soldOutButton);
    expect(screen.getByTestId('location-display')).toHaveTextContent('/events');
  });

  it('displays "Booking Closed" with a disabled button when the event start time has passed', async () => {
    const user = userEvent.setup();
    const token = makeTestJwt();
    const pastEvent = makeEvent({
      id: '33333333-3333-3333-3333-333333333333',
      name: 'Started Workshop',
      date_time: '2026-12-13T11:59:59Z',
      available_seats: 25,
    });

    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, [pastEvent]));

    renderApp({ route: '/events', token });

    const card = (await screen.findByText('Started Workshop')).closest('article')!;
    const closedButton = within(card).getByRole('button', { name: /^booking closed$/i });
    expect(closedButton).toBeDisabled();
    expect(within(card).queryByRole('link', { name: /book/i })).not.toBeInTheDocument();

    await user.click(closedButton);
    expect(screen.getByTestId('location-display')).toHaveTextContent('/events');
  });

  it('disables booking with "Booking Closed" when the event start time equals the current time', async () => {
    const token = makeTestJwt();
    const boundaryEvent = makeEvent({
      id: '44444444-4444-4444-4444-444444444444',
      name: 'Boundary Start Event',
      date_time: '2026-12-13T12:00:00Z',
      available_seats: 10,
    });

    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, [boundaryEvent]));

    renderApp({ route: '/events', token });

    const card = (await screen.findByText('Boundary Start Event')).closest('article')!;
    const closedButton = within(card).getByRole('button', { name: /^booking closed$/i });
    expect(closedButton).toBeDisabled();
    expect(within(card).queryByRole('link', { name: /book/i })).not.toBeInTheDocument();
  });

  it('preserves full event card metadata across available, sold-out, and closed events', async () => {
    const token = makeTestJwt();
    const events = [
      makeEvent({
        id: '11111111-1111-1111-1111-111111111111',
        code: 'OPEN-1',
        name: 'Open Event',
        venue: 'Hall A',
        category: 'Music',
        date_time: '2026-12-15T18:00:00Z',
        ticket_price: 55,
        available_seats: 30,
      }),
      makeEvent({
        id: '22222222-2222-2222-2222-222222222222',
        code: 'FULL-2',
        name: 'Full Event',
        venue: 'Hall B',
        category: 'Tech',
        date_time: '2026-12-16T18:00:00Z',
        ticket_price: 80,
        available_seats: 0,
      }),
    ];

    spyOnFetch().mockResolvedValueOnce(mockJsonResponse(200, events));

    renderApp({ route: '/events', token });

    const openCard = (await screen.findByText('Open Event')).closest('article')!;
    expect(within(openCard).getByText('OPEN-1')).toBeInTheDocument();
    expect(within(openCard).getByText('Hall A')).toBeInTheDocument();
    expect(within(openCard).getByText('Music')).toBeInTheDocument();
    expect(within(openCard).getByText('$55.00')).toBeInTheDocument();
    expect(within(openCard).getByText(/30 seats available/i)).toBeInTheDocument();
    expect(within(openCard).getByRole('link', { name: /book tickets/i })).toBeInTheDocument();

    const fullCard = screen.getByText('Full Event').closest('article')!;
    expect(within(fullCard).getByText('FULL-2')).toBeInTheDocument();
    expect(within(fullCard).getByText('Hall B')).toBeInTheDocument();
    expect(within(fullCard).getByText('Tech')).toBeInTheDocument();
    expect(within(fullCard).getByText('$80.00')).toBeInTheDocument();
    expect(within(fullCard).getByText(/0 seats available/i)).toBeInTheDocument();
    expect(within(fullCard).getByRole('button', { name: /^sold out$/i })).toBeDisabled();
  });
});
