-- A token reads rows only while its session exists. An access token is good until it runs out
-- (jwt_expiry in supabase/config.toml), also after a sign-out has ended its session, and until here
-- a policy looked only at the role in it. Now it asks too whether the session is still there.
--
-- Policies replaced, all there are for a signed-in person: one.
--   contact_messages_owner_select on public.contact_messages (004), which keeps its name, its
--   command, its role and its condition, and gains the session.
-- allowed_users_auth_admin_select (003) is for the hooks, which have no session, and stays as it is.
-- No row, no column and no grant on a table is touched.
--
-- supabase db push runs the file in one transaction, as in 005, so there is no moment with no
-- policy. If there were one, RLS stays on: with no policy nobody but service_role reads.

-- A schema the Data API does not expose: a function that runs with the rights of its owner must not
-- be callable from outside. The public roles get no USAGE, as a policy does not need it: it holds
-- the function itself and not its name, and asks only for EXECUTE.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM anon, authenticated, PUBLIC;

-- Whether the session of the request's token still exists, and is of the person of that token.
-- Supabase Auth deletes the row of auth.sessions at a sign-out, and with its user, and keeps it, with
-- its id, when the token is renewed. A session ended by a time limit may keep its row, and then
-- counts as open. With no token, or one with no session_id, it is false.
-- SECURITY DEFINER because authenticated cannot read auth.sessions, nor should it: it gives a yes or
-- no about the caller's own token, and takes no argument, so nobody can ask about another session.
-- It says nothing of roles: the policy of each table names its own, whatever roles there are.
CREATE OR REPLACE FUNCTION private.session_is_open()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.sessions s
    WHERE s.id = (auth.jwt() ->> 'session_id')::UUID
      AND s.user_id = (auth.jwt() ->> 'sub')::UUID
  )
$$;

-- Only authenticated, the role of the policies that call it.
REVOKE EXECUTE ON FUNCTION private.session_is_open() FROM anon, authenticated, PUBLIC;
GRANT EXECUTE ON FUNCTION private.session_is_open() TO authenticated;

-- The function reads as the role that runs this file. If that role could not read auth.sessions, or
-- RLS hid its rows, every session would look ended: then this fails, and the whole file with it.
DO $$
BEGIN
  IF NOT has_table_privilege('auth.sessions', 'SELECT') OR row_security_active('auth.sessions') THEN
    RAISE EXCEPTION 'this role cannot read auth.sessions whole, and session_is_open() needs it';
  END IF;
END
$$;

-- Each condition in its own (SELECT …), so that it is worked out once per query and not per row.
-- A policy for another role, on this table or on another, carries the second one too.
DROP POLICY IF EXISTS contact_messages_owner_select ON public.contact_messages;
CREATE POLICY contact_messages_owner_select ON public.contact_messages
  FOR SELECT TO authenticated
  USING (
    (SELECT auth.jwt() ->> 'user_role') = 'owner'
    AND (SELECT private.session_is_open())
  );
