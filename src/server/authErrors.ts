/**
 * STS Management System
 * Typed authentication failures, so the API can tell "wrong password" apart
 * from "the auth service is temporarily unreachable".
 */

export type AuthErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_NOT_CONFIRMED'
  | 'PROFILE_MISSING'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE';

export class AuthServiceError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: AuthErrorCode
  ) {
    super(message);
    this.name = 'AuthServiceError';
  }
}

export const authUnavailable = () =>
  new AuthServiceError(
    'The sign-in service is temporarily unavailable. Please try again in a moment.',
    503,
    'SERVICE_UNAVAILABLE'
  );

/** Network failures, timeouts and 5xx responses are worth one more try. */
export const isTransientAuthFailure = (error: unknown): boolean => {
  if (!error) return false;
  const err = error as { name?: string; status?: number; message?: string };
  if (err.name === 'AuthRetryableFetchError') return true;
  if (typeof err.status === 'number' && (err.status === 0 || err.status >= 500)) return true;
  return /fetch failed|network|timeout|ECONNRESET|ETIMEDOUT|socket hang up/i.test(err.message || '');
};

export const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
