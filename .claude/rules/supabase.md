# Supabase

One Supabase project (ref `nuynybdrbkgzcihraywn`, Postgres 15) serves every site under
moilolon.com. It is described here, in `supabase/`: the migrations, and `config.toml` with the
settings of Auth. This repo also has the code of the sign-in the sites share (`CLAUDE.md`,
*Login*), which only uses the publishable key; the code that reads and writes the data lives in
each site (portfolio's server client).

## What is in it

- `contact_messages`: what the contact form of portfolio saves (`id`, `name`, `email`,
  `subject`, `message`, `created_at`, `status` = `pending` → `sent` / `failed`, `attempts`).
  Portfolio's API routes write it as `service_role`, which bypasses RLS. The owner can read it
  (below).
- `allowed_users`: who may sign in (`github_id`, the numeric GitHub id, `login`, `role`,
  `created_at`). The row of the owner (`17927894`, role `owner`) comes with its migration. RLS
  is on and the public roles have no grants; only `supabase_auth_admin` (the hooks) reads it.
- `public.before_user_created_hook(event jsonb)`: the `before_user_created` auth hook. It
  rejects a sign-up that is not GitHub or whose GitHub id (`user_metadata.provider_id`; at that
  point `identities` is empty) is not in `allowed_users`.
- `public.custom_access_token_hook(event jsonb)`: the `custom_access_token` hook. It looks the
  GitHub id up in `auth.identities`, puts the role in the token as the claim `user_role` and
  fails, so no session is opened or refreshed, if the user is no longer in `allowed_users` or
  does not have exactly one GitHub identity.
- Both functions have a fixed `search_path`, `EXECUTE` revoked from `anon`, `authenticated` and
  `public`, and `EXECUTE` granted to `supabase_auth_admin`. `service_role` is not touched by the
  migration (the project's default privileges may leave it `EXECUTE`; `verify.sql` reports it).
  `anon` and `authenticated` cannot call them through `/rest/v1/rpc`.

## Who may read what

- `anon`: nothing, anywhere.
- `authenticated`: `SELECT` on `contact_messages`, only when the token carries
  `user_role` = `owner` (policy on `auth.jwt() ->> 'user_role'`). No insert, update or delete,
  and nothing on `allowed_users`.
- `supabase_auth_admin`: `SELECT` on `allowed_users` and `EXECUTE` on the two hooks.
- `service_role`: server side only, with the `sb_secret_...` key (the legacy JWT `anon` /
  `service_role` keys are deprecated, do not use them). It bypasses RLS, but that is not a table
  privilege: the migrations grant it nothing on `allowed_users`, which is managed by migrations,
  and what else it holds comes from the project's default privileges (`verify.sql` reports it).
  It is imported only from server code (`src/app/api/`), never from a client component.

## Migrations

- One file per change in `supabase/migrations/`, numbered in sequence with a descriptive
  name: `NNN_description.sql`. Never edit one that has already been applied; add a new one.
- Every new table enables RLS and declares its policies in the same migration, and its `GRANT`s
  too: Supabase does not grant Data API access to new tables in `public`, so without them
  supabase-js gets "permission denied" (also after `supabase db reset` or on a new project).
  Grant the public roles only what a site needs.
- Every function that must not be called from outside (an auth hook, anything `SECURITY
  DEFINER`) fixes its `search_path`, and revokes `EXECUTE` from `anon`, `authenticated` and
  `public` in the same migration. `supabase/supabase.test.ts` checks it, and that 001 and 002
  are untouched.
- `supabase/.temp/` is the CLI's local state: git-ignored, never edited.

## Settings

- `supabase/config.toml` declares only what this repo manages: the CLI pushes only the
  properties written in it, and the rest of the project stays as it is. Do not paste in the
  whole file `supabase config pull` writes.
- GitHub is the only provider and the email one is off. The OAuth app (`moilolon-auth`) keeps
  its id and secret in the project; `config.toml` reads them from `env(...)`.
- Secrets live in `supabase/.env` (git-ignored; the names are in `supabase/.env.example`).
  They are never printed, pasted in a message or committed.

## Applying

The coordinator or the owner applies, with the CLI (`npx supabase`, logged in as the owner,
project linked with `supabase link --project-ref nuynybdrbkgzcihraywn`), and always shows
first what is about to change:

1. The SQL of the new migrations, and `supabase config diff` for the settings, are in the pull
   request before anything is applied.
2. `supabase migration list`: local and remote must agree. A migration that was applied by hand
   is not in the remote history; repair it (`supabase migration repair`) instead of pushing it
   again.
3. `supabase db push`: the functions and tables first.
4. `supabase config push`. **Order:** the hooks are in place before GitHub is enabled, so there
   is never a moment when anyone can sign up. With the hooks not yet enabled, push with
   `[auth.external.github] enabled = false` first, then set it to `true` and push again.
5. Check it with `supabase db query --remote -f supabase/verify.sql`, from the root of the repo
   (or paste the file whole in the SQL editor), as `postgres`. The result is one line per check,
   `ok [migration] what`, `skipped [migration] what: why` for a case this run could not prove, and
   some `info` lines to read; the first check that fails ends the script with an error,
   `FAILED [migration] what: expected <…>`. First make the checks of *Before running `verify.sql`*.
    - It writes nothing, not even rows it would undo: it is one `BEGIN READ ONLY` transaction that
      ends in `ROLLBACK`. `--read-only` refuses it all the same, because that flag only takes
      files made of plain `SELECT`s. Without it the CLI asks to confirm, and with no terminal it
      stops unless `--yes` is given. Only the linked project works: `--remote=<postgres url>` does
      not take several statements. Run the file whole, never a selection of it.
    - It checks the tables, columns, constraints, indexes, RLS and policies; what each role holds;
      that `allowed_users` holds the owner of the migration and nobody else; that the code of both
      hooks is that of the migration; that the sign-up function takes a listed GitHub id and
      refuses the rest; that the token function gives a listed user their role and refuses the
      rest; and that only a token with `user_role` = `owner` reads `contact_messages`.
    - The cases that need a row use what the database has, and never print it. A failure does not
      show the definition it found either, which could hold a value: read it with a query.
    - With no message, no user with a GitHub identity or none with two, those cases are skipped: the
      code of the hooks and the expression of the policy are still compared with the migrations.
    - It does not see the settings of Auth (that the hooks are enabled, the providers):
      `supabase config diff` does.
    - A new migration adds its checks to it in the same pull request:
      `supabase/supabase.test.ts` fails when it does not name what the migration creates, or when
      it does not have the hash of what the migration changes (the code of a hook, the comments,
      the owner).

### Before running `verify.sql`

Each with `supabase db query --remote --read-only "<sql>"`. The script itself stops at most of what
they would show; they say so before anything runs, and see what it does not.

1. The code of the hooks. Expected: one row each, with the two hashes written in `verify.sql`. If
   one differs, find out why before running it.
   ```sql
   SELECT p.proname, encode(sha256(convert_to(replace(p.prosrc, chr(13), ''), 'UTF8')), 'hex') AS code FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('before_user_created_hook', 'custom_access_token_hook');
   ```
2. What `auth.jwt()` does. Expected: it only reads `request.jwt.claim` and `request.jwt.claims`.
   ```sql
   SELECT p.prosrc FROM pg_proc p WHERE p.oid = 'auth.jwt()'::regprocedure;
   ```
3. Which cases can be proved. Expected: both true; the count of a pass depends on it.
   ```sql
   SELECT EXISTS (SELECT 1 FROM public.contact_messages) AS has_messages,
   EXISTS (SELECT 1 FROM auth.identities i JOIN public.allowed_users u ON u.github_id::text = i.provider_id WHERE i.provider = 'github') AS owner_has_signed_in;
   ```
4. The roles. Expected: `anon` and `authenticated` false in both columns; `postgres` not a
   superuser, and `rolbypassrls` true.
   ```sql
   SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'postgres') ORDER BY 1;
   ```
5. Owners and grants. Expected: `postgres` owns the four. In `acl`, besides `postgres` and
   `service_role`: `authenticated=r` on `contact_messages`, `supabase_auth_admin=r` on
   `allowed_users` and `supabase_auth_admin=X` on the hooks. Anything else stops the script.
   ```sql
   SELECT c.relname AS name, c.relowner::regrole::text AS owner, c.relacl::text AS acl FROM pg_class c WHERE c.oid IN ('public.contact_messages'::regclass, 'public.allowed_users'::regclass)
   UNION ALL SELECT p.proname, p.proowner::regrole::text, p.proacl::text FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('before_user_created_hook', 'custom_access_token_hook');
   ```
6. `SECURITY DEFINER` functions `anon` may execute, in any schema, and triggers. Expected: no row.
   Functions that return a trigger are left out: nobody can call them. The script does not
   see a function outside `public`, and only names a trigger: read what appears.
   ```sql
   SELECT 'function' AS kind, p.oid::regprocedure::text AS name, p.prosecdef::text AS detail FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE p.prosecdef AND p.prorettype NOT IN ('trigger'::regtype, 'event_trigger'::regtype) AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND has_schema_privilege('anon', n.oid, 'USAGE') AND has_function_privilege('anon', p.oid, 'EXECUTE')
   AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
   UNION ALL SELECT 'trigger', t.tgrelid::regclass::text, t.tgname::text FROM pg_trigger t WHERE NOT t.tgisinternal AND t.tgrelid IN ('public.contact_messages'::regclass, 'public.allowed_users'::regclass);
   ```

### What a pass looks like

All of this, and not only that there is no error:

- Lines came back, and none starts with `FAILED`. An empty result is not a pass.
- The last line is `info 54 checks passed, 6 skipped` when check 3 gave true twice. The other right
  results are partial, with the policy or the token hook compared by its text only: with messages
  and no owner signed in, 52 and 8; with the owner signed in and no message, 49 and 11; with
  neither, 47 and 13. Any other count is not a pass.
- The six skipped of the first are: a new message is pending with no attempts, and the token hook
  with a user who is not listed, two GitHub identities, another provider, an id that is not a
  number and an id too long.
- `info the hooks run as supabase_auth_admin`, or `as postgres`; no other role.
- `info triggers on contact_messages and allowed_users: none`, and the comments, `yes`.

A migration that adds or removes a check changes these counts here too.

Nothing else reaches the project: no command that writes to it runs outside this procedure.
