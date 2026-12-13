const DEFAULT_API_BASE_URL = 'http://localhost:8000';

/**
 * Returns the configured FastAPI backend base URL without a trailing slash.
 */
export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL;
  const baseUrl = configured && configured.trim() ? configured.trim() : DEFAULT_API_BASE_URL;
  return baseUrl.replace(/\/+$/, '');
}
