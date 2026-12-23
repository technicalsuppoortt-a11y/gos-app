import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/pages/ads/scheduleTime.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.ESNext } }).outputText;
const { toLocalInput, fromLocalInput } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

const zones = ['UTC', 'Africa/Cairo', 'Europe/Istanbul', 'America/New_York', 'Asia/Kolkata'];

test('a saved ads draft opens with the times that were typed, in every time zone', () => {
  const before = process.env.TZ;
  try {
    for (const zone of zones) {
      process.env.TZ = zone;
      // Winter, summer time and the hours around midnight.
      for (const typed of ['2026-12-28T10:00', '2027-07-05T22:30', '2027-01-01T00:15', '2027-06-30T23:45']) {
        let value = typed;
        for (let save = 0; save < 3; save++) value = toLocalInput(fromLocalInput(value));
        assert.equal(value, typed, zone);
      }
    }
    process.env.TZ = 'Africa/Cairo';
    assert.equal(toLocalInput('2026-12-28T08:00:00.000Z'), '2026-12-28T10:00');
  } finally {
    if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  }
});

test('a missing or broken time leaves the field empty', () => {
  assert.equal(toLocalInput(undefined), '');
  assert.equal(toLocalInput(''), '');
  assert.equal(toLocalInput('not a date'), '');
});
