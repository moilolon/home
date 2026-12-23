import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { signInFailure } from './sign-in-failure.ts';

describe('signInFailure', () => {
  it('is no-access when the message says the account is not on the list', () => {
    const message = 'This account is not on the list.';
    // The exchange gives the message alone; the return URL, with its error, which does not count
    assert.equal(signInFailure({ message }), 'no-access');
    assert.equal(signInFailure({ error: 'server_error', errorCode: 'hook', message }), 'no-access');
    assert.equal(signInFailure({ error: 'access_denied', message }), 'no-access');
  });

  it('is no-access in any casing and with other text around the message', () => {
    for (const message of [
      'THIS ACCOUNT IS NOT ON THE LIST.',
      'Error running hook: this account is not on the list. (403)',
    ]) {
      assert.equal(signInFailure({ message }), 'no-access', message);
    }
  });

  it('is cancelled when the visitor said no at GitHub: access_denied with no error_code', () => {
    assert.equal(signInFailure({ error: 'access_denied' }), 'cancelled');
    assert.equal(
      signInFailure({ error: 'access_denied', errorCode: null, message: 'The user denied' }),
      'cancelled',
    );
  });

  it('is failed for anything else', () => {
    for (const failure of [
      {},
      { message: '' },
      { message: 'invalid flow state' },
      { error: 'server_error' },
      { errorCode: 'bad_oauth_state' },
      { error: 'access_denied', errorCode: 'provider_disabled' },
      // An error_code that is there but empty still counts
      { error: 'access_denied', errorCode: '' },
    ]) {
      assert.equal(signInFailure(failure), 'failed', JSON.stringify(failure));
    }
  });
});
