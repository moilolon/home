-- Proves that the database has what supabase/migrations/ defines and that it behaves as
-- .claude/rules/supabase.md says. How to run it is in that rule, in *Applying*.
--
-- It writes nothing, not even a row it would undo: it runs in one READ ONLY transaction, where
-- Postgres refuses any write, and that ends in ROLLBACK. It only reads, calls the two hooks (which
-- only read) and session_is_open (which only reads too), and changes its role and settings until the
-- transaction ends.
--
-- The cases that need a row use what the database already has, found when it runs. Nothing of it
-- is printed: an answer is described in words, an error of a hook or a policy by its code, and a
-- definition that differs is not shown, because it could hold an id or an email.
--
-- Run it whole. No statement in it writes when it is run alone either: that is why the block
-- assigns its variables and has no SELECT INTO, which outside a block creates a table.
--
-- The result is one line per check, with the migration it comes from ("rule" is the rule file
-- alone). The first check that fails raises an exception that says what it expected, and nothing
-- after it runs. A line with "skipped" is a case this run could not prove, and
-- why; one with "info" is a fact to read. The last line counts them.
--
-- A new migration needs its checks here: supabase/supabase.test.ts looks for them.

BEGIN READ ONLY;

-- Every name is written with its schema, and so are the names Postgres prints back.
SET LOCAL search_path = '';
-- It gives up instead of waiting behind a change of the schema.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
-- What a function says with RAISE NOTICE or WARNING does not reach the output.
SET LOCAL client_min_messages = 'error';

DO $verify$
DECLARE
  me CONSTANT TEXT := current_user;
  report TEXT[] := '{}';
  chk RECORD;
  seen TEXT;

  -- What both hooks answer to whoever is not on the list: src/lib/sign-in-failure.ts looks for
  -- "not on the list" in it.
  refusal CONSTANT JSONB := jsonb_build_object('error', jsonb_build_object(
    'http_code', 403, 'message', 'This account is not on the list.'));
  github CONSTANT JSONB := '{"provider": "github"}';

  -- Read from the database in section 4, and never printed. NULL when there is none.
  listed TEXT;
  unlisted TEXT;
  user_listed UUID;
  user_role TEXT;
  user_unlisted UUID;
  user_with_two UUID;
  user_not_github UUID;
  user_bad_id UUID;
  user_long_id UUID;
  messages BIGINT;
  messages_after BIGINT;
  visible BIGINT;
  -- A session there is, and whose. Never printed either
  session_id UUID;
  session_user_id UUID;
  session_claims JSONB;

  answer JSONB;
  no_hooks TEXT;
BEGIN
  -- 1. Tables, columns, constraints, indexes, policies and functions.
  FOR chk IN
    SELECT * FROM (VALUES
      ('001', 'contact_messages is a table with row-level security on', 'r, logged, rls on',
        (SELECT format('%s, %s, rls %s%s', c.relkind, CASE c.relpersistence WHEN 'p' THEN 'logged' ELSE 'unlogged' END,
           CASE WHEN c.relrowsecurity THEN 'on' ELSE 'off' END, CASE WHEN c.relforcerowsecurity THEN ' and forced' END)
         FROM pg_class c WHERE c.oid = to_regclass('public.contact_messages'))),
      ('003', 'allowed_users is a table with row-level security on', 'r, logged, rls on',
        (SELECT format('%s, %s, rls %s%s', c.relkind, CASE c.relpersistence WHEN 'p' THEN 'logged' ELSE 'unlogged' END,
           CASE WHEN c.relrowsecurity THEN 'on' ELSE 'off' END, CASE WHEN c.relforcerowsecurity THEN ' and forced' END)
         FROM pg_class c WHERE c.oid = to_regclass('public.allowed_users'))),

      ('005', 'roles is a table with row-level security on and no policy', 'r, logged, rls on, 0 policies',
        (SELECT format('%s, %s, rls %s%s, %s policies', c.relkind, CASE c.relpersistence WHEN 'p' THEN 'logged' ELSE 'unlogged' END,
           CASE WHEN c.relrowsecurity THEN 'on' ELSE 'off' END, CASE WHEN c.relforcerowsecurity THEN ' and forced' END,
           (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid))
         FROM pg_class c WHERE c.oid = to_regclass('public.roles'))),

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
      ('003, 005', 'allowed_users has its primary key, the key to roles and no other constraint',
        'allowed_users_pkey PRIMARY KEY (github_id); '
        'allowed_users_role_fkey FOREIGN KEY (role) REFERENCES public.roles(name)',
        (SELECT string_agg(format('%s %s', c.conname, pg_get_constraintdef(c.oid)), '; ' ORDER BY c.conname)
         FROM pg_constraint c
         WHERE c.conrelid = to_regclass('public.allowed_users') AND c.contype <> 'n')),
      ('005', 'roles has its column, its primary key and the shape of a name, and nothing else',
        'name text not null; roles_name_is_one_word CHECK ((name ~ ''^[a-z]+$''::text)); roles_pkey PRIMARY KEY (name)',
        (SELECT string_agg(concat_ws(' ', a.attname, format_type(a.atttypid, a.atttypmod),
             CASE WHEN a.attnotnull THEN 'not null' END,
             'default ' || pg_get_expr(d.adbin, d.adrelid)),
           '; ' ORDER BY a.attnum)
         FROM pg_attribute a
         LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
         WHERE a.attrelid = to_regclass('public.roles')
           AND a.attnum > 0 AND NOT a.attisdropped)
        || '; ' ||
        (SELECT string_agg(format('%s %s', c.conname, pg_get_constraintdef(c.oid)), '; ' ORDER BY c.conname)
         FROM pg_constraint c
         WHERE c.conrelid = to_regclass('public.roles') AND c.contype <> 'n')),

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
      ('004, 006', 'contact_messages_owner_select is the only policy of contact_messages, and asks for the session',
        'contact_messages_owner_select: permissive r to authenticated '
        'using SELECTauth.jwt->>''user_role''=''owner''ANDSELECTprivate.session_is_openASsession_is_open check none',
        (SELECT string_agg(format('%s: %s %s to %s using %s check %s', p.polname,
             CASE WHEN p.polpermissive THEN 'permissive' ELSE 'restrictive' END, p.polcmd,
             (SELECT string_agg(CASE WHEN r = 0 THEN 'public' ELSE pg_get_userbyid(r)::TEXT END, ',') FROM unnest(p.polroles) r),
             regexp_replace(pg_get_expr(p.polqual, p.polrelid), '::text|[\s()]', '', 'g'),
             coalesce(pg_get_expr(p.polwithcheck, p.polrelid), 'none')), '; ' ORDER BY p.polname)
         FROM pg_policy p WHERE p.polrelid = to_regclass('public.contact_messages'))),

      -- SECURITY INVOKER, and a search_path nobody can change
      ('003', 'before_user_created_hook is the function the migration defines',
        '(event jsonb) returns jsonb, plpgsql, volatile, invoker, search_path=""',
        (SELECT string_agg(format('(%s) returns %s, %s, %s, %s, %s', pg_get_function_arguments(p.oid),
             pg_get_function_result(p.oid), l.lanname,
             CASE p.provolatile WHEN 'v' THEN 'volatile' WHEN 's' THEN 'stable' ELSE 'immutable' END,
             CASE WHEN p.prosecdef THEN 'definer' ELSE 'invoker' END,
             coalesce(array_to_string(p.proconfig, ' '), 'no settings')), '; ')
         FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
         WHERE p.pronamespace = to_regnamespace('public') AND p.proname = 'before_user_created_hook')),
      ('003', 'custom_access_token_hook is the function the migration defines',
        '(event jsonb) returns jsonb, plpgsql, volatile, invoker, search_path=""',
        (SELECT string_agg(format('(%s) returns %s, %s, %s, %s, %s', pg_get_function_arguments(p.oid),
             pg_get_function_result(p.oid), l.lanname,
             CASE p.provolatile WHEN 'v' THEN 'volatile' WHEN 's' THEN 'stable' ELSE 'immutable' END,
             CASE WHEN p.prosecdef THEN 'definer' ELSE 'invoker' END,
             coalesce(array_to_string(p.proconfig, ' '), 'no settings')), '; ')
         FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
         WHERE p.pronamespace = to_regnamespace('public') AND p.proname = 'custom_access_token_hook')),
      -- This one is SECURITY DEFINER: it reads auth.sessions, which who calls it cannot
      ('006', 'session_is_open is the function the migration defines',
        '() returns boolean, sql, stable, definer, search_path=""',
        (SELECT string_agg(format('(%s) returns %s, %s, %s, %s, %s', pg_get_function_arguments(p.oid),
             pg_get_function_result(p.oid), l.lanname,
             CASE p.provolatile WHEN 'v' THEN 'volatile' WHEN 's' THEN 'stable' ELSE 'immutable' END,
             CASE WHEN p.prosecdef THEN 'definer' ELSE 'invoker' END,
             coalesce(array_to_string(p.proconfig, ' '), 'no settings')), '; ')
         FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
         WHERE p.pronamespace = to_regnamespace('private') AND p.proname = 'session_is_open'))
    ) AS c(source, name, expected, found)
  LOOP
    IF chk.found IS DISTINCT FROM chk.expected THEN
      RAISE EXCEPTION 'FAILED [%] %: expected <%>, and what the database has is another', chk.source, chk.name, chk.expected;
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
      ('rule', 'every table of public has row-level security on', 'none without it',
        (SELECT coalesce(string_agg(c.relname, ', ' ORDER BY c.relname), 'none without it')
         FROM pg_class c
         WHERE c.relnamespace = to_regnamespace('public') AND c.relkind IN ('r', 'p')
           AND NOT c.relrowsecurity)),
      ('rule', 'anon and authenticated are neither superusers nor free of row-level security', 'neither',
        (SELECT coalesce(string_agg(r.rolname, ', ' ORDER BY r.rolname), 'neither') FROM pg_roles r
         WHERE r.rolname IN ('anon', 'authenticated') AND (r.rolsuper OR r.rolbypassrls))),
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
      -- Other roles, and privileges the list above does not know (MAINTAIN, from Postgres 17 on).
      -- service_role is left out: what it holds is in the info lines.
      ('001, 004', 'nobody else holds anything on contact_messages', 'authenticated=SELECT',
        (SELECT string_agg(DISTINCT format('%s=%s', CASE WHEN x.grantee = 0 THEN 'public' ELSE pg_get_userbyid(x.grantee)::TEXT END, x.privilege_type), ', ')
         FROM pg_class c, LATERAL (
           SELECT * FROM aclexplode(c.relacl)
           UNION ALL SELECT x.* FROM pg_attribute a, aclexplode(a.attacl) x WHERE a.attrelid = c.oid) x
         WHERE c.oid = to_regclass('public.contact_messages')
           AND x.grantee <> c.relowner AND x.grantee <> 'service_role'::regrole)),
      ('003', 'nobody else holds anything on allowed_users', 'supabase_auth_admin=SELECT',
        (SELECT string_agg(DISTINCT format('%s=%s', CASE WHEN x.grantee = 0 THEN 'public' ELSE pg_get_userbyid(x.grantee)::TEXT END, x.privilege_type), ', ')
         FROM pg_class c, LATERAL (
           SELECT * FROM aclexplode(c.relacl)
           UNION ALL SELECT x.* FROM pg_attribute a, aclexplode(a.attacl) x WHERE a.attrelid = c.oid) x
         WHERE c.oid = to_regclass('public.allowed_users')
           AND x.grantee <> c.relowner AND x.grantee <> 'service_role'::regrole)),
      ('005', 'nobody else holds anything on roles', 'nobody',
        (SELECT coalesce(string_agg(DISTINCT format('%s=%s', CASE WHEN x.grantee = 0 THEN 'public' ELSE pg_get_userbyid(x.grantee)::TEXT END, x.privilege_type), ', '), 'nobody')
         FROM pg_class c, LATERAL (
           SELECT * FROM aclexplode(c.relacl)
           UNION ALL SELECT x.* FROM pg_attribute a, aclexplode(a.attacl) x WHERE a.attrelid = c.oid) x
         WHERE c.oid = to_regclass('public.roles')
           AND x.grantee <> c.relowner AND x.grantee <> 'service_role'::regrole)),
      -- In alphabetical order. A migration that adds a role changes this line, with its number
      ('005', 'the roles are those of the migrations', 'owner',
        (SELECT coalesce(string_agg(r.name, ', ' ORDER BY r.name COLLATE "C"), 'none') FROM public.roles r)),
      ('003', 'nobody else may execute the hooks',
        'before_user_created_hook=supabase_auth_admin, custom_access_token_hook=supabase_auth_admin',
        (SELECT string_agg(DISTINCT format('%s=%s', p.proname, CASE WHEN x.grantee = 0 THEN 'public' ELSE pg_get_userbyid(x.grantee)::TEXT END), ', ')
         FROM pg_proc p, aclexplode(p.proacl) x
         WHERE p.pronamespace = to_regnamespace('public')
           AND p.proname IN ('before_user_created_hook', 'custom_access_token_hook')
           AND x.grantee <> p.proowner AND x.grantee <> 'service_role'::regrole)),
      ('006', 'session_is_open is executed by authenticated and by nobody else', 'authenticated',
        (SELECT string_agg(DISTINCT CASE WHEN x.grantee = 0 THEN 'public' ELSE pg_get_userbyid(x.grantee)::TEXT END, ', ')
         FROM pg_proc p, aclexplode(p.proacl) x
         WHERE p.pronamespace = to_regnamespace('private') AND p.proname = 'session_is_open'
           AND x.grantee <> p.proowner AND x.grantee <> 'service_role'::regrole)),
      -- Without RLS, or every session would look ended
      ('006', 'the owner of session_is_open reads auth.sessions whole', 'true',
        (SELECT (has_table_privilege(o.oid, 'auth.sessions', 'SELECT') AND (o.rolsuper OR o.rolbypassrls
             OR NOT c.relrowsecurity OR (c.relowner = o.oid AND NOT c.relforcerowsecurity)))::TEXT
         FROM pg_proc p JOIN pg_roles o ON o.oid = p.proowner, pg_class c
         WHERE p.pronamespace = to_regnamespace('private') AND p.proname = 'session_is_open'
           AND c.oid = to_regclass('auth.sessions'))),
      ('006', 'the public roles hold nothing on the schema private', 'none',
        (SELECT coalesce(string_agg(r, ', '), 'none') FROM unnest(ARRAY['public', 'anon', 'authenticated']) r
         WHERE has_schema_privilege(r, 'private', 'USAGE, CREATE'))),
      -- Not those of an extension, nor those of a trigger, which nobody can call
      ('rule', 'anon and authenticated may execute no function of public', 'none',
        (SELECT coalesce(string_agg(p.proname, ', ' ORDER BY p.proname), 'none') FROM pg_proc p
         WHERE p.pronamespace = to_regnamespace('public')
           AND p.prorettype NOT IN ('trigger'::regtype, 'event_trigger'::regtype)
           AND NOT EXISTS (SELECT 1 FROM pg_depend d
             WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
           AND (has_function_privilege('anon', p.oid, 'EXECUTE')
             OR has_function_privilege('authenticated', p.oid, 'EXECUTE')))),
      -- By the sha256 of "id:role", so that the id is neither written here nor printed
      ('003', 'the only owner in allowed_users is that of the migration', '1 owner, the one of the migration',
        (SELECT format('%s owner%s, %s', count(*), CASE WHEN count(*) <> 1 THEN 's' END,
           CASE WHEN bool_or(encode(sha256(convert_to(format('%s:%s', u.github_id, u.role), 'UTF8')), 'hex')
             = 'e382cd60fe8a976c181d6e0061fc9c2f2026e12a33d97a10af6bfa4f2b2ee5cb')
             THEN 'the one of the migration' ELSE 'without the one of the migration' END)
         FROM public.allowed_users u WHERE u.role = 'owner'))
    ) AS c(source, name, expected, found)
  LOOP
    IF chk.found IS DISTINCT FROM chk.expected THEN
      RAISE EXCEPTION 'FAILED [%] %: expected <%>, found <%>', chk.source, chk.name, chk.expected, chk.found;
    END IF;
    report := report || format('ok [%s] %s', chk.source, chk.name);
  END LOOP;

  -- Who the others are is for the owner to look at: here, only how many have each role.
  report := report || format('info people in allowed_users by role: %s', (
    SELECT string_agg(format('%s %s', r.name, (SELECT count(*) FROM public.allowed_users u WHERE u.role = r.name)), ', ' ORDER BY r.name COLLATE "C")
    FROM public.roles r));

  -- No migration gives or takes these from service_role: the project's default privileges decide.
  report := report || format('info service_role holds on allowed_users: %s', coalesce((
    SELECT string_agg(p, ',') FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
    WHERE has_table_privilege('service_role', 'public.allowed_users', p)), 'nothing'));
  report := report || format('info service_role holds on roles: %s', coalesce((
    SELECT string_agg(p, ',') FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p
    WHERE has_table_privilege('service_role', 'public.roles', p)), 'nothing'));
  report := report || format('info service_role may execute: %s', coalesce((
    SELECT string_agg(f, ', ') FROM unnest(ARRAY['before_user_created_hook', 'custom_access_token_hook']) f
    WHERE has_function_privilege('service_role', format('public.%I(jsonb)', f), 'EXECUTE')), 'neither hook'));
  report := report || format('info service_role may execute session_is_open: %s',
    CASE WHEN has_function_privilege('service_role', 'private.session_is_open()', 'EXECUTE') THEN 'yes' ELSE 'no' END);

  -- 3. The code of the functions is that of the migrations. This goes before any call of them: another
  -- code could write the event it is given, which has a real id, in its error. The cases skipped
  -- below rest on this too.
  FOR chk IN
    SELECT e.source, e.function || ' has the code of the migration' AS name, e.expected,
      (SELECT encode(sha256(convert_to(replace(p.prosrc, E'\r', ''), 'UTF8')), 'hex') FROM pg_proc p
       WHERE p.pronamespace = to_regnamespace(e.schema) AND p.proname = e.function) AS found
    FROM (VALUES
      ('003', 'public', 'before_user_created_hook', '0d3cca7a97f80d2f3a5bd157280ec51dad557f6febbb1f2d661172f93be8b21b'),
      ('003', 'public', 'custom_access_token_hook', '8d806aec88e8504a61e4d7f4477a823618c34893cf46cf6da6b5a1794e39ab90'),
      ('006', 'private', 'session_is_open', '5259c56e6efea7ef0f48710ca2bb2fa7434c8e5d26dfa8f546edfe9475bdeebe')
    ) AS e(source, schema, function, expected)
  LOOP
    IF chk.found IS DISTINCT FROM chk.expected THEN
      RAISE EXCEPTION 'FAILED [%] %: expected sha256 <%>, found <%>', chk.source, chk.name, chk.expected, chk.found;
    END IF;
    report := report || format('ok [%s] %s', chk.source, chk.name);
  END LOOP;

  -- 4. Behaviour, with what the database has.
  listed := (SELECT min(u.github_id)::TEXT
    FROM public.allowed_users u WHERE u.github_id BETWEEN 0 AND 999999999999999999);
  -- An id of 18 digits, the most the hooks take and far longer than the real ones, not on the list
  unlisted := (SELECT min(n)::TEXT
    FROM generate_series(999999999999999000, 999999999999999999) n
    WHERE NOT EXISTS (SELECT 1 FROM public.allowed_users u WHERE u.github_id = n));

  -- One user per case of the token hook: how many GitHub identities each has, and which. One row.
  FOR chk IN
    WITH users AS (
      SELECT i.user_id,
        count(*) FILTER (WHERE i.provider = 'github') AS github_identities,
        min(i.provider_id) FILTER (WHERE i.provider = 'github') AS github_id,
        bool_or(i.provider <> 'github' AND EXISTS (
          SELECT 1 FROM public.allowed_users u WHERE u.github_id::TEXT = i.provider_id)) AS listed_elsewhere
      FROM auth.identities i GROUP BY i.user_id
    ), cases AS (
      SELECT users.*, u.role, users.github_id ~ '^[0-9]{1,18}$' AS good_id
      FROM users LEFT JOIN public.allowed_users u ON u.github_id::TEXT = users.github_id
    )
    SELECT
      (array_agg(c.user_id ORDER BY c.user_id) FILTER (WHERE c.github_identities = 1 AND c.role IS NOT NULL))[1] AS listed,
      (array_agg(c.role ORDER BY c.user_id) FILTER (WHERE c.github_identities = 1 AND c.role IS NOT NULL))[1] AS listed_role,
      (array_agg(c.user_id) FILTER (WHERE c.github_identities = 1 AND c.role IS NULL AND c.good_id))[1] AS unlisted,
      (array_agg(c.user_id) FILTER (WHERE c.github_identities > 1 AND c.role IS NOT NULL))[1] AS with_two,
      (array_agg(c.user_id) FILTER (WHERE c.github_identities = 0 AND c.listed_elsewhere))[1] AS not_github,
      (array_agg(c.user_id) FILTER (WHERE c.github_identities = 1 AND c.github_id !~ '^[0-9]+$'))[1] AS bad_id,
      (array_agg(c.user_id) FILTER (WHERE c.github_identities = 1 AND c.github_id ~ '^[0-9]{20,}$'))[1] AS long_id
    FROM cases c
  LOOP
    user_listed := chk.listed;
    user_role := chk.listed_role;
    user_unlisted := chk.unlisted;
    user_with_two := chk.with_two;
    user_not_github := chk.not_github;
    user_bad_id := chk.bad_id;
    user_long_id := chk.long_id;
  END LOOP;

  -- As this role sees them, which must be all of them: not if RLS applies to it
  IF NOT row_security_active('public.contact_messages') THEN
    messages := (SELECT count(*) FROM public.contact_messages);
  END IF;

  -- The hooks run as the role Supabase Auth calls them with, where this one may become it. Some
  -- projects do not let postgres: then they run as postgres, which RLS does not stop, and what
  -- supabase_auth_admin can reach rests on the grants and the policy checked above.
  BEGIN
    SET LOCAL ROLE supabase_auth_admin;
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  report := report || format('info the hooks run as %s', current_user);
  IF NOT (has_function_privilege('public.before_user_created_hook(jsonb)', 'EXECUTE')
    AND has_function_privilege('public.custom_access_token_hook(jsonb)', 'EXECUTE')) THEN
    no_hooks := format('%s may not execute the hooks', current_user);
  END IF;

  FOR chk IN
    SELECT * FROM (VALUES
      ('003', 'before_user_created_hook', 'lets in a listed GitHub id', 'let in', NULL,
        jsonb_build_object('user', jsonb_build_object('app_metadata', github,
          'user_metadata', jsonb_build_object('provider_id', listed, 'sub', listed)))),
      ('003', 'before_user_created_hook', 'takes the id from sub when there is no provider_id', 'let in', NULL,
        jsonb_build_object('user', jsonb_build_object('app_metadata', github,
          'user_metadata', jsonb_build_object('sub', listed)))),
      ('003', 'before_user_created_hook', 'refuses an id that is not listed', 'refused', NULL,
        jsonb_build_object('user', jsonb_build_object('app_metadata', github,
          'user_metadata', jsonb_build_object('provider_id', unlisted, 'sub', unlisted)))),
      ('003', 'before_user_created_hook', 'goes by provider_id before sub', 'refused', NULL,
        jsonb_build_object('user', jsonb_build_object('app_metadata', github,
          'user_metadata', jsonb_build_object('provider_id', unlisted, 'sub', listed)))),
      ('003', 'before_user_created_hook', 'refuses a listed id of another provider', 'refused', NULL,
        jsonb_build_object('user', jsonb_build_object('app_metadata', '{"provider": "email"}'::JSONB,
          'user_metadata', jsonb_build_object('provider_id', listed)))),
      ('003', 'before_user_created_hook', 'refuses a listed id with no provider', 'refused', NULL,
        jsonb_build_object('user', jsonb_build_object(
          'user_metadata', jsonb_build_object('provider_id', listed)))),
      ('003', 'before_user_created_hook', 'refuses a user with no metadata', 'refused', NULL,
        jsonb_build_object('user', jsonb_build_object('app_metadata', github))),
      ('003', 'before_user_created_hook', 'refuses an empty event', 'refused', NULL, '{}'::JSONB),
      ('003', 'before_user_created_hook', 'refuses an id that is not a number', 'refused', NULL,
        jsonb_build_object('user', jsonb_build_object('app_metadata', github,
          'user_metadata', jsonb_build_object('provider_id', listed || ' or more')))),
      ('003', 'before_user_created_hook', 'refuses an id too long for a BIGINT, with no error', 'refused', NULL,
        jsonb_build_object('user', jsonb_build_object('app_metadata', github,
          'user_metadata', jsonb_build_object('provider_id', repeat('9', 30))))),

      ('003', 'custom_access_token_hook', 'puts the role in the claims and keeps the rest of the event', 'the role added',
        CASE WHEN user_listed IS NULL THEN 'no user has one GitHub identity that is listed' END,
        jsonb_build_object('user_id', user_listed, 'authentication_method', 'oauth',
          'claims', '{"role": "authenticated"}'::JSONB)),
      ('003', 'custom_access_token_hook', 'replaces a user_role that was already there', 'the role added',
        CASE WHEN user_listed IS NULL THEN 'no user has one GitHub identity that is listed' END,
        jsonb_build_object('user_id', user_listed,
          'claims', jsonb_build_object('user_role', 'not ' || user_role))),
      ('003', 'custom_access_token_hook', 'refuses a user who is not listed', 'refused',
        CASE WHEN user_unlisted IS NULL THEN 'every user with one GitHub identity is listed' END,
        jsonb_build_object('user_id', user_unlisted, 'claims', '{}'::JSONB)),
      ('003', 'custom_access_token_hook', 'refuses a user with no identity', 'refused', NULL,
        jsonb_build_object('user_id', gen_random_uuid(), 'claims', '{}'::JSONB)),
      ('003', 'custom_access_token_hook', 'refuses a user with two GitHub identities', 'refused',
        CASE WHEN user_with_two IS NULL THEN 'no user has a listed one and another' END,
        jsonb_build_object('user_id', user_with_two, 'claims', '{}'::JSONB)),
      ('003', 'custom_access_token_hook', 'refuses a listed id of another provider', 'refused',
        CASE WHEN user_not_github IS NULL THEN 'no user has one' END,
        jsonb_build_object('user_id', user_not_github, 'claims', '{}'::JSONB)),
      ('003', 'custom_access_token_hook', 'refuses an id that is not a number', 'refused',
        CASE WHEN user_bad_id IS NULL THEN 'no user has one' END,
        jsonb_build_object('user_id', user_bad_id, 'claims', '{}'::JSONB)),
      ('003', 'custom_access_token_hook', 'refuses an id too long for a BIGINT, with no error', 'refused',
        CASE WHEN user_long_id IS NULL THEN 'no user has one' END,
        jsonb_build_object('user_id', user_long_id, 'claims', '{}'::JSONB)),
      ('003', 'custom_access_token_hook', 'refuses an event with no user', 'refused', NULL,
        '{"claims": {}}'::JSONB)
    ) AS c(source, hook, name, expected, skipped, event)
  LOOP
    IF coalesce(no_hooks, chk.skipped) IS NOT NULL THEN
      report := report || format('skipped [%s] %s %s: %s', chk.source, chk.hook, chk.name, coalesce(no_hooks, chk.skipped));
      CONTINUE;
    END IF;
    BEGIN
      IF chk.hook = 'before_user_created_hook' THEN
        answer := public.before_user_created_hook(chk.event);
      ELSE
        answer := public.custom_access_token_hook(chk.event);
      END IF;
      seen := CASE
        WHEN answer = refusal THEN 'refused'
        WHEN answer = '{}' THEN 'let in'
        WHEN answer = chk.event THEN 'the event as it was'
        WHEN answer = chk.event || jsonb_build_object('claims', chk.event->'claims' || jsonb_build_object('user_role', user_role))
          THEN 'the role added'
        ELSE 'another answer' END;
    EXCEPTION WHEN OTHERS OR ASSERT_FAILURE OR QUERY_CANCELED THEN
      -- Its message could quote the id. OTHERS alone leaves those two out
      seen := 'error ' || SQLSTATE;
    END;
    IF seen IS DISTINCT FROM chk.expected THEN
      RAISE EXCEPTION 'FAILED [%] % %: expected <%>, found <%>', chk.source, chk.hook, chk.name, chk.expected, seen;
    END IF;
    report := report || format('ok [%s] %s %s', chk.source, chk.hook, chk.name);
  END LOOP;
  PERFORM set_config('role', me, true);

  -- A new message would need a write. Its defaults are checked above, but a trigger could change it.
  report := report || 'skipped [001, 002] a new message is pending with no attempts: it needs a write'::TEXT;
  report := report || format('info triggers on contact_messages, allowed_users and roles: %s', coalesce((
    SELECT string_agg(g.tgname, ', ' ORDER BY g.tgname) FROM pg_trigger g
    WHERE NOT g.tgisinternal
      AND g.tgrelid IN (to_regclass('public.contact_messages'), to_regclass('public.allowed_users'), to_regclass('public.roles'))), 'none'));
  report := report || format('info the comments of the three tables are those of the migrations: %s', (
    SELECT CASE WHEN encode(sha256(convert_to(string_agg(format('%s: %s', o.name, o.description), E'\n' ORDER BY o.name COLLATE "C"), 'UTF8')), 'hex')
      = 'bab1343231d3df229f464e3397cdead53481c9238b7f3ffaaab4ce819883611c' THEN 'yes' ELSE 'no' END
    FROM (SELECT concat_ws('.', c.relname, a.attname) AS name, d.description
      FROM pg_description d
      JOIN pg_class c ON c.oid = d.objoid
      LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = d.objsubid AND d.objsubid > 0
      WHERE d.classoid = 'pg_class'::regclass
        AND c.oid IN (to_regclass('public.contact_messages'), to_regclass('public.allowed_users'), to_regclass('public.roles'))) o));

  -- Who reads the messages, with the claims PostgREST would set for each request, against what this
  -- role counts. With no message, reading all and reading none are the same: only anon is proved.
  PERFORM set_config('request.jwt.claim', '', true);
  FOR chk IN SELECT s.id, s.user_id FROM auth.sessions s ORDER BY s.created_at DESC NULLS LAST LIMIT 1 LOOP
    session_id := chk.id;
    session_user_id := chk.user_id;
  END LOOP;
  session_claims := jsonb_build_object('session_id', session_id, 'sub', session_user_id);

  -- First, what the policy reads from each token. It needs no message.
  seen := NULL;
  BEGIN
    SET LOCAL ROLE authenticated;
  EXCEPTION WHEN insufficient_privilege THEN
    seen := format('%s may not become authenticated', me);
  END;
  IF seen IS NOT NULL THEN
    report := report || format('skipped [004] auth.jwt() takes user_role from the token and from nowhere else: %s', seen);
  ELSE
    FOR chk IN
      SELECT * FROM (VALUES
        ('{"user_role": "owner"}', 'owner'),
        ('{"user_role": "not owner"}', 'another'),
        ('{"role": "authenticated"}', 'none'),
        ('{"user_metadata": {"user_role": "owner"}, "app_metadata": {"user_role": "owner"}}', 'none'),
        ('', 'none')
      ) AS c(claims, expected)
    LOOP
      PERFORM set_config('request.jwt.claims', chk.claims, true);
      BEGIN
        seen := CASE WHEN auth.jwt() ->> 'user_role' = 'owner' THEN 'owner'
          WHEN auth.jwt() ->> 'user_role' IS NULL THEN 'none' ELSE 'another' END;
      EXCEPTION WHEN OTHERS OR ASSERT_FAILURE OR QUERY_CANCELED THEN
        seen := 'error ' || SQLSTATE;
      END;
      IF seen IS DISTINCT FROM chk.expected THEN
        RAISE EXCEPTION 'FAILED [004] auth.jwt() takes user_role from the token and from nowhere else: with <%> expected <%>, found <%>', chk.claims, chk.expected, seen;
      END IF;
    END LOOP;
    PERFORM set_config('role', me, true);
    report := report || 'ok [004] auth.jwt() takes user_role from the token and from nowhere else'::TEXT;
  END IF;

  -- What session_is_open says of each token. It needs no message. This role calls it, as authenticated
  -- cannot by its name; it runs as its owner all the same.
  FOR chk IN
    SELECT * FROM (VALUES
      ('is true for a session there is', 'open', true, session_claims),
      ('is false for the session of another person', 'not open', true,
        session_claims || jsonb_build_object('sub', gen_random_uuid())),
      ('is false for a session there is not', 'not open', true,
        session_claims || jsonb_build_object('session_id', gen_random_uuid())),
      ('is false for a token with no session_id', 'not open', true, session_claims - 'session_id'),
      ('is false with no token', 'not open', false, NULL)
    ) AS c(name, expected, needs_session, claims)
  LOOP
    IF chk.needs_session AND session_id IS NULL THEN
      report := report || format('skipped [006] session_is_open %s: there is no session', chk.name);
      CONTINUE;
    END IF;
    PERFORM set_config('request.jwt.claims', coalesce(chk.claims::TEXT, ''), true);
    BEGIN
      seen := CASE WHEN private.session_is_open() THEN 'open' ELSE 'not open' END;
    EXCEPTION WHEN OTHERS OR ASSERT_FAILURE OR QUERY_CANCELED THEN
      seen := 'error ' || SQLSTATE;
    END;
    IF seen IS DISTINCT FROM chk.expected THEN
      RAISE EXCEPTION 'FAILED [006] session_is_open %: expected <%>, found <%>', chk.name, chk.expected, seen;
    END IF;
    report := report || format('ok [006] session_is_open %s', chk.name);
  END LOOP;

  -- The tokens that must read nothing carry a session there is, so that what stops each one is what
  -- its name says.
  FOR chk IN
    SELECT * FROM (VALUES
      ('004, 006', 'a token with user_role owner and a session there is reads every message', 'authenticated', 'all', true,
        session_claims || '{"user_role": "owner"}'),
      ('006', 'a token with user_role owner whose session has ended reads no message', 'authenticated', 'none', true,
        session_claims || jsonb_build_object('user_role', 'owner', 'session_id', gen_random_uuid())),
      ('006', 'a token with user_role owner and no session_id reads no message', 'authenticated', 'none', true,
        session_claims - 'session_id' || '{"user_role": "owner"}'),
      ('004', 'a token with another user_role reads no message', 'authenticated', 'none', true,
        session_claims || '{"user_role": "not owner"}'),
      ('004', 'a token with no user_role reads no message', 'authenticated', 'none', true,
        session_claims || '{"role": "authenticated"}'),
      ('004', 'a user_role inside user_metadata reads no message', 'authenticated', 'none', true,
        session_claims || '{"user_metadata": {"user_role": "owner"}}'),
      ('004', 'authenticated with no token reads no message', 'authenticated', 'none', false, NULL),
      ('001', 'anon is denied contact_messages, whatever the token says', 'anon', 'denied', false,
        session_claims || '{"user_role": "owner"}')
    ) AS c(source, name, role, expected, needs_session, claims)
  LOOP
    seen := CASE
      WHEN chk.expected = 'denied' THEN NULL
      WHEN chk.needs_session AND session_id IS NULL THEN 'there is no session'
      WHEN messages IS NULL THEN format('RLS applies to %s, which cannot count the messages', me)
      WHEN messages = 0 THEN 'there is no message' END;
    IF seen IS NULL THEN
      BEGIN
        PERFORM set_config('role', chk.role, true);
      EXCEPTION WHEN insufficient_privilege THEN
        seen := format('%s may not become %s', me, chk.role);
      END;
    END IF;
    IF seen IS NOT NULL THEN
      report := report || format('skipped [%s] %s: %s', chk.source, chk.name, seen);
      CONTINUE;
    END IF;
    PERFORM set_config('request.jwt.claims', coalesce(chk.claims::TEXT, ''), true);
    BEGIN
      visible := (SELECT count(*) FROM public.contact_messages);
    EXCEPTION
      WHEN insufficient_privilege THEN seen := 'denied';
      WHEN OTHERS OR ASSERT_FAILURE OR QUERY_CANCELED THEN seen := 'error ' || SQLSTATE;
    END;
    PERFORM set_config('role', me, true);
    IF seen IS NULL THEN
      -- Counted again, for a message that arrives or goes meanwhile
      messages_after := (SELECT count(*) FROM public.contact_messages);
      seen := CASE WHEN visible = 0 THEN 'none'
        WHEN visible BETWEEN least(messages, messages_after) AND greatest(messages, messages_after) THEN 'all'
        ELSE 'some' END;
    END IF;
    IF seen IS DISTINCT FROM chk.expected THEN
      RAISE EXCEPTION 'FAILED [%] %: expected <%>, found <%>', chk.source, chk.name, chk.expected, seen;
    END IF;
    report := report || format('ok [%s] %s', chk.source, chk.name);
  END LOOP;

  report := report || (SELECT format('info %s checks passed, %s skipped',
    count(*) FILTER (WHERE r LIKE 'ok %'), count(*) FILTER (WHERE r LIKE 'skipped %')) FROM unnest(report) r);

  -- For the SELECT below; it lasts as long as the transaction.
  PERFORM set_config('verify.report', array_to_string(report, E'\n'), true);
END
$verify$;

SELECT line FROM regexp_split_to_table(current_setting('verify.report'), E'\n')
  WITH ORDINALITY AS r(line, position) ORDER BY position;

ROLLBACK;
