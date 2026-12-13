import { clearStoredToken, getStoredToken } from '../api/client';

interface JwtPayload {
  sub?: unknown;
  exp?: unknown;
}

function decodeBase64UrlJson(segment: string): unknown {
  if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new Error('Malformed base64url segment.');
  }
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const decoded = window.atob(padded);
  return JSON.parse(decoded);
}

/**
 * Validates that a JWT has 3 base64url segments, a string `sub` claim, and an unexpired `exp`.
 */
export function isValidJwtToken(token: string | null): token is string {
  if (!token) {
    return false;
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    return false;
  }

  try {
    const header = decodeBase64UrlJson(parts[0]);
    const payload = decodeBase64UrlJson(parts[1]) as JwtPayload;
    if (
      typeof header !== 'object' ||
      header === null ||
      typeof payload !== 'object' ||
      payload === null
    ) {
      return false;
    }

    if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
      return false;
    }

    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      return false;
    }

    return payload.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}

/**
 * Reads the persisted JWT and clears it automatically if malformed or expired.
 */
export function getValidStoredToken(): string | null {
  const token = getStoredToken();
  if (!token) {
    return null;
  }
  if (!isValidJwtToken(token)) {
    clearStoredToken();
    return null;
  }
  return token;
}
