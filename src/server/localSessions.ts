import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Process-local key deliberately invalidates local development sessions on restart.
const key = randomBytes(32);
const lifetimeMs = 8 * 60 * 60 * 1000;
export function issueLocalToken(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ userId, expires: Date.now() + lifetimeMs })).toString('base64url');
  return `${payload}.${createHmac('sha256', key).update(payload).digest('base64url')}`;
}

export function verifyLocalToken(token: string): string | undefined {
  if (token.length > 2048) return undefined;
  const parts = token.split('.');
  if (parts.length !== 2) return undefined;
  const expected = createHmac('sha256', key).update(parts[0]).digest('base64url');
  const supplied = Buffer.from(parts[1]);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, Buffer.from(expected))) return undefined;
  try {
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    return typeof payload.userId === 'string' && Number.isFinite(payload.expires) && payload.expires > Date.now()
      ? payload.userId : undefined;
  } catch { return undefined; }
}
