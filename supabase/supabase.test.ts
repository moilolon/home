import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { signInFailure } from '../src/lib/sign-in-failure.ts';
import { rolesOf } from './roles-of.ts';

const dir = new URL('./', import.meta.url);
const migrationsDir = new URL('migrations/', dir);

// Line endings are normalised: a checkout on Windows may turn LF into CRLF.
const read = (url: URL) => readFileSync(url, 'utf8').replaceAll('\r\n', '\n');
const files = readdirSync(migrationsDir).sort();
const sql = new Map(files.map((name) => [name, read(new URL(name, migrationsDir))]));

// Statements without their comments, to look at what the SQL does and not at what it says.
const code = (text: string) => text.replace(/--.*$/gm, '');

// Who may execute each function of the migrations, and nobody else but its owner
const EXECUTED_BY = new Map([
  ['public.before_user_created_hook', 'supabase_auth_admin'],
  ['public.custom_access_token_hook', 'supabase_auth_admin'],
  ['private.session_is_open', 'authenticated'],
]);

describe('migrations', () => {
  it('keep their names and their order, with no number missing or repeated', () => {
    assert.ok(files.length >= 5);
    files.forEach((name, index) => {
      assert.match(name, /^\d{3}_[a-z0-9_]+\.sql$/);
      assert.equal(Number(name.slice(0, 3)), index + 1);
    });
  });

  it('001 to 006 are the ones applied to the project', () => {
    const hash = (name: string) => createHash('sha256').update(sql.get(name)!).digest('hex');
    assert.equal(hash(files[0]), 'a74bcbac05e23bd4e6f37f237a65ac6a57f35159ab8a47dcbbdd7cf16a3064bf');
    assert.equal(hash(files[1]), '99188f1bfe9f203e333318947bb51bee8a374083f1723bbd1e6b2f4b9ceb00bd');
    assert.equal(hash(files[2]), '9c6288a655c4e56d75564f70ab6fbd80f0a20fa040189c4fb5dd4f42f4e67472');
    assert.equal(hash(files[3]), 'ebd6057a02f27d1b18296860e1f7f001b2003c497397888d0154665e1313f93d');
    assert.equal(hash(files[4]), '57ac970fc0943e2ed74a92c210b03d9219b7d8d90b8b0f28ae6403beff965967');
    assert.equal(hash(files[5]), 'e8724dc6d48c84682b6aec271db555d183a289c93696c2e9a66666bd88df85d5');
  });

  it('revoke execute from the public roles on every function they create', () => {
    const all = [...sql.values()].map(code).join('\n');
    const functions = [...all.matchAll(/create\s+(?:or\s+replace\s+)?function\s+([\w.]+)\s*\(\s*(?:\w+\s+(\w+)\s*)?\)/gi)];
    assert.deepEqual([...new Set(functions.map(([, name]) => name))].sort(), [...EXECUTED_BY.keys()].sort());
    const grants = [...all.matchAll(/grant\s+execute\s+on\s+function\s+([\w.]+)\s*\([^)]*\)\s+to\s+([^;]+);/gi)];
    assert.deepEqual(new Map(grants.map(([, name, roles]) => [name, roles.trim()])), EXECUTED_BY);
    assert.equal(grants.length, EXECUTED_BY.size);
    for (const [, name, type = ''] of functions) {
      const signature = `${name.replace('.', '\\.')}\\(${type}\\)`;
      assert.match(
        all,
        new RegExp(`revoke\\s+execute\\s+on\\s+function\\s+${signature}\\s+from\\s+anon\\s*,\\s*authenticated\\s*,\\s*public\\b`, 'i'),
        `${name} must be revoked from anon, authenticated and public`,
      );
    }
    // Every function must have been matched by the pattern above.
    assert.equal(functions.length, (all.match(/create\s+(?:or\s+replace\s+)?function/gi) ?? []).length);
  });

  it('give every function a fixed search_path', () => {
    for (const text of sql.values()) {
      const bodies = code(text).split(/create\s+(?:or\s+replace\s+)?function/i).slice(1);
      for (const body of bodies) {
        assert.match(body.split('$$')[0], /set\s+search_path\s*=/i);
      }
    }
  });

  it('keep allowed_users closed to the public roles', () => {
    const text = code(sql.get(files[2])!);
    assert.match(text, /alter\s+table\s+public\.allowed_users\s+enable\s+row\s+level\s+security/i);
    assert.match(text, /revoke\s+all\s+on\s+public\.allowed_users\s+from\s+anon\s*,\s*authenticated\s*,\s*public\b/i);
    assert.doesNotMatch(text, /grant\s+[^;]*on\s+(?:table\s+)?public\.allowed_users\s+to\s+(?:anon|authenticated|public)\b/i);
    assert.match(text, /values\s*\(\s*17927894\s*,\s*'moilolon'\s*,\s*'owner'\s*\)/i);
  });

  it('open only a select on contact_messages, only to authenticated, only to the owner', () => {
    const text = code(sql.get(files[3])!);
    const grants = [...text.matchAll(/grant\s+(.+?)\s+on\s+(\S+)\s+to\s+(\w+)/gi)];
    assert.deepEqual(grants.map((grant) => grant.slice(1).map((part) => part.toLowerCase())), [
      ['select', 'public.contact_messages', 'authenticated'],
    ]);
    const policies = [...text.matchAll(/create\s+policy\s+\w+\s+on\s+\S+\s+for\s+(\w+)\s+to\s+(\w+)/gi)];
    assert.deepEqual(policies.map((policy) => [policy[1].toLowerCase(), policy[2].toLowerCase()]), [
      ['select', 'authenticated'],
    ]);
    assert.match(text, /auth\.jwt\(\)\s*->>\s*'user_role'\)\s*=\s*'owner'/i);
  });

  it('give contact_messages to nobody else, whatever migration comes later', () => {
    // code() takes out what follows a --, also inside a string: SQL after it would not be looked at
    for (const [name, text] of sql) {
      assert.doesNotMatch(text, /\/\*|^\s*(?!--)\S.*--/m, `${name}: a comment is written with -- and on its own line`);
      assert.doesNotMatch(text, /^\s*--.*['"$].*;/m, `${name}: this may be the end of a string, and not a comment`);
    }
    const statements = [...sql.values()].flatMap((text) => code(text).split(';'))
      .map((statement) => statement.replaceAll('"', '').replace(/\s+/g, ' ').trim().toLowerCase());
    // These say nothing of who reaches the table. Any other statement that names it must be below,
    // a copy of it (CREATE TABLE … AS) among them
    const harmless = /^(?:create table (?:if not exists )?(?:public\.)?contact_messages \(|create (?:unique )?index|comment on|alter table (?:public\.)?contact_messages (?:enable row level security$|add column [^,]*$))/;
    assert.deepEqual(statements.filter((statement) => /\bcontact_messages\b/.test(statement) && !harmless.test(statement)), [
      'revoke all on contact_messages from anon, authenticated',
      'grant select, insert, update, delete on contact_messages to service_role',
      'grant select on public.contact_messages to authenticated',
      'drop policy if exists contact_messages_owner_select on public.contact_messages',
      'create policy contact_messages_owner_select on public.contact_messages for select to authenticated using ((select auth.jwt() ->> \'user_role\') = \'owner\')',
      'drop policy if exists contact_messages_owner_select on public.contact_messages',
      'create policy contact_messages_owner_select on public.contact_messages for select to authenticated using ( (select auth.jwt() ->> \'user_role\') = \'owner\' and (select private.session_is_open()) )',
    ]);
    // The one function that runs with the rights of its owner, whole: it reads auth.sessions alone
    const definer = 'create or replace function private.session_is_open() returns boolean language sql stable security definer set search_path = \'\' '
      + 'as $$ select exists ( select 1 from auth.sessions s where s.id = (auth.jwt() ->> \'session_id\')::uuid and s.user_id = (auth.jwt() ->> \'sub\')::uuid ) $$';
    assert.deepEqual(statements.filter((statement) => /\bsecurity definer\b/.test(statement)), [definer]);
    // The ways to reach it without its name, also inside a DO block. The last one writes a name in
    // Unicode escapes
    for (const statement of statements.filter((one) => one !== definer)) {
      assert.doesNotMatch(statement, /\bon all tables\b|\bdefault privileges\b|\bbypassrls\b|\bsecurity definer\b|\bexecute (?!on\b)|\bgrant (?!.* on )|\balter group\b|\bin (?:role|group)\b|\bu&/);
    }
  });

  it('keep roles closed to everybody, and let nobody have a role that is not in it', () => {
    const text = code(sql.get(files[4])!);
    assert.match(text, /alter\s+table\s+public\.roles\s+enable\s+row\s+level\s+security/i);
    assert.match(text, /revoke\s+all\s+on\s+public\.roles\s+from\s+anon\s*,\s*authenticated\s*,\s*public\b/i);
    assert.match(text, /alter\s+table\s+public\.allowed_users\s+add\s+constraint\s+\w+\s+foreign\s+key\s*\(role\)\s+references\s+public\.roles\s*\(name\)\s*;/i);
    assert.ok(rolesOf(text).includes('owner'));
    const all = [...sql.values()].map(code).join('\n').replaceAll('"', '');
    assert.doesNotMatch(all, /\b(?:grant|policy)\b[^;]*\son\s[^;]*\broles\b/i);
  });

  it('let a signed-in person read only while their session exists, in every policy there is', () => {
    // As the migrations leave them, in their order: a policy that is dropped does not count
    const policies = new Map<string, string>();
    const all = [...sql.values()].map(code).join('\n').replace(/\s+/g, ' ');
    for (const [, verb, name, table, rest] of all.matchAll(/\b(create|drop|alter) policy (?:if exists )?(\w+) on ([\w.]+)([^;]*);/gi)) {
      assert.notEqual(verb.toLowerCase(), 'alter', `${name}: a policy is changed with DROP and CREATE, which this test reads`);
      if (verb.toLowerCase() === 'drop') policies.delete(`${table}.${name}`);
      else policies.set(`${table}.${name}`, rest);
    }
    // Every one was read above, with the form it has
    assert.equal(all.match(/\bpolicy\b/gi)!.length, all.match(/\b(?:create|drop) policy (?:if exists )?\w+ on [\w.]+[^;]*;/gi)!.length);
    // Those of the hooks, which have no session, are for supabase_auth_admin alone
    const people = [...policies].filter(([, rest]) => !/^ for \w+ to supabase_auth_admin using\b/i.test(rest));
    assert.deepEqual(people.map(([name]) => name), ['public.contact_messages.contact_messages_owner_select']);
    for (const [name, rest] of people) {
      assert.match(rest, /^ for select to authenticated using \( .* and \(select private\.session_is_open\(\)\) \)$/i, `${name} must end in AND (SELECT private.session_is_open())`);
      assert.doesNotMatch(rest, /\bor\b/i, `${name}: an OR may leave the session out`);
    }
  });

  it('keep the schema private closed to the public roles', () => {
    const all = [...sql.values()].map(code).join('\n').replace(/\s+/g, ' ');
    assert.match(all, /revoke all on schema private from anon, authenticated, public;/i);
    assert.doesNotMatch(all, /\bgrant\b[^;]*\bon schema private\b/i);
  });

  it('name in their policies only roles that exist', () => {
    const all = [...sql.values()].map(code).join('\n');
    const roles = rolesOf(all);
    const policies = (all.match(/\b(?:create|alter)\s+policy\b[^;]*/gi) ?? []).join(';');
    const uses = [...policies.matchAll(/'user_role'[\s)]*(?:=\s*('[^']*')|in\s*\(([^)]*)\))/gi)];
    assert.ok(uses.length > 0);
    assert.equal(uses.length, policies.match(/'user_role'/gi)!.length, 'a policy compares user_role with = \'role\' or IN (\'role\', …)');
    for (const [, one, several] of uses) {
      for (const [, name] of (one ?? several).matchAll(/'([^']*)'/g)) {
        assert.ok(roles.includes(name), `${name} is not a role of the migrations`);
      }
    }
  });
});

// A static check of the text of verify.sql. Whether the database passes it is only known by running
// it against the project, as .claude/rules/supabase.md says.
describe('verify.sql', () => {
  const text = code(read(new URL('verify.sql', dir)));
  const migrations = [...sql.values()].map(code).join('\n');
  // Without the words inside quotes (names of privileges, messages), which run nothing
  const statements = text.replace(/'(?:[^']|'')*'/g, ' ');
  // By name, so that a later migration that replaces a function is the one that counts
  const bodies = new Map([...[...sql.values()].join('\n')
    .matchAll(/^create\s+(?:or\s+replace\s+)?function\s+(\w+\.\w+)[\s\S]*?(\$\w*\$)([\s\S]*?)\2/gim)]
    .map(([, name, , body]) => [name, body]));
  const names = (pattern: RegExp) => [...migrations.matchAll(pattern)].map((match) => match[1]);

  it('is one read-only transaction that ends in rollback', () => {
    const outside = statements.replace(/(\$\w*\$)[\s\S]*?\1/g, '$$$$');
    assert.deepEqual(
      outside.split(';').map((statement) => statement.trim().split(/\s+/)[0].toUpperCase()),
      ['BEGIN', 'SET', 'SET', 'SET', 'SET', 'DO', 'SELECT', 'ROLLBACK', ''],
    );
    assert.match(outside, /^\s*begin\s+read\s+only\s*;/i);
    assert.match(outside, /;\s*rollback\s*;\s*$/i);
    // Nor does the block end the transaction by itself
    assert.equal(statements.match(/\b(?:commit|rollback|savepoint|prepare)\b/gi)!.length, 1);
  });

  it('writes nothing, not even what it would undo', () => {
    assert.doesNotMatch(statements, /\b(?:insert|update|delete|merge|truncate|copy|create|alter|drop|grant|revoke|comment|call|execute|lock|notify|refresh|reindex|vacuum)\b/i);
    // In the block SELECT INTO fills a variable, but a selection run alone would create a table
    assert.doesNotMatch(statements, /\binto\b/i);
    // Functions that write, that run SQL from a text, or that reach outside the transaction
    assert.doesNotMatch(text, /\b(?:dblink\w*|setval|nextval|pg_notify|pg_logical_\w+|pg_(?:terminate|cancel)_backend|pg_(?:try_)?advisory_\w+|lo_\w+|\w+_to_xml\w*|ts_stat|net\.http\w*|cron\.\w+)\b/i);
    // The search_path is empty: what has no schema is Postgres's own. With one, only the
    // functions of the migrations, which only read, and auth.jwt() are called
    assert.match(statements, /^set\s+local\s+search_path\s*=\s*;/im);
    const called = [...statements.matchAll(/([\w\x22]+\s*\.\s*[\w\x22]+)\s*\(/g)].map((match) => match[1]);
    assert.deepEqual([...new Set(called)].sort(), ['auth.jwt', ...bodies.keys()].sort());
    for (const [name, body] of bodies) {
      assert.doesNotMatch(body, /\b(?:insert|update|delete|merge|truncate|execute|perform|create|alter|drop)\b/i, `${name} must only read`);
    }
    // Every setting lasts as long as the transaction, which stays read-only
    assert.doesNotMatch(statements, /\bset\s+(?!local\b)/i);
    assert.doesNotMatch(statements, /\bread\s+write\b/i);
    assert.doesNotMatch(text, /transaction_read_only/i);
    for (const [call] of text.matchAll(/set_config\(.*\);/g)) assert.match(call, /, true\);$/);
  });

  it('prints nothing the database holds', () => {
    const real = /\b(?:answer|event|listed|unlisted|user_\w+|session_(?!is_open\b)\w+|messages\w*|visible|claims|sqlerrm|message_text|pg_exception_\w+)\b/i;
    // Only words reach `seen`: what is compared is left out, what it is given stays
    const given = [...statements.matchAll(/\bseen\s*:=([^;]*);/gi)].map((match) => match[1]);
    const said = [...statements.matchAll(/\breport\s*:=([^;]*);/gi)].map((match) => match[1]);
    const raised = [...statements.matchAll(/\braise\b([^;]*);/gi)].map((match) => match[1]);
    assert.ok(given.length > 0 && said.length > 0 && raised.length > 0);
    for (const value of given) assert.doesNotMatch(value.replace(/\bwhen\b[\s\S]*?\bthen\b/gi, ''), real);
    for (const value of said) assert.doesNotMatch(value, real);
    // Of the people on the list, only how many there are; and an id, only inside its hash
    const count = /\(select count\(\*\) from public\.allowed_users u where u\.role = r\.name\)/gi;
    assert.equal(said.join(';').match(count)?.length, 1, 'the info line that counts the people of each role');
    assert.doesNotMatch(said.join(';').replace(count, ''), /\b(?:allowed_users|contact_messages|identities|github_id|login)\b/i);
    const compares = statements.slice(0, statements.search(/\blisted\s*:=/)).replace(/sha256\(convert_to\(format\([^()]*\)/gi, '');
    assert.doesNotMatch(compares, /\bgithub_id\b/i);
    assert.doesNotMatch(statements, /\blogin\b/i);
    // The claims of a failure are written in the script
    for (const value of raised) assert.doesNotMatch(value.replace('chk.claims', ''), real);
    assert.match(statements, /^set\s+local\s+client_min_messages\s*=/im);

    // OTHERS alone does not catch an ASSERT that fails nor a cancelled query
    const others = statements.match(/\bwhen\s+others\b[^;]*?\bthen\b/gi)!;
    assert.ok(others.length > 0);
    for (const handler of others) assert.match(handler, /^when others or assert_failure or query_canceled then$/i);

    // A definition may hold a value: the first failure, that of the definitions, shows only what
    // it expected, and no other reads one
    const first = text.search(/\braise\s+exception\b/i);
    assert.doesNotMatch(text.slice(first, text.indexOf(';', first)), /found/i);
    assert.doesNotMatch(text.slice(first), /\bpg_get_(?!userbyid\b)\w+|\bproconfig\b/i);

    // A function is called only once its code is known to be that of the migration
    const compared = text.indexOf('has the code of the migration');
    const call = Math.min(...[...bodies.keys()].map((name) => text.indexOf(`:= ${name}(chk`)).filter((at) => at >= 0), text.indexOf('CASE WHEN private.session_is_open()'));
    assert.ok(first < compared && compared < call);
    assert.match(text.slice(compared, call), /\braise\s+exception\b/i);
  });

  it('knows the code of each function, as its last migration leaves it', () => {
    for (const [name, body] of bodies) {
      const hash = createHash('sha256').update(body).digest('hex');
      assert.ok(text.includes(`'${name.replace('.', '\', \'')}', '${hash}'`), `verify.sql must expect the sha256 ${hash} of ${name}`);
    }
  });

  it('knows the owner and the comments of the migrations by their hash', () => {
    const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
    const rows = [...migrations.matchAll(/insert\s+into\s+public\.allowed_users[^;]*?values\s*\(\s*(\d+)\s*,\s*'\w+'\s*,\s*'(\w+)'\s*\)/gi)];
    assert.equal(rows.length, 1);
    assert.ok(text.includes(`'${sha256(`${rows[0][1]}:${rows[0][2]}`)}'`), 'the owner of the migrations');
    const comments = new Map([...migrations.matchAll(/comment\s+on\s+(?:table|column)\s+(?:public\.)?([\w.]+)\s+is\s+'((?:[^']|'')*)'/gi)]
      .map(([, name, comment]) => [name, comment.replace(/''/g, '\'')]));
    assert.equal(comments.size, migrations.match(/\bcomment\s+on\b/gi)!.length);
    const hash = sha256([...comments.keys()].sort().map((name) => `${name}: ${comments.get(name)}`).join('\n'));
    assert.ok(text.includes(`'${hash}'`), `verify.sql must expect the sha256 ${hash} of the comments`);
  });

  it('names everything the migrations create, and has a check from each of them', () => {
    const created = [
      ...names(/create\s+(?:or\s+replace\s+)?function\s+(?:(?:public|private)\.)?(\w+)/gi),
      ...names(/create\s+schema\s+(?:if\s+not\s+exists\s+)?(\w+)/gi),
      ...names(/create\s+policy\s+(\w+)/gi),
      ...names(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?(\w+)/gi),
      ...names(/create\s+(?:unique\s+)?index\s+(?:if\s+not\s+exists\s+)?(\w+)/gi),
      ...names(/add\s+column\s+(?:if\s+not\s+exists\s+)?(\w+)/gi),
    ];
    // Every CREATE must have been matched by a pattern above; the other name is the added column
    assert.equal(created.length, migrations.match(/\bcreate\b|\badd\s+column\b/gi)!.length);
    for (const name of created) {
      assert.match(text, new RegExp(`\\b${name}\\b`), `verify.sql has no check of ${name}`);
    }
    for (const file of files) {
      const number = file.slice(0, 3);
      assert.match(text, new RegExp(`\\('(?:\\d{3}, )*${number}(?:, \\d{3})*',`), `verify.sql has no check from ${number}`);
    }
  });

  it('expects the refusal the hooks give, which the callback of the login recognises', () => {
    const [, message] = text.match(/'message'\s*,\s*'([^']*)'/)!;
    assert.ok(migrations.includes(`'message', '${message}'`));
    assert.equal(signInFailure({ message }), 'no-access');
  });

  it('keeps the checks of roles, with what they expect', () => {
    // As Postgres reads it: two strings with only a line break between them are one
    const joined = text.replace(/'\s*\n\s*'/g, '').replace(/\s+/g, ' ');
    for (const [name, expected] of [
      ['roles is a table with row-level security on and no policy', 'r, logged, rls on, 0 policies'],
      ['roles has its column, its primary key and the shape of a name, and nothing else', 'name text not null; roles_name_is_one_word CHECK ((name ~ \'\'^[a-z]+$\'\'::text)); roles_pkey PRIMARY KEY (name)'],
      ['nobody else holds anything on roles', 'nobody'],
      ['the roles are those of the migrations', rolesOf(migrations).join(', ')],
      ['allowed_users has its primary key, the key to roles and no other constraint', 'allowed_users_pkey PRIMARY KEY (github_id); allowed_users_role_fkey FOREIGN KEY (role) REFERENCES public.roles(name)'],
    ]) {
      const [before, after] = joined.split(`', '${name}', '${expected}',`);
      assert.ok(after, `verify.sql must have '${name}', '${expected}'`);
      assert.match(before, /\('(?:\d{3}, )*005(?:, \d{3})*$/);
      assert.match(after, /^\s*\(SELECT\b/, `${name}: it must be read from the database`);
    }
  });

  it('keeps the checks of the session, with what they expect', () => {
    const joined = text.replace(/'\s*\n\s*'/g, '').replace(/\s+/g, ' ');
    for (const line of [
      '(\'004, 006\', \'contact_messages_owner_select is the only policy of contact_messages, and asks for the session\', \'contact_messages_owner_select: permissive r to authenticated using SELECTauth.jwt->>\'\'user_role\'\'=\'\'owner\'\'ANDSELECTprivate.session_is_openASsession_is_open check none\', (SELECT',
      '(\'006\', \'session_is_open is the function the migration defines\', \'() returns boolean, sql, stable, definer, search_path=""\', (SELECT',
      '(\'006\', \'session_is_open is executed by authenticated and by nobody else\', \'authenticated\', (SELECT',
      '(\'006\', \'the owner of session_is_open reads auth.sessions whole\', \'true\', (SELECT',
      '(\'006\', \'the public roles hold nothing on the schema private\', \'none\', (SELECT',
      '(\'006\', \'a token with user_role owner whose session has ended reads no message\', \'authenticated\', \'none\', true, session_claims || jsonb_build_object(\'user_role\', \'owner\', \'session_id\', gen_random_uuid()))',
      '(\'006\', \'a token with user_role owner and no session_id reads no message\', \'authenticated\', \'none\', true, session_claims - \'session_id\' || \'{"user_role": "owner"}\')',
    ]) assert.ok(joined.includes(line), `verify.sql must have ${line}`);
  });

  it('holds no real id, name or email', () => {
    const whole = read(new URL('verify.sql', dir));
    const [, id, login] = migrations.match(/values\s*\(\s*(\d+)\s*,\s*'(\w+)'/i)!;
    assert.ok(!whole.includes(id) && !whole.includes(login) && !whole.includes('@'));
    for (const [digits] of whole.matchAll(/\b\d{6,}\b/g)) assert.match(digits, /^9{12}\d{6}$/);
  });
});

// A static check of the text of config.toml; what the database does is proved by verify.sql.
describe('config.toml', () => {
  const config = read(new URL('config.toml', dir));
  const declared = config.replace(/^\s*#.*$/gm, '');
  // Every line has to be a header or a setting written in the one form this file uses: another that
  // TOML allows (a quoted or dotted key, an indented header) stays in `unread`, and fails
  const LINE = /^(?:\[([\w.]+)\]|(\w+) = ("[^"\n]*"|true|false|\d+|\[[^\]]*\]))$/gm;
  const tables = [''];
  const settings: { table: string; key: string; value: string }[] = [];
  for (const [, table, key, value] of declared.matchAll(LINE)) {
    if (table) tables.push(table);
    else settings.push({ table: tables.at(-1)!, key, value });
  }
  const unread = declared.replace(LINE, '').split('\n').filter((line) => line.trim());
  const readSettings = () => {
    assert.deepEqual(unread, [], `config.toml has a line in another form than [table] or key = value (no indent, nothing after the value): write it so, or widen LINE: ${JSON.stringify(unread)}`);
    return settings;
  };
  // The values of a setting in its own table: the CLI does not read it in another one
  const valuesOf = (table: string, key: string) => readSettings()
    .filter((setting) => setting.table === table && setting.key === key)
    .map(({ value }) => value);

  it('holds no literal secret: every secret is read from the environment', () => {
    const secrets = readSettings().filter(({ key }) => /secret|client_id|password|token|key/i.test(key));
    assert.ok(secrets.length >= 2);
    for (const { key, value } of secrets) {
      assert.match(value, /^"env\(SUPABASE_[A-Z0-9_]+\)"$/, `${key} must be env(...)`);
    }
  });

  it('declares GitHub as the only provider and both hooks on public functions', () => {
    // No other table: one may open another way in, and a [remotes.<name>] of the project takes the
    // place of what the rest of the file says. The first, with no name, is what comes before any table
    assert.deepEqual(tables, [
      '',
      'auth',
      'auth.email',
      'auth.external.github',
      'auth.hook.before_user_created',
      'auth.hook.custom_access_token',
    ], `a new table of config.toml needs its line here, once it is sure that it opens no other way to sign in. It has: ${tables.slice(1).join(', ')}`);
    assert.deepEqual(valuesOf('auth.email', 'enabled'), ['false']);
    const github = 'auth.external.github';
    assert.deepEqual(valuesOf(github, 'enabled'), ['true']);
    assert.deepEqual(valuesOf(github, 'client_id'), ['"env(SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID)"']);
    assert.deepEqual(valuesOf(github, 'secret'), ['"env(SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET)"']);
    for (const hook of ['before_user_created', 'custom_access_token']) {
      assert.deepEqual(valuesOf(`auth.hook.${hook}`, 'enabled'), ['true']);
      assert.deepEqual(valuesOf(`auth.hook.${hook}`, 'uri'), [`"pg-functions://postgres/public/${hook}_hook"`]);
    }
  });

  it('points the hooks at functions that exist in the migrations', () => {
    const all = [...sql.values()].join('\n');
    const hooks = [...declared.matchAll(/pg-functions:\/\/postgres\/public\/(\w+)/g)];
    assert.equal(hooks.length, 2);
    for (const [, name] of hooks) {
      assert.match(all, new RegExp(`function\\s+public\\.${name}\\(`, 'i'));
    }
  });

  it('has hooks that refuse with a message the callback of the login recognises', () => {
    // By name, so that a later migration that replaces a function is the one that counts
    const bodies = new Map([...[...sql.values()].map(code).join('\n')
      .matchAll(/create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)[\s\S]*?(\$\w*\$)([\s\S]*?)\2/gi)]
      .map(([, name, , body]) => [name, body]));
    const hooks = [...declared.matchAll(/pg-functions:\/\/postgres\/public\/(\w+)/g)];
    assert.equal(hooks.length, 2);
    for (const [, name] of hooks) {
      const body = bodies.get(name);
      assert.ok(body, `the body of ${name} was not found`);
      // The error it answers with, in SQL or in a JSON literal, or one it raises (RAISE alone too)
      const refusals = body
        .match(/'error'|"error"|\braise\b(?!\s+(?:debug|log|info|notice|warning)\b)/gi) ?? [];
      const messages = [...body.matchAll(/'message'\s*,\s*'((?:[^']|'')*)'/g)];
      assert.ok(refusals.length > 0, `${name} refuses nobody`);
      assert.equal(messages.length, refusals.length, `a refusal of ${name} has no literal message`);
      for (const [, message] of messages) {
        assert.equal(signInFailure({ message }), 'no-access', `${name}: ${message}`);
      }
    }
  });

  it('returns to the callback of moilolon.com and nowhere else', () => {
    assert.deepEqual(valuesOf('auth', 'site_url'), ['"https://moilolon.com"']);
    const urls = valuesOf('auth', 'additional_redirect_urls');
    // Whole lines, so that an address in single quotes, or two in one line, are seen too
    assert.deepEqual(
      urls.map((list) => list.slice(1, -1).trim().split(/\s*\n\s*/)),
      [['"https://moilolon.com/auth/callback",']],
    );
  });

  it('allows no anonymous sign-ins and no manual linking', () => {
    assert.deepEqual(valuesOf('auth', 'enable_anonymous_sign_ins'), ['false']);
    assert.deepEqual(valuesOf('auth', 'enable_manual_linking'), ['false']);
  });

  it('makes an access token last ten minutes', () => {
    assert.deepEqual(valuesOf('auth', 'jwt_expiry'), ['600']);
  });
});

describe('.env.example', () => {
  it('names the two variables of config.toml and gives no value', () => {
    const lines = read(new URL('.env.example', dir)).split('\n').filter((line) => line && !line.startsWith('#'));
    assert.deepEqual(lines, [
      'SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID=',
      'SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET=',
    ]);
  });
});
