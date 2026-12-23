export type SignInFailure = 'cancelled' | 'no-access' | 'failed';

// The message of the two auth hooks (supabase/migrations/003); supabase/supabase.test.ts checks
// that what they say is recognised here.
const NOT_ON_THE_LIST = /not on the list/i;

/**
 * Why a sign-in ended with no session, from what the return URL or Supabase says. `error` and
 * `errorCode` are the parameters of the URL, `null` when they are not there; `message` is its
 * description or that of the failed exchange.
 */
export function signInFailure({ error = null, errorCode = null, message = null }: {
  error?: string | null;
  errorCode?: string | null;
  message?: string | null;
}): SignInFailure {
  if (message !== null && NOT_ON_THE_LIST.test(message)) return 'no-access';
  // GitHub's own refusal (the visitor said no) comes as access_denied with no error_code
  return error === 'access_denied' && errorCode === null ? 'cancelled' : 'failed';
}
