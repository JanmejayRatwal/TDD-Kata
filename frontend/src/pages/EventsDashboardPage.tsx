import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { fetchUpcomingEvents, searchEvents } from '../api/events';
import type { EventResponse, EventSearchParams } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { EventCard } from '../components/EventCard';
import { EventSearchForm } from '../components/EventSearchForm';
import { getErrorMessage } from '../utils/errors';

export function EventsDashboardPage() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [events, setEvents] = useState<EventResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleRequestError = useCallback(
    (error: unknown, fallback: string) => {
      if (error instanceof ApiError && error.status === 401) {
        logout();
        navigate('/login', { replace: true });
        return;
      }
      setErrorMessage(getErrorMessage(error, fallback));
    },
    [logout, navigate],
  );

  const loadUpcomingEvents = useCallback(
    async (isCancelled?: () => boolean) => {
      setIsLoading(true);
      setHasSearched(false);
      setErrorMessage(null);
      try {
        const loaded = await fetchUpcomingEvents();
        if (!isCancelled?.()) {
          setEvents(loaded);
        }
      } catch (error) {
        if (!isCancelled?.()) {
          handleRequestError(error, 'Failed to load events.');
        }
      } finally {
        if (!isCancelled?.()) {
          setIsLoading(false);
        }
      }
    },
    [handleRequestError],
  );

  useEffect(() => {
    let cancelled = false;
    void loadUpcomingEvents(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadUpcomingEvents]);

  async function handleSearch(params: EventSearchParams) {
    setIsSearching(true);
    setHasSearched(true);
    setErrorMessage(null);
    try {
      const results = await searchEvents(params);
      setEvents(results);
    } catch (error) {
      handleRequestError(error, 'Failed to search events.');
    } finally {
      setIsSearching(false);
    }
  }

  function handleClearFilters() {
    void loadUpcomingEvents();
  }

  function handleLogout() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Upcoming Events</h1>
            <p className="text-sm text-slate-600">
              Browse and filter available events to book your tickets.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Log out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <EventSearchForm
          isSearching={isSearching}
          onSearch={handleSearch}
          onClear={handleClearFilters}
        />

        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {errorMessage}
          </div>
        )}

        {(isLoading || isSearching) && (
          <p className="text-sm font-medium text-slate-600">
            {isSearching ? 'Searching events...' : 'Loading events...'}
          </p>
        )}

        {!isLoading && !isSearching && !errorMessage && events.length === 0 && (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
            {hasSearched
              ? 'No matching events found. Try adjusting your search filters.'
              : 'No upcoming events are currently available.'}
          </div>
        )}

        {!isLoading && !isSearching && events.length > 0 && (
          <section
            aria-label="Event results"
            className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
          >
            {events.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </section>
        )}
      </main>
    </div>
  );
}
