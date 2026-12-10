import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { createBrowserStorage, createRequestId } from '../src/utils/browserCompatibility';

test('request IDs work without randomUUID (HTTP and older Safari)', () => {
  const cryptoApi = { getRandomValues: webcrypto.getRandomValues.bind(webcrypto) } as Pick<Crypto, 'getRandomValues'>;
  const ids = Array.from({ length: 1000 }, () => createRequestId(cryptoApi));
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('request IDs use native UUID when available', () => {
  const expected = '00000000-0000-4000-8000-000000000000';
  assert.equal(createRequestId({ randomUUID: () => expected, getRandomValues: () => { throw new Error('Unexpected fallback'); } }), expected);
});

test('blocked storage still supports sign-in, view changes, and logout in this tab', () => {
  const storage = createBrowserStorage(() => { throw new DOMException('Blocked', 'SecurityError'); });
  assert.equal(storage.getItem('sts_token'), null);
  storage.setItem('sts_token', 'session');
  storage.setItem('sts_active_view', 'APP');
  assert.equal(storage.getItem('sts_token'), 'session');
  assert.equal(storage.getItem('sts_active_view'), 'APP');
  storage.removeItem('sts_token');
  assert.equal(storage.getItem('sts_token'), null);
});

test('quota errors preserve the session in memory', () => {
  const storage = createBrowserStorage(() => ({
    getItem: () => null,
    setItem: () => { throw new DOMException('Full', 'QuotaExceededError'); },
    removeItem: () => { throw new Error('Blocked'); }
  }));
  storage.setItem('sts_token', 'session');
  assert.equal(storage.getItem('sts_token'), 'session');
  storage.removeItem('sts_token');
  assert.equal(storage.getItem('sts_token'), null);
});
