import { apiRequest } from './client';
import type { LoginPayload, RegisterPayload, TokenResponse, UserResponse } from './types';

/** Registers a new user account via POST /api/auth/register. */
export function registerUser(payload: RegisterPayload): Promise<UserResponse> {
  return apiRequest<UserResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
    auth: false,
  });
}

/** Authenticates user credentials via POST /api/auth/login. */
export function loginUser(payload: LoginPayload): Promise<TokenResponse> {
  return apiRequest<TokenResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
    auth: false,
  });
}
