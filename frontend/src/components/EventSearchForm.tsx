import { useState, type FormEvent } from 'react';
import type { EventSearchParams } from '../api/types';
import { ErrorAlert } from './ErrorAlert';

export interface EventSearchFormProps {
  isSearching: boolean;
  onSearch: (params: EventSearchParams) => void;
  onClear: () => void;
}

interface FilterState {
  name: string;
  venue: string;
  category: string;
  startDate: string;
  endDate: string;
  minPrice: string;
  maxPrice: string;
}

const INITIAL_FILTERS: FilterState = {
  name: '',
  venue: '',
  category: '',
  startDate: '',
  endDate: '',
  minPrice: '',
  maxPrice: '',
};

const FIELD_CLASS =
  'mt-1.5 h-10 w-full rounded-lg border border-stone-300 bg-[#fafaf8] px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600/20';

function validateFilters(filters: FilterState): string | null {
  if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) {
    return 'Invalid date range: start date must not be later than end date.';
  }

  const hasMinPrice = filters.minPrice.trim() !== '';
  const hasMaxPrice = filters.maxPrice.trim() !== '';
  const minPriceValue = hasMinPrice ? Number(filters.minPrice) : null;
  const maxPriceValue = hasMaxPrice ? Number(filters.maxPrice) : null;

  if (
    (minPriceValue !== null && (Number.isNaN(minPriceValue) || minPriceValue < 0)) ||
    (maxPriceValue !== null && (Number.isNaN(maxPriceValue) || maxPriceValue < 0))
  ) {
    return 'Price filters must be non-negative (0 or greater).';
  }

  if (minPriceValue !== null && maxPriceValue !== null && minPriceValue > maxPriceValue) {
    return 'Invalid price range: minimum price cannot be greater than maximum price.';
  }

  return null;
}

export function EventSearchForm({ isSearching, onSearch, onClear }: EventSearchFormProps) {
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [validationError, setValidationError] = useState<string | null>(null);

  function updateField<K extends keyof FilterState>(field: K, value: FilterState[K]) {
    setFilters((prev) => ({ ...prev, [field]: value }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const error = validateFilters(filters);
    setValidationError(error);
    if (error) {
      return;
    }

    onSearch({
      name: filters.name,
      venue: filters.venue,
      category: filters.category,
      start_date: filters.startDate,
      end_date: filters.endDate,
      min_price: filters.minPrice,
      max_price: filters.maxPrice,
    });
  }

  function handleClear() {
    setFilters(INITIAL_FILTERS);
    setValidationError(null);
    onClear();
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-2xl border border-stone-200/90 bg-white p-5 shadow-lg shadow-slate-900/5 sm:p-6"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
        <h2 className="text-xs font-bold tracking-[0.08em] text-slate-800 uppercase">
          Search &amp; Filter
        </h2>
        <span className="text-xs text-slate-500">Filter by venue, category, dates, or budget</span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="search-name" className="block text-xs font-semibold tracking-wide text-slate-600 uppercase">
            Event Name
          </label>
          <input
            id="search-name"
            type="text"
            value={filters.name}
            onChange={(e) => updateField('name', e.target.value)}
            placeholder="Search by name"
            className={FIELD_CLASS}
          />
        </div>

        <div>
          <label htmlFor="search-venue" className="block text-xs font-semibold tracking-wide text-slate-600 uppercase">
            Venue
          </label>
          <input
            id="search-venue"
            type="text"
            value={filters.venue}
            onChange={(e) => updateField('venue', e.target.value)}
            placeholder="Filter by venue"
            className={FIELD_CLASS}
          />
        </div>

        <div>
          <label htmlFor="search-category" className="block text-xs font-semibold tracking-wide text-slate-600 uppercase">
            Category
          </label>
          <input
            id="search-category"
            type="text"
            value={filters.category}
            onChange={(e) => updateField('category', e.target.value)}
            placeholder="Concert, Conference..."
            className={FIELD_CLASS}
          />
        </div>

        <div>
          <label htmlFor="search-start-date" className="block text-xs font-semibold tracking-wide text-slate-600 uppercase">
            Start Date
          </label>
          <input
            id="search-start-date"
            type="date"
            value={filters.startDate}
            onChange={(e) => updateField('startDate', e.target.value)}
            className={FIELD_CLASS}
          />
        </div>

        <div>
          <label htmlFor="search-end-date" className="block text-xs font-semibold tracking-wide text-slate-600 uppercase">
            End Date
          </label>
          <input
            id="search-end-date"
            type="date"
            value={filters.endDate}
            onChange={(e) => updateField('endDate', e.target.value)}
            className={FIELD_CLASS}
          />
        </div>

        <div>
          <label htmlFor="search-min-price" className="block text-xs font-semibold tracking-wide text-slate-600 uppercase">
            Minimum Price
          </label>
          <input
            id="search-min-price"
            type="number"
            step="0.01"
            value={filters.minPrice}
            onChange={(e) => updateField('minPrice', e.target.value)}
            placeholder="0.00"
            className={`${FIELD_CLASS} tabular-nums`}
          />
        </div>

        <div>
          <label htmlFor="search-max-price" className="block text-xs font-semibold tracking-wide text-slate-600 uppercase">
            Maximum Price
          </label>
          <input
            id="search-max-price"
            type="number"
            step="0.01"
            value={filters.maxPrice}
            onChange={(e) => updateField('maxPrice', e.target.value)}
            placeholder="Any"
            className={`${FIELD_CLASS} tabular-nums`}
          />
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <button
            type="submit"
            disabled={isSearching}
            className="h-10 flex-1 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Search
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={isSearching}
            className="h-10 rounded-lg border border-stone-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Clear Filters
          </button>
        </div>
      </div>

      <ErrorAlert message={validationError} className="mt-4" />
    </form>
  );
}
