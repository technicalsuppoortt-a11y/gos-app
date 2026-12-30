import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { evaluateAnswerRules, validAnswerRules, stripCalendarAutomation } from '../booking-automation.js';

const cases = JSON.parse(readFileSync(new URL('./answer-rules.json', import.meta.url), 'utf8'));
for (const { name, rules, booking, valid, expected } of cases) {
  test(name, () => {
    assert.equal(validAnswerRules(rules), valid);
    assert.deepEqual(evaluateAnswerRules(rules, booking), expected);
  });
}

test('question cap', () => {
  const rules = { match: 'all', questions: Array(20).fill(cases[0].rules.questions[0]) };
  assert.ok(validAnswerRules(rules));
  rules.questions.push(rules.questions[0]);
  assert.equal(validAnswerRules(rules), false);
});

test('published snapshots omit calendar rules, including encoded nested columns', () => {
  const calendar = { slug: 'test', automation: { enabled: true, rules: cases[0].rules } };
  const asset = { calendar, children: [{ gosNestedArrayV1: JSON.stringify([calendar]) }], automation: { title: 'Heading' } };
  const clean = stripCalendarAutomation(asset);
  assert.deepEqual(clean.calendar, { slug: 'test' });
  assert.deepEqual(JSON.parse(clean.children[0].gosNestedArrayV1), [clean.calendar]);
  assert.equal(clean.automation.title, 'Heading');
  assert.ok(asset.calendar.automation);
});
