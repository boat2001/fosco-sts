import assert from 'node:assert/strict';
import { it } from 'node:test';
import { issueLocalToken, verifyLocalToken } from '../src/server/localSessions';

it('authenticates signed tokens and rejects tampering, forged identities and expired tokens', () => {
  const token = issueLocalToken('user_with_underscores');
  assert.equal(verifyLocalToken(token), 'user_with_underscores');
  assert.equal(verifyLocalToken('jwt_token_admin_123'), undefined);
  assert.equal(verifyLocalToken(`${token}!`), undefined);
  assert.equal(verifyLocalToken(`e30.${token.split('.')[1]}`), undefined);
  assert.equal(verifyLocalToken('x'.repeat(3000)), undefined);
  const originalNow = Date.now;
  try {
    Date.now = () => originalNow() + 8 * 60 * 60 * 1000 + 1;
    assert.equal(verifyLocalToken(token), undefined);
  } finally { Date.now = originalNow; }
});
