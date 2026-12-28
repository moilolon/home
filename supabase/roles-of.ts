// Shared by the tests that need the roles: there is one reading of the migrations, and not two.
import assert from 'node:assert/strict';

/**
 * The roles a SQL text adds, in alphabetical order, also one that it removes later. A comment adds
 * none. One added in another way fails here, and is not left out.
 */
export function rolesOf(sql: string) {
  const text = sql.replace(/--.*$/gm, '');
  const inserts = [...text.matchAll(/insert\s+into\s+public\.roles\s*\(name\)\s*values\s*((?:\(\s*'[a-z]+'\s*\)[\s,]*)+);/gi)];
  assert.equal(inserts.length, text.match(/\binto\s+(?:public\.)?roles\b/gi)?.length, 'a role is added with INSERT INTO public.roles (name) VALUES (…);');
  return inserts.flatMap(([, values]) => [...values.matchAll(/'([a-z]+)'/g)].map(([, name]) => name)).sort();
}
