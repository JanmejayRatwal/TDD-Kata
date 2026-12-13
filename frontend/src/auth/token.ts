import { clearStoredToken, getStoredToken } from '../api/client';

interface JwtPayload {
  sub?: unknown;
  exp?: unknown;
  is_admin?: unknown;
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

function parseValidJwtPayload(token: string | null): JwtPayload | null {
  if (!token) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) {
    return null;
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
      return null;
    }

    if (typeof payload.sub !== 'string' || !payload.sub.trim()) {
      return null;
    }

    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      return null;
    }

    if (payload.exp * 1000 <= Date.now()) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

/**
 * Validates that a JWT has 3 base64url segments, a string `sub` claim, and an unexpired `exp`.
 */
export function isValidJwtToken(token: string | null): token is string {
  return parseValidJwtPayload(token) !== null;
}

/**
 * Returns true only when the token is valid, unexpired, and explicitly carries `is_admin: true`.
 */
export function isAdminJwtToken(token: string | null): boolean {
  const payload = parseValidJwtPayload(token);
  return payload !== null && payload.is_admin === true;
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
