-- Proves that the database has what supabase/migrations/ defines and that it behaves as
-- .claude/rules/supabase.md says. How to run it is in that rule, in *Applying*.
--
-- It leaves nothing behind. Everything runs in one transaction that ends in ROLLBACK; the only
-- statements that write are the INSERTs of made-up rows, and they are also undone inside the DO
-- block, by an exception it raises and catches itself (VR001). It creates no object. The values
-- are invented: no real id, name or email is written here, and no row of the database is shown.
--
-- It needs the role postgres (the made-up rows go in auth.users and auth.identities too), so a
-- read-only connection fails at the first INSERT.
--
-- The result is one line per check, with the migration it comes from ("rule" is the rule file
-- alone). The first check that fails raises an exception that says what it expected and what it
-- found, and nothing after it runs. Lines with "info" are facts to read, not checks.
--
-- A new migration needs its checks here: supabase/supabase.test.ts looks for them.

BEGIN;

-- Every name is written with its schema, and so are the names Postgres prints back.
SET LOCAL search_path = '';

DO $verify$
DECLARE
  me CONSTANT TEXT := current_user;
  report TEXT[] := '{}';
  chk RECORD;
  hooks_ran_as TEXT;

  -- What both hooks answer to whoever is not on the list: src/lib/sign-in-failure.ts looks for
  -- "not on the list" in it.
  refusal CONSTANT TEXT := jsonb_build_object('error', jsonb_build_object(
    'http_code', 403, 'message', 'This account is not on the list.'))::TEXT;

  -- Made-up GitHub ids of 18 digits, the most the hooks take; the real ones are far shorter.
  listed CONSTANT TEXT := '999999999999999001';
  listed_too CONSTANT TEXT := '999999999999999002';
  unlisted CONSTANT TEXT := '999999999999999003';

  -- Made-up users, one per case of the token hook.
  user_listed CONSTANT UUID := gen_random_uuid();
  user_unlisted CONSTANT UUID := gen_random_uuid();
  user_without_identity CONSTANT UUID := gen_random_uuid();
  user_with_two CONSTANT UUID := gen_random_uuid();
  user_not_github CONSTANT UUID := gen_random_uuid();
  user_bad_id CONSTANT UUID := gen_random_uuid();

  message_id UUID;
  seen TEXT;
BEGIN
  -- 1. Tables, columns, constraints, indexes and policies.
  FOR chk IN
    SELECT * FROM (VALUES
      ('001', 'contact_messages is a table with row-level security on', 'r, rls on',
        (SELECT format('%s, rls %s', c.relkind, CASE WHEN c.relrowsecurity THEN 'on' ELSE 'off' END)
         FROM pg_class c WHERE c.oid = to_regclass('public.contact_messages'))),
      ('003', 'allowed_users is a table with row-level security on', 'r, rls on',
        (SELECT format('%s, rls %s', c.relkind, CASE WHEN c.relrowsecurity THEN 'on' ELSE 'off' END)
         FROM pg_class c WHERE c.oid = to_regclass('public.allowed_users'))),
      ('rule', 'every table of public has row-level security on', 'none without it',
        (SELECT coalesce(string_agg(c.relname, ', ' ORDER BY c.relname), 'none without it')
         FROM pg_class c
         WHERE c.relnamespace = to_regnamespace('public') AND c.relkind IN ('r', 'p')
           AND NOT c.relrowsecurity)),

      ('001, 002', 'contact_messages has its columns, types and defaults',
        'id uuid not null default uuid_generate_v4(); name text not null; email text not null; '
        'subject text not null; message text not null; '
        'created_at timestamp with time zone not null default now(); '
        'status text not null default ''pending''::text; attempts integer not null default 0',
        (SELECT string_agg(concat_ws(' ', a.attname, format_type(a.atttypid, a.atttypmod),
             CASE WHEN a.attnotnull THEN 'not null' END,
             -- uuid-ossp is in the schema extensions or in public, depending on the project
             'default ' || regexp_replace(pg_get_expr(d.adbin, d.adrelid), '^(extensions|public)\.', '')),
           '; ' ORDER BY a.attnum)
         FROM pg_attribute a
         LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
         WHERE a.attrelid = to_regclass('public.contact_messages')
           AND a.attnum > 0 AND NOT a.attisdropped)),
      ('003', 'allowed_users has its columns, types and defaults',
        'github_id bigint not null; login text not null; role text not null; '
        'created_at timestamp with time zone not null default now()',
        (SELECT string_agg(concat_ws(' ', a.attname, format_type(a.atttypid, a.atttypmod),
             CASE WHEN a.attnotnull THEN 'not null' END,
             'default ' || pg_get_expr(d.adbin, d.adrelid)),
           '; ' ORDER BY a.attnum)
         FROM pg_attribute a
         LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
         WHERE a.attrelid = to_regclass('public.allowed_users')
           AND a.attnum > 0 AND NOT a.attisdropped)),

      -- Newer versions of Postgres list NOT NULL as constraints (n): the columns above cover it
      ('001', 'contact_messages has its primary key and no other constraint',
        'contact_messages_pkey PRIMARY KEY (id)',
        (SELECT string_agg(format('%s %s', c.conname, pg_get_constraintdef(c.oid)), '; ' ORDER BY c.conname)
         FROM pg_constraint c
         WHERE c.conrelid = to_regclass('public.contact_messages') AND c.contype <> 'n')),
      ('003', 'allowed_users has its primary key and no other constraint',
        'allowed_users_pkey PRIMARY KEY (github_id)',
        (SELECT string_agg(format('%s %s', c.conname, pg_get_constraintdef(c.oid)), '; ' ORDER BY c.conname)
         FROM pg_constraint c
         WHERE c.conrelid = to_regclass('public.allowed_users') AND c.contype <> 'n')),

      ('001', 'idx_contact_messages_status is a valid index',
        'CREATE INDEX idx_contact_messages_status ON public.contact_messages USING btree (status)',
        (SELECT pg_get_indexdef(i.indexrelid) FROM pg_index i
         WHERE i.indexrelid = to_regclass('public.idx_contact_messages_status') AND i.indisvalid)),
      ('001', 'idx_contact_messages_created_at is a valid index',
        'CREATE INDEX idx_contact_messages_created_at ON public.contact_messages USING btree (created_at)',
        (SELECT pg_get_indexdef(i.indexrelid) FROM pg_index i
         WHERE i.indexrelid = to_regclass('public.idx_contact_messages_created_at') AND i.indisvalid)),

      -- Each list is of every policy of the table, so one that is too many fails as well. The
      -- expression goes without spaces, brackets and casts, which Postgres writes its own way.
      ('003', 'allowed_users_auth_admin_select is the only policy of allowed_users',
        'allowed_users_auth_admin_select: permissive r to supabase_auth_admin using true check none',
        (SELECT string_agg(format('%s: %s %s to %s using %s check %s', p.polname,
             CASE WHEN p.polpermissive THEN 'permissive' ELSE 'restrictive' END, p.polcmd,
             (SELECT string_agg(CASE WHEN r = 0 THEN 'public' ELSE pg_get_userbyid(r)::TEXT END, ',') FROM unnest(p.polroles) r),
             regexp_replace(pg_get_expr(p.polqual, p.polrelid), '::text|[\s()]', '', 'g'),
             coalesce(pg_get_expr(p.polwithcheck, p.polrelid), 'none')), '; ' ORDER BY p.polname)
         FROM pg_policy p WHERE p.polrelid = to_regclass('public.allowed_users'))),
      ('004', 'contact_messages_owner_select is the only policy of contact_messages',
        'contact_messages_owner_select: permissive r to authenticated '
        'using SELECTauth.jwt->>''user_role''=''owner'' check none',
        (SELECT string_agg(format('%s: %s %s to %s using %s check %s', p.polname,
             CASE WHEN p.polpermissive THEN 'permissive' ELSE 'restrictive' END, p.polcmd,
             (SELECT string_agg(CASE WHEN r = 0 THEN 'public' ELSE pg_get_userbyid(r)::TEXT END, ',') FROM unnest(p.polroles) r),
             regexp_replace(pg_get_expr(p.polqual, p.polrelid), '::text|[\s()]', '', 'g'),
             coalesce(pg_get_expr(p.polwithcheck, p.polrelid), 'none')), '; ' ORDER BY p.polname)
         FROM pg_policy p WHERE p.polrelid = to_regclass('public.contact_messages'))),

      -- SECURITY INVOKER, and a search_path nobody can change
      ('003', 'before_user_created_hook is the function the migration defines',
        '(event jsonb) returns jsonb, plpgsql, invoker, search_path=""',
        (SELECT string_agg(format('(%s) returns %s, %s, %s, %s', pg_get_function_arguments(p.oid),
             pg_get_function_result(p.oid), l.lanname,
             CASE WHEN p.prosecdef THEN 'definer' ELSE 'invoker' END,
             coalesce(array_to_string(p.proconfig, ' '), 'no settings')), '; ')
         FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
         WHERE p.pronamespace = to_regnamespace('public') AND p.proname = 'before_user_created_hook')),
      ('003', 'custom_access_token_hook is the function the migration defines',
        '(event jsonb) returns jsonb, plpgsql, invoker, search_path=""',
        (SELECT string_agg(format('(%s) returns %s, %s, %s, %s', pg_get_function_arguments(p.oid),
             pg_get_function_result(p.oid), l.lanname,
             CASE WHEN p.prosecdef THEN 'definer' ELSE 'invoker' END,
             coalesce(array_to_string(p.proconfig, ' '), 'no settings')), '; ')
         FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
         WHERE p.pronamespace = to_regnamespace('public') AND p.proname = 'custom_access_token_hook'))
    ) AS c(source, name, expected, found)
  LOOP
    IF chk.found IS DISTINCT FROM chk.expected THEN
      RAISE EXCEPTION 'FAILED [%] %: expected <%>, found <%>', chk.source, chk.name, chk.expected, chk.found;
    END IF;
    report := report || format('ok [%s] %s', chk.source, chk.name);
  END LOOP;

  -- 2. Grants: what each role holds, itself or through PUBLIC, on a table or on any column of it.
  FOR chk IN
    SELECT e.source, e.name, e.expected, coalesce((
      SELECT string_agg(p.privilege, ',' ORDER BY p.position)
      FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'])
        WITH ORDINALITY AS p(privilege, position)
      WHERE has_table_privilege(e.role, e.relation, p.privilege)
        OR CASE WHEN p.privilege IN ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
             THEN has_any_column_privilege(e.role, e.relation, p.privilege) ELSE false END
    ), 'nothing') AS found
    FROM (VALUES
      ('001', 'anon holds nothing on contact_messages', 'anon', 'public.contact_messages', 'nothing'),
      ('001, 004', 'authenticated holds only SELECT on contact_messages', 'authenticated', 'public.contact_messages', 'SELECT'),
      ('003', 'anon holds nothing on allowed_users', 'anon', 'public.allowed_users', 'nothing'),
      ('003', 'authenticated holds nothing on allowed_users', 'authenticated', 'public.allowed_users', 'nothing'),
      ('003', 'supabase_auth_admin holds only SELECT on allowed_users', 'supabase_auth_admin', 'public.allowed_users', 'SELECT')
    ) AS e(source, name, role, relation, expected)
    UNION ALL
    SELECT * FROM (VALUES
      ('001', 'service_role reads and writes contact_messages', 'true',
        (SELECT bool_and(has_table_privilege('service_role', 'public.contact_messages', p))::TEXT
         FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p)),
      ('rule', 'anon holds nothing on any table or view of public', 'nothing',
        (SELECT coalesce(string_agg(c.relname, ', ' ORDER BY c.relname), 'nothing') FROM pg_class c
         WHERE c.relnamespace = to_regnamespace('public') AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
           AND (has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
             OR has_any_column_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')))),
      ('rule', 'authenticated holds something only on contact_messages in public', 'contact_messages',
        (SELECT string_agg(c.relname, ', ' ORDER BY c.relname) FROM pg_class c
         WHERE c.relnamespace = to_regnamespace('public') AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
           AND (has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
             OR has_any_column_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')))),
      ('003', 'supabase_auth_admin may use the schema public', 'true',
        has_schema_privilege('supabase_auth_admin', 'public', 'USAGE')::TEXT),
      ('003', 'supabase_auth_admin may read auth.identities, which the token hook needs', 'true',
        (has_schema_privilege('supabase_auth_admin', 'auth', 'USAGE')
          AND has_table_privilege('supabase_auth_admin', 'auth.identities', 'SELECT'))::TEXT),
      ('003', 'before_user_created_hook is executed by supabase_auth_admin and not by the public roles',
        'supabase_auth_admin',
        (SELECT string_agg(r, ',') FROM unnest(ARRAY['public', 'anon', 'authenticated', 'supabase_auth_admin']) r
         WHERE has_function_privilege(r, 'public.before_user_created_hook(jsonb)', 'EXECUTE'))),
      ('003', 'custom_access_token_hook is executed by supabase_auth_admin and not by the public roles',
        'supabase_auth_admin',
        (SELECT string_agg(r, ',') FROM unnest(ARRAY['public', 'anon', 'authenticated', 'supabase_auth_admin']) r
         WHERE has_function_privilege(r, 'public.custom_access_token_hook(jsonb)', 'EXECUTE'))),
      ('003', 'allowed_users has an owner', 'true',
        (SELECT (count(*) > 0)::TEXT FROM public.allowed_users WHERE role = 'owner'))
    ) AS c(source, name, expected, found)
  LOOP
    IF chk.found IS DISTINCT FROM chk.expected THEN
      RAISE EXCEPTION 'FAILED [%] %: expected <%>, found <%>', chk.source, chk.name, chk.expected, chk.found;
    END IF;
    report := report || format('ok [%s] %s', chk.source, chk.name);
  END LOOP;

  -- No migration gives or takes these from service_role: the project's default privileges decide.
  report := report || format('info service_role holds on allowed_users: %s', coalesce((
    SELECT string_agg(p, ',') FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
    WHERE has_table_privilege('service_role', 'public.allowed_users', p)), 'nothing'));
  report := report || format('info service_role may execute: %s', coalesce((
    SELECT string_agg(f, ', ') FROM unnest(ARRAY['before_user_created_hook', 'custom_access_token_hook']) f
    WHERE has_function_privilege('service_role', format('public.%I(jsonb)', f), 'EXECUTE')), 'neither hook'));

  -- 3. Behaviour, with made-up rows. This inner block always ends in an exception: VR001 when
  -- every check passed, caught below, or that of the check that failed. Both undo the rows and
  -- the change of role; the variables keep their values.
  BEGIN
    INSERT INTO public.allowed_users (github_id, login, role) VALUES
      (listed::BIGINT, 'verify-one', 'verify-role'),
      (listed_too::BIGINT, 'verify-two', 'verify-role');
    INSERT INTO auth.users (id) VALUES
      (user_listed), (user_unlisted), (user_without_identity), (user_with_two), (user_not_github), (user_bad_id);
    INSERT INTO auth.identities (user_id, provider, provider_id, identity_data) VALUES
      (user_listed, 'github', listed, '{}'),
      (user_listed, 'verify-provider', unlisted, '{}'),
      (user_unlisted, 'github', unlisted, '{}'),
      (user_with_two, 'github', listed_too, '{}'),
      (user_with_two, 'github', '999999999999999004', '{}'),
      (user_not_github, 'verify-provider', listed, '{}'),
      (user_bad_id, 'github', 'verify-not-a-number', '{}');
    INSERT INTO public.contact_messages (name, email, subject, message)
      VALUES ('verify', 'verify', 'verify', 'verify')
      RETURNING id, format('%s, %s', status, attempts) INTO message_id, seen;

    IF seen IS DISTINCT FROM 'pending, 0' THEN
      RAISE EXCEPTION 'FAILED [001, 002] a new message is pending with no attempts: found <%>', seen;
    END IF;
    report := report || 'ok [001, 002] a new message is pending with no attempts'::TEXT;

    -- The hooks run as the role Supabase Auth calls them with, where this one may become it. Some
    -- projects do not let postgres: then they run as postgres, which RLS does not stop, and what
    -- supabase_auth_admin can reach rests on the grants and the policy checked above.
    BEGIN
      SET LOCAL ROLE supabase_auth_admin;
    EXCEPTION WHEN insufficient_privilege THEN
      NULL;
    END;
    hooks_ran_as := current_user;

    FOR chk IN
      SELECT '003' AS source, 'before_user_created_hook ' || e.name AS name, e.expected,
        public.before_user_created_hook(e.event)::TEXT AS found
      FROM (VALUES
        ('lets in a listed GitHub id', '{}', jsonb_build_object('user', jsonb_build_object(
          'app_metadata', jsonb_build_object('provider', 'github'),
          'user_metadata', jsonb_build_object('provider_id', listed, 'sub', listed)))),
        ('takes the id from sub when there is no provider_id', '{}', jsonb_build_object('user', jsonb_build_object(
          'app_metadata', jsonb_build_object('provider', 'github'),
          'user_metadata', jsonb_build_object('sub', listed)))),
        ('refuses an id that is not listed', refusal, jsonb_build_object('user', jsonb_build_object(
          'app_metadata', jsonb_build_object('provider', 'github'),
          'user_metadata', jsonb_build_object('provider_id', unlisted, 'sub', unlisted)))),
        ('goes by provider_id before sub', refusal, jsonb_build_object('user', jsonb_build_object(
          'app_metadata', jsonb_build_object('provider', 'github'),
          'user_metadata', jsonb_build_object('provider_id', unlisted, 'sub', listed)))),
        ('refuses a listed id of another provider', refusal, jsonb_build_object('user', jsonb_build_object(
          'app_metadata', jsonb_build_object('provider', 'email'),
          'user_metadata', jsonb_build_object('provider_id', listed)))),
        ('refuses a listed id with no provider', refusal, jsonb_build_object('user', jsonb_build_object(
          'user_metadata', jsonb_build_object('provider_id', listed)))),
        ('refuses a user with no metadata', refusal, jsonb_build_object('user', jsonb_build_object(
          'app_metadata', jsonb_build_object('provider', 'github')))),
        ('refuses an empty event', refusal, '{}'::JSONB),
        ('refuses an id that is not a number', refusal, jsonb_build_object('user', jsonb_build_object(
          'app_metadata', jsonb_build_object('provider', 'github'),
          'user_metadata', jsonb_build_object('provider_id', listed || ' or more')))),
        ('refuses an id too long for a BIGINT, with no error', refusal, jsonb_build_object('user', jsonb_build_object(
          'app_metadata', jsonb_build_object('provider', 'github'),
          'user_metadata', jsonb_build_object('provider_id', repeat('9', 30)))))
      ) AS e(name, expected, event)
      UNION ALL
      SELECT '003', 'custom_access_token_hook ' || e.name, e.expected,
        public.custom_access_token_hook(e.event)::TEXT
      FROM (VALUES
        ('puts the role in the claims and keeps the rest of the event',
          jsonb_build_object('user_id', user_listed, 'authentication_method', 'oauth',
            'claims', jsonb_build_object('role', 'authenticated', 'user_role', 'verify-role'))::TEXT,
          jsonb_build_object('user_id', user_listed, 'authentication_method', 'oauth',
            'claims', jsonb_build_object('role', 'authenticated'))),
        ('replaces a user_role that was already there',
          jsonb_build_object('user_id', user_listed,
            'claims', jsonb_build_object('user_role', 'verify-role'))::TEXT,
          jsonb_build_object('user_id', user_listed,
            'claims', jsonb_build_object('user_role', 'owner'))),
        ('refuses a user who is not listed', refusal,
          jsonb_build_object('user_id', user_unlisted, 'claims', '{}'::JSONB)),
        ('refuses a user with no identity', refusal,
          jsonb_build_object('user_id', user_without_identity, 'claims', '{}'::JSONB)),
        ('refuses a user with two GitHub identities', refusal,
          jsonb_build_object('user_id', user_with_two, 'claims', '{}'::JSONB)),
        ('refuses a listed id of another provider', refusal,
          jsonb_build_object('user_id', user_not_github, 'claims', '{}'::JSONB)),
        ('refuses an id that is not a number', refusal,
          jsonb_build_object('user_id', user_bad_id, 'claims', '{}'::JSONB)),
        ('refuses an event with no user', refusal, '{"claims": {}}'::JSONB)
      ) AS e(name, expected, event)
    LOOP
      IF chk.found IS DISTINCT FROM chk.expected THEN
        RAISE EXCEPTION 'FAILED [%] %: expected <%>, found <%>', chk.source, chk.name, chk.expected, chk.found;
      END IF;
      report := report || format('ok [%s] %s', chk.source, chk.name);
    END LOOP;
    PERFORM set_config('role', me, true);
    report := report || format('info the hooks ran as %s', hooks_ran_as);

    -- Who reads the made-up message, with the claims PostgREST would set for each request.
    PERFORM set_config('request.jwt.claim', '', true);
    FOR chk IN
      SELECT * FROM (VALUES
        ('004', 'a token with user_role owner reads contact_messages', 'authenticated', '{"user_role": "owner"}', 'the message'),
        ('004', 'a token with another user_role reads no message', 'authenticated', '{"user_role": "verify-role"}', 'no row'),
        ('004', 'a token with no user_role reads no message', 'authenticated', '{"role": "authenticated"}', 'no row'),
        ('004', 'a user_role inside user_metadata reads no message', 'authenticated', '{"user_metadata": {"user_role": "owner"}}', 'no row'),
        ('004', 'authenticated with no token reads no message', 'authenticated', '', 'no row'),
        ('001', 'anon is denied contact_messages, whatever the token says', 'anon', '{"user_role": "owner"}', 'denied')
      ) AS c(source, name, role, claims, expected)
    LOOP
      PERFORM set_config('request.jwt.claims', chk.claims, true);
      PERFORM set_config('role', chk.role, true);
      BEGIN
        SELECT CASE WHEN count(*) = 0 THEN 'no row'
                    WHEN count(*) FILTER (WHERE m.id = message_id) = 1 THEN 'the message'
                    ELSE 'other rows' END
          INTO seen FROM public.contact_messages m;
      EXCEPTION WHEN insufficient_privilege THEN
        seen := 'denied';
      END;
      PERFORM set_config('role', me, true);
      IF seen IS DISTINCT FROM chk.expected THEN
        RAISE EXCEPTION 'FAILED [%] %: expected <%>, found <%>', chk.source, chk.name, chk.expected, seen;
      END IF;
      report := report || format('ok [%s] %s', chk.source, chk.name);
    END LOOP;

    RAISE EXCEPTION USING ERRCODE = 'VR001', MESSAGE = 'undo the made-up rows';
  EXCEPTION WHEN SQLSTATE 'VR001' THEN
    NULL;
  END;

  -- For the SELECT below; it lasts as long as the transaction.
  PERFORM set_config('verify.report', array_to_string(report, E'\n'), true);
END
$verify$;

SELECT line FROM regexp_split_to_table(current_setting('verify.report'), E'\n')
  WITH ORDINALITY AS r(line, position) ORDER BY position;

ROLLBACK;
