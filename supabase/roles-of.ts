// Shared by the tests that need the roles: there is one reading of the migrations, and not two.
import assert from 'node:assert/strict';

/**
 * The roles a SQL text adds, in alphabetical order, also one that it removes later. A comment adds
 * none. One added in another way, or with a name the table does not take, fails here, and is not
 * left out; `file` is where the failure says it is.
 */
export function rolesOf(sql: string, file = 'the migrations') {
  const text = sql.replace(/--.*$/gm, '');
  const inserts = [...text.matchAll(/insert\s+into\s+(?:public|"public")\s*\.\s*(?:roles|"roles")\s*\(name\)\s*values\s*((?:\(\s*'(?:[^']|'')*'\s*\)[\s,]*)+);/gi)];
  const names = inserts.flatMap(([, values]) => [...values.matchAll(/'((?:[^']|'')*)'/g)].map(([, name]) => name));
  // The names roles_name_is_one_word takes (005)
  for (const name of names) assert.match(name, /^[a-z]+$/, `${file}: '${name}' is not a role: it is one word in lowercase, a to z`);
  const all = text.match(/\binto\s+(?:(?:public|"public")\s*\.\s*)?(?:roles\b|"roles")/gi) ?? [];
  assert.equal(inserts.length, all.length, `${file}: a role is added with INSERT INTO public.roles (name) VALUES (…);`);
  return names.sort();
}
