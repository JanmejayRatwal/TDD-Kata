import { useCallback, useEffect, useState } from 'react';
import { fetchUpcomingEvents, searchEvents } from '../api/events';
import type { EventResponse, EventSearchParams } from '../api/types';
import { AppHeader } from '../components/AppHeader';
import { ErrorAlert } from '../components/ErrorAlert';
import { EventCard } from '../components/EventCard';
import { EventSearchForm } from '../components/EventSearchForm';
import { LoadingState } from '../components/LoadingState';
import { useApiErrorHandler } from '../hooks/useApiErrorHandler';

export function EventsDashboardPage() {
  const { handleApiError } = useApiErrorHandler();
  const [events, setEvents] = useState<EventResponse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
          const message = handleApiError(error, 'Failed to load events.');
          if (message !== null) {
            setErrorMessage(message);
          }
        }
      } finally {
        if (!isCancelled?.()) {
          setIsLoading(false);
        }
      }
    },
    [handleApiError],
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
      const message = handleApiError(error, 'Failed to search events.');
      if (message !== null) {
        setErrorMessage(message);
      }
    } finally {
      setIsSearching(false);
    }
  }

  function handleClearFilters() {
    void loadUpcomingEvents();
  }

  const gridClassName =
    events.length === 1
      ? 'grid grid-cols-1 gap-6'
      : events.length === 2
        ? 'grid grid-cols-1 gap-6 md:grid-cols-2'
        : 'grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3';

  return (
    <div className="min-h-screen bg-[#f6f5f1]">
      <AppHeader
        title="Upcoming Events"
        subtitle="Discover live concerts, conferences, and curated workshops with instant seat booking."
      />

      <main className="relative z-10 mx-auto -mt-6 max-w-6xl space-y-6 px-4 pb-12 sm:px-6">
        <EventSearchForm
          isSearching={isSearching}
          onSearch={handleSearch}
          onClear={handleClearFilters}
        />

        <ErrorAlert message={errorMessage} />

        {(isLoading || isSearching) && (
          <LoadingState message={isSearching ? 'Searching events...' : 'Loading events...'} />
        )}

        {!isLoading && !isSearching && !errorMessage && events.length === 0 && (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center shadow-xs">
            <p className="text-base font-semibold text-slate-800">
              {hasSearched
                ? 'No matching events found. Try adjusting your search filters.'
                : 'No upcoming events are currently available.'}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {hasSearched
                ? 'Clear your active filters to return to the full upcoming lineup.'
                : 'Check back soon for newly announced dates and venues.'}
            </p>
          </div>
        )}

        {!isLoading && !isSearching && events.length > 0 && (
          <section aria-label="Event results" className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase tabular-nums">
                Showing {events.length} {events.length === 1 ? 'event' : 'events'}
              </p>
            </div>
            <div className={gridClassName}>
              {events.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  featured={events.length === 1}
                />
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
