// Every 3D picture that the AI Sales pages name is there, is small, and has the licence beside it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import test from 'node:test';

const page = name => readFileSync(new URL(`../src/pages/ai-sales-agent/${name}`, import.meta.url), 'utf8'), picture = name => new URL(`../src/assets/sales-icons/${name}`, import.meta.url);
const words = text => [...text.matchAll(/'([a-z]+)'/g)].map(([, word]) => word), typeOf = (file, name) => words(page(file).match(new RegExp(`export type ${name} = ([^;]+);`))[1]);

test('every name has its picture', () => {
  const names = [...typeOf('Icon3D.tsx', 'IconName'), ...typeOf('desk.ts', 'ItemKind'), ...typeOf('templates.ts', 'SetKey')];
  assert.ok(names.length > 30);
  for (const name of names) { assert.ok(existsSync(picture(`${name}.webp`)), name); assert.ok(statSync(picture(`${name}.webp`)).size < 20_000, `${name} is small`); }
  assert.match(readFileSync(picture('LICENSE.txt'), 'utf8'), /Copyright \(c\) Microsoft Corporation/);
});
