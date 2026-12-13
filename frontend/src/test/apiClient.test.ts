import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ACCESS_TOKEN_STORAGE_KEY,
  ApiError,
  apiRequest,
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from '../api/client';
import { getApiBaseUrl } from '../config/env';

describe('Frontend foundation: config and API client', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('resolves the backend API base URL from VITE_API_BASE_URL without trailing slash', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:9000/');
    expect(getApiBaseUrl()).toBe('http://localhost:9000');
  });

  it('defaults the backend API base URL to http://localhost:8000', () => {
    vi.stubEnv('VITE_API_BASE_URL', '');
    expect(getApiBaseUrl()).toBe('http://localhost:8000');
  });

  it('injects JSON and Bearer Authorization headers when a token is stored', async () => {
    setStoredToken('jwt-abc-123');
    expect(getStoredToken()).toBe('jwt-abc-123');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await apiRequest('/api/events', {
      method: 'POST',
      body: JSON.stringify({ sample: true }),
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('http://localhost:8000/api/events');
    const headers = init?.headers as Headers;
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Authorization')).toBe('Bearer jwt-abc-123');

    clearStoredToken();
    expect(window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('throws ApiError with string detail on 409 conflicts', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Email is already registered.' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await expect(
      apiRequest('/api/auth/register', { method: 'POST', body: '{}' }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      detail: 'Email is already registered.',
      message: 'Email is already registered.',
    });
  });

  it('throws ApiError formatting FastAPI 422 validation detail arrays', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          detail: [{ loc: ['body', 'password'], msg: 'String should have at least 8 characters' }],
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    let capturedError: unknown;
    try {
      await apiRequest('/api/auth/register', { method: 'POST', body: '{}' });
    } catch (error) {
      capturedError = error;
    }

    expect(capturedError).toBeInstanceOf(ApiError);
    expect((capturedError as ApiError).status).toBe(422);
    expect((capturedError as ApiError).message).toContain('at least 8 characters');
  });
});
