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
  `created_at`). The row of the owner (`17927894`, role `owner`) comes with its migration; any
  other is added with a command and is never in this repository (*Roles and people*). RLS is on
  and the public roles have no grants; only `supabase_auth_admin` (the hooks) reads it.
- `roles`: the roles there are (`name`, one word in lowercase), today only `owner`. A foreign key
  from `allowed_users.role` refuses any other, and does not let one that somebody has be deleted.
  RLS is on, with no policy and no grant. It does not say what a role may read: the policy of each
  table does, with the role written in it.
- `private.session_is_open()`: whether the session of the request's token still exists, that is,
  whether its `session_id` is the id of a row of `auth.sessions` of the same person (`sub`). Every
  policy for a signed-in person asks for it. It is `SECURITY DEFINER`, because `authenticated` cannot
  read `auth.sessions`; it takes no argument and gives only a yes or no. The schema `private` is not
  exposed by the Data API and must never be: the public roles have no `USAGE` on it, and a policy
  needs only the `EXECUTE` that `authenticated` has.
- `public.before_user_created_hook(event jsonb)`: the `before_user_created` auth hook. It
  rejects a sign-up that is not GitHub or whose GitHub id (`user_metadata.provider_id`; at that
  point `identities` is empty) is not in `allowed_users`.
- `public.custom_access_token_hook(event jsonb)`: the `custom_access_token` hook. It looks the
  GitHub id up in `auth.identities`, puts the role in the token as the claim `user_role` and
  fails, so no session is opened or refreshed, if the user is no longer in `allowed_users` or
  does not have exactly one GitHub identity.
- Both hooks have a fixed `search_path`, `EXECUTE` revoked from `anon`, `authenticated` and
  `public`, and `EXECUTE` granted to `supabase_auth_admin`. `service_role` is not touched by the
  migration (the project's default privileges may leave it `EXECUTE`; `verify.sql` reports it).
  `anon` and `authenticated` cannot call them through `/rest/v1/rpc`.

## Who may read what

- `anon`: nothing, anywhere.
- `authenticated`: `SELECT` on `contact_messages`, only when the token carries
  `user_role` = `owner` (policy on `auth.jwt() ->> 'user_role'`) and its session still exists
  (`private.session_is_open()`): after a sign-out, or once the session is deleted, a token that has
  not run out reads no message, and neither does one with no `session_id`. What it gets is no row,
  and not an error. A session that ended in a way that keeps its row (a time limit, one session per
  user, a reused refresh token) counts as open until its token runs out; `config.toml` sets none of
  those limits. No insert, update or delete, and nothing on `allowed_users` or `roles`. Any other
  role signs in and reads no message.
- `supabase_auth_admin`: `SELECT` on `allowed_users` and `EXECUTE` on the two hooks.
- `service_role`: server side only, with the `sb_secret_...` key (the legacy JWT `anon` /
  `service_role` keys are deprecated, do not use them). It bypasses RLS, but that is not a table
  privilege: the migrations grant it nothing on `allowed_users` or `roles`, which no site uses,
  and what else it holds comes from the project's default privileges (`verify.sql` reports it).
  It is imported only from server code (`src/app/api/`), never from a client component.

## Migrations

- One file per change in `supabase/migrations/`, numbered in sequence with a descriptive
  name: `NNN_description.sql`. Never edit one that has already been applied; add a new one.
- Every new table enables RLS and declares its policies in the same migration, and its `GRANT`s
  too: Supabase does not grant Data API access to new tables in `public`, so without them
  supabase-js gets "permission denied" (also after `supabase db reset` or on a new project).
  Grant the public roles only what a site needs.
- Every policy for a signed-in person ends in `AND (SELECT private.session_is_open())`, as in 006.
  `supabase/supabase.test.ts` fails without it, and lists those policies by name.
- Every function that must not be called from outside (an auth hook, anything `SECURITY
  DEFINER`) fixes its `search_path`, and revokes `EXECUTE` from `anon`, `authenticated` and
  `public` in the same migration. `supabase/supabase.test.ts` checks it, and that 001 to 006
  are untouched. The hash of a new migration goes there in its own pull request, once reviewed and
  before it is applied; right before applying it, the hash of the file is compared with that one:
  `tr -d '\r' < <file> | sha256sum`, because Git on Windows may write it with CRLF. A comment in a
  migration is written with `--` and on its own line.
- `contact_messages` is the owner's alone. The same test fails when any migration has another
  policy or grant on it, or a policy that names a role that is not in `roles`.
- `supabase/.temp/` is the CLI's local state: git-ignored, never edited.

## Settings

- `supabase/config.toml` declares only what this repo manages: the CLI pushes only the
  properties written in it, and the rest of the project stays as it is. Do not paste in the
  whole file `supabase config pull` writes. Each setting is one `key = value` with nothing after
  it, and a new table needs its line in `supabase/supabase.test.ts`, which fails on any other form.
- A setting the file names is sent whole. `additional_redirect_urls` has the callback alone: an
  address that an integration or the dashboard of Supabase adds to the project is removed by the
  next push, and `config diff` shows it as an `update` of `auth.additional_redirect_urls`. That is
  wanted.
- GitHub is the only provider and the email one is off. The OAuth app (`moilolon-auth`) keeps
  its id and secret in the project; `config.toml` reads them from `env(...)`.
- Secrets live in `supabase/.env` (git-ignored; the names are in `supabase/.env.example`).
  They are never printed, pasted in a message or committed.

## Applying

The coordinator or the owner applies, with the CLI (`npx supabase`, logged in as the owner,
project linked with `supabase link --project-ref nuynybdrbkgzcihraywn`), and always shows
first what is about to change. `migration list`, `migration repair`, `db push` and `db query` go to
the local database unless they carry `--remote`; and with no terminal, or run by an agent, what
writes stops unless `--yes` is given (or `SUPABASE_YES` is set in the shell, which counts as it; in
a `.env` file it does not).

**A migration is applied and verified before its pull request is merged**, from its branch.
Supabase's GitHub app runs on every push to `main` and, if *Deploy to production* is on in the
project's settings, applies what is not in the history: a merge that comes first would apply it with
nobody checking. What is already in the history it leaves alone. Between applying and that merge,
nothing else is merged: `main` would not have a file the history names, and the app's run would fail.

1. The SQL of the new migrations, and `supabase config diff` for the settings, are in the pull
   request before anything is applied.
2. `supabase migration list --remote`: local and remote must agree, but for the new ones. A
   migration that was applied by hand is not in the remote history; repair it
   (`supabase migration repair --remote`) instead of pushing it again.
   Before 006, look at the project too, with `supabase db query --remote --read-only "<sql>"`.
   Expected: four times true.
   ```sql
   SELECT has_table_privilege('postgres', 'auth.sessions', 'SELECT') AS postgres_reads_sessions,
   (SELECT rolbypassrls FROM pg_roles WHERE rolname = 'postgres') AS postgres_skips_rls,
   to_regnamespace('private') IS NULL AS no_schema_private,
   EXISTS (SELECT 1 FROM auth.sessions s JOIN auth.identities i ON i.user_id = s.user_id JOIN public.allowed_users u ON u.github_id::text = i.provider_id WHERE i.provider = 'github' AND u.role = 'owner') AS owner_has_a_session;
   ```
3. `supabase db push --remote --dry-run`, which names what it would apply, and then without
   `--dry-run`: the functions and tables first. Each migration is one transaction together with its
   entry in the history: if a statement fails, nothing of that file stays.
4. `supabase config diff`, read first, and then `supabase config push`. Both run where
   `supabase/.env` is: with its variables unset the CLI does not stop, it sends `client_id` as the
   literal text `env(…)` and nobody can sign in.
    - In the diff: only the `update` lines expected, no `local-only` line and none for
      `auth.external.github.client_id`. The `remote-only` lines are not pushed.
    - The diff does not compare the GitHub secret; the push does. Run it once without `--yes`: it
      prints what it would send and, with no terminal or run by an agent, stops by itself. If it
      names `auth.external.github.secret`, to send it or as not set, do not go on.
    - **Order:** the hooks are in place before GitHub is enabled, so there is never a moment when
      anyone can sign up. With the hooks not yet enabled, push with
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
      that the only owner in `allowed_users` is that of the migration; that `roles` holds the roles
      of the migrations and no other; that the code of both hooks is that of the migration; that the
      sign-up function takes a listed GitHub id and refuses the rest; that the token function gives
      a listed user their role and refuses the rest; and that only a token with `user_role` =
      `owner`, and a session that still exists, reads `contact_messages`; and that the code of
      `session_is_open` is that of the migration and only `authenticated` may execute it.
    - The cases that need a row use what the database has, and never print it. A failure does not
      show the definition it found either, which could hold a value: read it with a query.
    - It does not fail because of a person with another role: an `info` line says how many people
      have each role, for the owner to compare.
    - With no message, no session, no user with a GitHub identity or none with two, those cases are
      skipped, and a session that ends while it runs may fail one: run it again then. The
      code of the functions and the expression of the policy are still compared with the migrations.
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
3. Which cases can be proved. Expected: the three true; the count of a pass depends on it. Anybody
   on the list who has signed in will do, and a session of anybody.
   ```sql
   SELECT EXISTS (SELECT 1 FROM public.contact_messages) AS has_messages,
   EXISTS (SELECT 1 FROM auth.identities i JOIN public.allowed_users u ON u.github_id::text = i.provider_id WHERE i.provider = 'github') AS somebody_has_signed_in,
   EXISTS (SELECT 1 FROM auth.sessions) AS has_sessions;
   ```
4. The roles. Expected: `anon` and `authenticated` false in both columns; `postgres` not a
   superuser, and `rolbypassrls` true.
   ```sql
   SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'postgres') ORDER BY 1;
   ```
5. Owners and grants. Expected: `postgres` owns the five (four before 005). In `acl`, besides
   `postgres` and `service_role`: `authenticated=r` on `contact_messages`,
   `supabase_auth_admin=r` on `allowed_users`, nothing on `roles` and `supabase_auth_admin=X` on
   the hooks. Anything else stops the script.
   ```sql
   SELECT c.relname AS name, c.relowner::regrole::text AS owner, c.relacl::text AS acl FROM pg_class c WHERE c.oid IN (to_regclass('public.contact_messages'), to_regclass('public.allowed_users'), to_regclass('public.roles'))
   UNION ALL SELECT p.proname, p.proowner::regrole::text, p.proacl::text FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname IN ('before_user_created_hook', 'custom_access_token_hook');
   ```
6. `SECURITY DEFINER` functions `anon` may execute, in any schema, and triggers. Expected: no row.
   Functions that return a trigger are left out: nobody can call them. The script does not
   see a function outside `public`, and only names a trigger: read what appears.
   ```sql
   SELECT 'function' AS kind, p.oid::regprocedure::text AS name, p.prosecdef::text AS detail FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE p.prosecdef AND p.prorettype NOT IN ('trigger'::regtype, 'event_trigger'::regtype) AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND has_schema_privilege('anon', n.oid, 'USAGE') AND has_function_privilege('anon', p.oid, 'EXECUTE')
   AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
   UNION ALL SELECT 'trigger', t.tgrelid::regclass::text, t.tgname::text FROM pg_trigger t WHERE NOT t.tgisinternal AND t.tgrelid IN (to_regclass('public.contact_messages'), to_regclass('public.allowed_users'), to_regclass('public.roles'));
   ```

### What a pass looks like

All of this, and not only that there is no error:

- Lines came back, and none starts with `FAILED`. An empty result is not a pass.
- The last line is `info 70 checks passed, 6 skipped` when check 3 gave true three times. The other
  right results are partial, with the policy, the token hook or `session_is_open` compared by its
  text only: with a session and no message, 63 and 13; with messages and no session, 60 and 16, or
  58 and 18 if nobody has signed in either; with neither message nor session, 59 and 17, or 57 and
  19; with a session but nobody listed who has signed in, 68 and 8 with messages, or 61 and 15
  without. A role or a person more changes none of them. Any other count is not a pass;
  one check more and one skipped less, with no `skipped` line for "a user who is not listed", is
  somebody whose row was removed and whose user is still in Supabase Auth.
- The six skipped of the first are: a new message is pending with no attempts, and the token hook
  with a user who is not listed, two GitHub identities, another provider, an id that is not a
  number and an id too long.
- `info service_role may execute session_is_open: no`.
- `info the hooks run as supabase_auth_admin`, or `as postgres`; no other role.
- `info people in allowed_users by role`: the people the owner knows of, `owner 1` among them.
- `info triggers on contact_messages, allowed_users and roles: none`, and the comments, `yes`.

A migration that adds or removes a check changes these counts here too.

## Roles and people

**Add a role.** A pull request here, and then its label and its panels in dashboard:

1. A migration, `NNN_add_<role>_role.sql`, with only
   `INSERT INTO public.roles (name) VALUES ('<role>');`.
2. In `verify.sql`, the line `the roles are those of the migrations`: the number of the migration
   beside `005`, and the role in its place in alphabetical order. `npm test` says what is missing.
3. Its hash in `supabase.test.ts`, and the role in *What is in it*, here.
4. It is applied and verified as above, and only then merged.

A role reads nothing by itself. A table it may read needs a policy with the role written in it,
`= '<role>'` or `IN ('owner', '<role>')`, and then `AND (SELECT private.session_is_open())`, as in
006, and its `GRANT`, in the migration of that table.

**Remove a role.** Not done yet, and it needs a change to the tests besides its migration
(`DELETE FROM public.roles WHERE name = '<role>';`, once nobody has it and no policy names it) and the
line of `verify.sql`. `rolesOf`, in `supabase/roles-of.ts`, only adds up the `INSERT`s: it has to take
out the names of each such `DELETE`, in the order of the migrations, or `supabase.test.ts` goes on
asking `verify.sql` for the role. And its test `name in their policies only roles that exist` reads
every policy ever written: it has to leave out those a later migration drops or replaces.

**Add a person.** A command and not a migration: this repository is public, and the GitHub account
of another person would stay in its history. The coordinator or the owner runs it, once the owner
has said who and with which role:

```sh
GH_TOKEN=$(gh auth token --user moilolon) gh api 'users/<login>' -q .id
npx supabase db query --remote "INSERT INTO public.allowed_users (github_id, login, role) VALUES (<id>, '<login>', '<role>')"
```

A role that does not exist is refused. Then run `verify.sql`, and they sign in at
`moilolon.com/login`. Never give `owner` to a second person: the database takes it, they would read
the messages, and only `verify.sql` says so.

- **Change their role:** an `UPDATE` of `role` in their row. It counts from the next renewal of
  their token (`jwt_expiry` in `config.toml`), not at once.
- **Remove them:** two steps, a `DELETE` of their row and then their user in Supabase Auth
  (*Authentication*, *Users*). With the first alone they get no new token, but the one they have
  lasts until it expires (`jwt_expiry` in `config.toml`) and their session cookie stays in their
  browser. The second takes their sessions with it, so from then on that token reads no row. It has
  not been tried on the project yet.
- **End their sessions everywhere** (a lost device): nothing in the sites does it, as "Sign out" is
  of one browser alone. It is a `DELETE` of their rows in `auth.sessions`, by `user_id` (the one of
  their GitHub id in `auth.identities`), which takes their refresh tokens with it. No device can
  renew its session then, and the token each one has reads no row, though a site that only verifies
  it sees them signed in until it expires (`jwt_expiry` in `config.toml`). They can sign in again with
  GitHub. It has not been tried on the project yet.

## Undoing 006

Only if it has to go: a token whose session has ended reads again until it runs out. No row changes.
Save it outside the repository, as `undo-006.sql`. It is one statement, so it is done whole or not
at all:

```sql
DO $undo$ BEGIN
  DROP POLICY contact_messages_owner_select ON public.contact_messages;
  CREATE POLICY contact_messages_owner_select ON public.contact_messages
    FOR SELECT TO authenticated
    USING ((SELECT auth.jwt() ->> 'user_role') = 'owner');
  DROP FUNCTION private.session_is_open();
  DROP SCHEMA private;
END $undo$;
```

1. `supabase db query --remote -f <path>/undo-006.sql`. If another policy uses the function, or
   `private` holds anything else, it fails and changes nothing.
2. `supabase migration repair --remote --status reverted 006`.
3. Close its pull request, or revert it if it was merged. Nothing else is merged before that: the
   next merge to `main` would apply 006 again.
4. The `verify.sql` of before it (`git show 6516622:supabase/verify.sql`) must pass, with 58 and 6.

## Undoing 005

Only if it has to go. No row of `allowed_users` changes; the roles are free text again. Migrations
that add roles after it go first. It is one statement, so it is done whole or not at all. Save it
outside the repository, as `undo-005.sql`:

```sql
DO $undo$ BEGIN
  ALTER TABLE public.allowed_users DROP CONSTRAINT allowed_users_role_fkey;
  DROP TABLE public.roles;
END $undo$;
```

1. `supabase db query --remote -f <path>/undo-005.sql`.
2. `supabase migration repair --remote --status reverted 005`, which takes it out of the history.
3. Revert its pull request. Until then the next `db push`, or the next merge to `main` (Supabase's
   GitHub app, *Applying*), applies it again: nothing else is merged before the revert. The
   `verify.sql` of before it (`git show ac6f87b:supabase/verify.sql`) must pass, with its own counts:
   54 and 6. It expects nobody but the owner, so it fails while another person is on the list; and it
   does not know 006, which is undone first.

Nobody runs a command that writes to the project outside these procedures. The one thing that may
write to it by itself is Supabase's GitHub app, on a push to `main` (*Applying*).
