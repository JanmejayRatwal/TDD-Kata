import { ApiError } from '../api/client';

/**
 * Extracts a user-facing error message from API errors, network rejections, or runtime errors.
 */
export function getErrorMessage(error: unknown, fallbackMessage: string): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof TypeError) {
    return 'Unable to connect to the server. Please check your connection and try again.';
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallbackMessage;
}
