import type { User } from '../types';

/** Validate data before a cached or remote profile reaches dashboard rendering. */
export function isSessionUser(value: unknown): value is User {
  if (!value || typeof value !== 'object') return false;
  const user = value as Record<string, unknown>;
  return typeof user.id === 'string' && user.id.length > 0
    && typeof user.email === 'string'
    && typeof user.firstName === 'string' && typeof user.lastName === 'string'
    && ['ADMIN', 'STS_COORDINATOR', 'STUDENT', 'STAFF', 'LECTURER', 'SUPERVISOR', 'ASSESSMENT_OFFICER'].includes(user.role as string);
}
