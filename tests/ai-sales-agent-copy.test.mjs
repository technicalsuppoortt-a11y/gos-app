// Every text of the AI Sales Agent has a Dutch and a German version, with the same {values} in it.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const folder = new URL('../src/pages/ai-sales-agent/', import.meta.url);
const arabic = /[\u0600-\u06ff]/;
const literal = node => (node && ts.isStringLiteralLike(node) ? node.text : null);

/** The English half of each English and Arabic pair, whether it is passed to t() or kept in a table. */
async function texts() {
  const found = new Map();
  for (const name of (await readdir(folder)).filter(file => /\.tsx?$/.test(file))) {
    const visit = node => {
      const parts = ts.isCallExpression(node) ? node.arguments : ts.isArrayLiteralExpression(node) ? node.elements : ts.isObjectLiteralExpression(node) ? node.properties.filter(ts.isPropertyAssignment).map(property => property.initializer) : [];
      for (let at = 0; at + 1 < parts.length; at++) {
        const [en, ar] = [literal(parts[at]), literal(parts[at + 1])];
        if (en && ar && !arabic.test(en) && arabic.test(ar)) found.set(en, { ar, name });
      }
      ts.forEachChild(node, visit);
    };
    visit(ts.createSourceFile(name, await readFile(new URL(name, folder), 'utf8'), ts.ScriptTarget.Latest, true, name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  }
  return found;
}
const values = text => (text.match(/\{\w+\}/g) ?? []).sort();

test('Dutch and German cover every text, and keep nothing that is no longer used', async () => {
  const found = await texts();
  assert.ok(found.size > 400, `only ${found.size} texts were found`);
  for (const language of ['nl', 'de']) {
    const words = JSON.parse(await readFile(new URL(`locales/${language}.json`, folder), 'utf8'));
    assert.deepEqual([...found.keys()].filter(en => !words[en]), [], `${language} is missing these`);
    assert.deepEqual(Object.keys(words).filter(en => !found.has(en)), [], `${language} keeps these for nothing`);
    for (const [en, text] of Object.entries(words)) assert.deepEqual(values(text), values(en), `${language}: ${en}`);
  }
});

test('the Arabic keeps the same values as the English', async () => {
  for (const [en, { ar, name }] of await texts()) assert.deepEqual(values(ar), values(en), `${name}: ${en}`);
});
