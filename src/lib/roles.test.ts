// The code of home names no role, so that a new one needs no change in it.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import ts from 'typescript';
import { rolesOf } from '../../supabase/roles-of.ts';

describe('the roles of the migrations', () => {
  const shapes: [string, string][] = [
    ['with a line break before VALUES', 'INSERT INTO public.roles (name)\nVALUES (\'family\');'],
    ['with no space before (name)', 'INSERT INTO public.roles(name) VALUES (\'family\');'],
    ['indented', '  INSERT INTO public.roles (name) VALUES (\'family\');'],
  ];
  for (const [name, sql] of shapes) {
    it(`are read from an INSERT ${name}`, () => {
      assert.deepEqual(rolesOf(sql), ['family']);
    });
  }

  it('are read from a list on several lines, in alphabetical order', () => {
    const sql = 'INSERT INTO public.roles (name) VALUES\n  (\'friend\'),\n  (\'family\');';
    assert.deepEqual(rolesOf(sql), ['family', 'friend']);
  });

  const good = 'INSERT INTO public.roles (name) VALUES (\'family\');';

  it('are not read from a comment', () => {
    assert.deepEqual(rolesOf(`-- INSERT INTO public.roles (name) VALUES ('friend');\n${good}`), ['family']);
  });

  it('are as many as the INSERTs into the table: one written in another way fails', () => {
    for (const sql of [
      'INSERT INTO roles (name) VALUES (\'friend\');',
      'INSERT INTO public.roles VALUES (\'friend\');',
      'INSERT INTO public.roles (name) SELECT \'friend\';',
    ]) {
      assert.throws(() => rolesOf(`${good}\n${sql}`), /a role is added with INSERT INTO/, sql);
    }
  });

  it('are read, and counted, with the table or its schema in double quotes', () => {
    for (const table of ['public."roles"', '"public"."roles"', '"public".roles']) {
      assert.deepEqual(rolesOf(`INSERT INTO ${table} (name) VALUES ('family');`), ['family'], table);
      assert.throws(() => rolesOf(`${good}\nINSERT INTO ${table} VALUES ('friend');`), /a role is added with INSERT INTO/, table);
    }
  });

  it('are one word in lowercase: another name fails, and the failure says it and its file', () => {
    for (const name of ['Friend', 'friend2', 'best-friend', 'best friend', 'niña', 'friend\'\'s', '']) {
      const sql = `INSERT INTO public.roles (name) VALUES ('family'), ('${name}');`;
      assert.throws(() => rolesOf(sql, '006_add_roles.sql'), (error: Error) => error.message.startsWith(`006_add_roles.sql: '${name}' is not a role`), name);
    }
  });
});

describe('the code of home', () => {
  const root = new URL('../../', import.meta.url);
  const read = (file: string) => readFileSync(new URL(file, root), 'utf8');
  const list = (folder: string) => readdirSync(new URL(folder, root), { recursive: true })
    .map((file) => `${folder}${String(file).replaceAll('\\', '/')}`);

  // Those the migrations add, also one removed later
  const roles = list('supabase/migrations/').flatMap((file) => rolesOf(read(file), file));

  // The name of a property where an object is written, read or taken apart, of a method or of a
  // member of an enum
  const isKey = (node: ts.Node): node is ts.Identifier => {
    if (!ts.isIdentifier(node)) return false;
    const { parent } = node;
    // In `{ owner: mine }` the key is the first; `[owner]` and `{ ...owner }` have none
    if (ts.isBindingElement(parent)) {
      return ts.isObjectBindingPattern(parent.parent) && !parent.dotDotDotToken
        && (parent.propertyName ?? parent.name) === node;
    }
    return (ts.isPropertyAssignment(parent) || ts.isShorthandPropertyAssignment(parent)
      || ts.isPropertyAccessExpression(parent) || ts.isMethodDeclaration(parent)
      || ts.isEnumMember(parent)) && parent.name === node;
  };

  // Where a source names a role: in a text that is only that, in a regular expression, or as a key
  // (isKey). A comment, or a variable of that name, is no comparison. Not seen: a name built from
  // pieces, one inside a longer text or in the text of a JSX element, any other name (a class
  // field, an accessor, a JSX attribute, a member of a type), and what is in CSS and SVG.
  function rolesIn(file: string, source: string) {
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const found: string[] = [];
    const visit = (node: ts.Node) => {
      const words = ts.isStringLiteralLike(node) || isKey(node)
        ? [node.text.trim().toLowerCase()]
        : ts.isRegularExpressionLiteral(node) ? node.text.toLowerCase().split(/[^a-z]+/) : [];
      if (words.some((word) => roles.includes(word))) {
        const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree));
        found.push(`${file}:${line + 1} ${node.getText(tree)}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(tree);
    return found;
  }

  it('names no role, in src/ and public/', () => {
    const files = [...list('src/'), ...list('public/')]
      .filter((file) => /\.[cm]?[jt]sx?$/.test(file) && !/\.test\.[cm]?[jt]sx?$/.test(file));
    // Nothing would be found either in files that are not read
    for (const file of ['src/app/api/session/route.ts', 'src/lib/session-response.ts', 'src/app/page.tsx', 'public/nav.js']) {
      assert.ok(files.includes(file), file);
    }
    const found = files.flatMap((file) => rolesIn(file, read(file)));
    assert.deepEqual(found, [], `home names a role of the migrations; if it is only a word that is written the same, leave that place out here:\n${found.join('\n')}`);
  });

  it('would be caught naming one in any of these ways', () => {
    assert.ok(roles.includes('owner'), 'the roles of the migrations are not read');
    const named = [
      'role === "owner"',
      'role === " owner "',
      '`owner`',
      '["admin", \'Owner\']',
      '/^(owner|admin)$/',
      '/^OWNER$/i',
      'rank.owner',
      '({ owner: 1 })',
      '({ owner })',
      '({ owner() {} })',
      'const { owner } = rank',
      'const { owner: mine } = rank',
      'enum Role { owner }',
    ];
    for (const source of named) assert.equal(rolesIn('a.ts', source).length, 1, source);
    assert.equal(rolesIn('a.tsx', '<Panel role="owner" />').length, 1);
    for (const source of [
      '// "owner"',
      'owner.focus()',
      '"the owner of it"',
      'role === other',
      'const { mine: owner } = rank',
      'const { ...owner } = rank',
      'const [owner] = list',
    ]) {
      assert.deepEqual(rolesIn('a.ts', source), [], source);
    }
  });
});
