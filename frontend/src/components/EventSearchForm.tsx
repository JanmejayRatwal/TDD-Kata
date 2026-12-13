import { useState, type FormEvent } from 'react';
import type { EventSearchParams } from '../api/types';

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
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="search-name" className="block text-sm font-medium text-slate-700">
            Event Name
          </label>
          <input
            id="search-name"
            type="text"
            value={filters.name}
            onChange={(e) => updateField('name', e.target.value)}
            placeholder="Search by name"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>

        <div>
          <label htmlFor="search-venue" className="block text-sm font-medium text-slate-700">
            Venue
          </label>
          <input
            id="search-venue"
            type="text"
            value={filters.venue}
            onChange={(e) => updateField('venue', e.target.value)}
            placeholder="Filter by venue"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>

        <div>
          <label htmlFor="search-category" className="block text-sm font-medium text-slate-700">
            Category
          </label>
          <input
            id="search-category"
            type="text"
            value={filters.category}
            onChange={(e) => updateField('category', e.target.value)}
            placeholder="e.g. Concert, Conference"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>

        <div>
          <label htmlFor="search-start-date" className="block text-sm font-medium text-slate-700">
            Start Date
          </label>
          <input
            id="search-start-date"
            type="date"
            value={filters.startDate}
            onChange={(e) => updateField('startDate', e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>

        <div>
          <label htmlFor="search-end-date" className="block text-sm font-medium text-slate-700">
            End Date
          </label>
          <input
            id="search-end-date"
            type="date"
            value={filters.endDate}
            onChange={(e) => updateField('endDate', e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>

        <div>
          <label htmlFor="search-min-price" className="block text-sm font-medium text-slate-700">
            Minimum Price
          </label>
          <input
            id="search-min-price"
            type="number"
            step="0.01"
            value={filters.minPrice}
            onChange={(e) => updateField('minPrice', e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>

        <div>
          <label htmlFor="search-max-price" className="block text-sm font-medium text-slate-700">
            Maximum Price
          </label>
          <input
            id="search-max-price"
            type="number"
            step="0.01"
            value={filters.maxPrice}
            onChange={(e) => updateField('maxPrice', e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>

        <div className="flex items-end gap-2">
          <button
            type="submit"
            disabled={isSearching}
            className="flex-1 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Search
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={isSearching}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Clear Filters
          </button>
        </div>
      </div>

      {validationError && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          {validationError}
        </div>
      )}
    </form>
  );
}
