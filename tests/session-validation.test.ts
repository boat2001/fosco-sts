import test from 'node:test';
import assert from 'node:assert/strict';
import { isSessionUser } from '../src/utils/sessionValidation';

test('rejects malformed cached profiles and successful responses without a usable user', () => {
  for (const value of [null, [], 'profile', {}, { id: 'student', role: 'STUDENT' }, { id: '', email: '', firstName: '', lastName: '', role: 'ADMIN' }]) {
    assert.equal(isSessionUser(value), false);
  }
});

test('accepts every supported account role and rejects unknown roles', () => {
  const profile = { id: 'account-1', email: 'user@example.test', firstName: 'Test', lastName: 'User' };
  for (const role of ['ADMIN', 'STS_COORDINATOR', 'STUDENT', 'STAFF', 'LECTURER', 'SUPERVISOR', 'ASSESSMENT_OFFICER']) {
    assert.equal(isSessionUser({ ...profile, role }), true);
  }
  assert.equal(isSessionUser({ ...profile, role: 'UNKNOWN' }), false);
});
