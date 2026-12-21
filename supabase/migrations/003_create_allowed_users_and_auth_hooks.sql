-- Who may sign in to the moilolon.com sites, and the two Supabase Auth hooks that enforce it.
--
-- allowed_users is the list. GitHub is the only provider, and nobody signs up unless their
-- GitHub id is on the list (before_user_created); nobody keeps a session once they are off it
-- (custom_access_token), and the token carries their role as the claim user_role.

CREATE TABLE IF NOT EXISTS public.allowed_users (
  github_id BIGINT PRIMARY KEY,
  login TEXT NOT NULL,
  role TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW() NOT NULL
);

COMMENT ON TABLE public.allowed_users IS 'GitHub accounts allowed to sign in to the moilolon.com sites, and their role';
COMMENT ON COLUMN public.allowed_users.github_id IS 'Numeric id of the GitHub account (public, and it never changes, unlike the login)';
COMMENT ON COLUMN public.allowed_users.login IS 'GitHub login, only to read the list: it is not checked';
COMMENT ON COLUMN public.allowed_users.role IS 'Role the access token carries as user_role, for example owner';
COMMENT ON COLUMN public.allowed_users.created_at IS 'When the account was added to the list';

-- RLS on, and nothing for the public roles: only the auth hooks (supabase_auth_admin) read it.
-- This migration grants service_role nothing on it and revokes nothing from it (the table is
-- managed by migrations); what service_role holds comes from the project's default privileges.
ALTER TABLE public.allowed_users ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.allowed_users FROM anon, authenticated, PUBLIC;
GRANT SELECT ON public.allowed_users TO supabase_auth_admin;

DROP POLICY IF EXISTS allowed_users_auth_admin_select ON public.allowed_users;
CREATE POLICY allowed_users_auth_admin_select ON public.allowed_users
  FOR SELECT TO supabase_auth_admin USING (true);

-- The owner. A GitHub id is public.
INSERT INTO public.allowed_users (github_id, login, role)
VALUES (17927894, 'moilolon', 'owner')
ON CONFLICT (github_id) DO NOTHING;

-- Hook before_user_created: rejects a sign-up that is not GitHub, or whose GitHub id is not on
-- the list. At that point identities is empty: the id arrives in user_metadata (provider_id,
-- and sub), as the spike of the login plan observed against the real project.
CREATE OR REPLACE FUNCTION public.before_user_created_hook(event JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  provider TEXT := event->'user'->'app_metadata'->>'provider';
  meta JSONB := COALESCE(event->'user'->'user_metadata', '{}'::JSONB);
  gid TEXT := COALESCE(meta->>'provider_id', meta->>'sub');
BEGIN
  IF provider = 'github'
     AND gid ~ '^[0-9]{1,18}$'
     AND EXISTS (SELECT 1 FROM public.allowed_users WHERE github_id = gid::BIGINT) THEN
    RETURN '{}'::JSONB;
  END IF;

  RETURN jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'This account is not on the list.'
  ));
END;
$$;

-- Hook custom_access_token: puts the role of the list in the token as user_role, and fails if
-- the user is no longer on it (so no session is opened or refreshed for them).
CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  gid TEXT;
  identities INT;
  user_role TEXT;
BEGIN
  -- Exactly one GitHub identity, or no token: with two, which one counts would be arbitrary.
  SELECT count(*), min(i.provider_id) INTO identities, gid
  FROM auth.identities i
  WHERE i.user_id = (event->>'user_id')::UUID AND i.provider = 'github';

  IF identities = 1 AND gid ~ '^[0-9]{1,18}$' THEN
    SELECT a.role INTO user_role
    FROM public.allowed_users a
    WHERE a.github_id = gid::BIGINT;
  END IF;

  IF user_role IS NULL THEN
    RETURN jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'This account is not on the list.'
    ));
  END IF;

  RETURN jsonb_set(event, '{claims,user_role}', to_jsonb(user_role));
END;
$$;

-- Only Supabase Auth calls them: nothing through the public API (/rest/v1/rpc). EXECUTE is
-- revoked from anon, authenticated and PUBLIC and granted to supabase_auth_admin; service_role is
-- not touched here (it may keep what the project's default privileges give it).
GRANT USAGE ON SCHEMA public TO supabase_auth_admin;

REVOKE EXECUTE ON FUNCTION public.before_user_created_hook(JSONB) FROM anon, authenticated, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.custom_access_token_hook(JSONB) FROM anon, authenticated, PUBLIC;
GRANT EXECUTE ON FUNCTION public.before_user_created_hook(JSONB) TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION public.custom_access_token_hook(JSONB) TO supabase_auth_admin;
