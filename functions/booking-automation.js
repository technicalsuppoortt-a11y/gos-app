const numeric = ['gte', 'lte', 'gt', 'lt'];
const text = value => typeof value === 'string' ? value.trim() :
  typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
const digits = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';

function number(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const raw = text(value).replace(/[٠-٩۰-۹]/gu, d => String(digits.indexOf(d) % 10)).replace('٫', '.');
  if (!/^[+-]?(?:(?:\d+|\d{1,3}(?:[,٬، \u00a0\u202f]\d{3})+)(?:\.\d*)?|\.\d+)$/.test(raw)) return null;
  const amount = Number(raw.replace(/[,٬، \u00a0\u202f]/g, ''));
  return Number.isFinite(amount) ? amount : null;
}

export function validAnswerRules(rules) {
  const questions = rules?.questions;
  if (!Array.isArray(questions) || !questions.length || questions.length > 20 ||
      !['all', 'any', 'at_least'].includes(rules.match)) return false;
  if (rules.match === 'at_least' && (!Number.isInteger(rules.count) || rules.count < 1 || rules.count > questions.length)) return false;
  return questions.every(q => {
    if (typeof q?.questionId !== 'string' || !q.questionId.trim() || typeof q.label !== 'string' || !q.label.trim() ||
        (q.required !== undefined && typeof q.required !== 'boolean')) return false;
    if (numeric.includes(q.op)) return number(q.value) !== null;
    if (q.op === 'is_set') return true;
    if (q.op === 'in') return Array.isArray(q.values) && q.values.length > 0 && q.values.every(v => text(v));
    return ['equals', 'not_equals', 'contains'].includes(q.op) && !!text(q.value);
  });
}

function matches(q, raw) {
  const answer = text(raw).toLowerCase();
  if (!answer) return false;
  const expected = text(q.value).toLowerCase();
  switch (q.op) {
    case 'is_set': return true;
    case 'equals': return answer === expected;
    case 'not_equals': return answer !== expected;
    case 'contains': return answer.includes(expected);
    case 'in': return q.values.some(v => text(v).toLowerCase() === answer);
  }
  const a = number(raw), b = number(q.value);
  if (a === null || b === null) return false;
  return { gte: a >= b, lte: a <= b, gt: a > b, lt: a < b }[q.op];
}

export function evaluateAnswerRules(rules, booking) {
  if (!validAnswerRules(rules)) return { passed: false, matched: 0, total: 0 };
  const answers = new Map(Object.entries(booking?.customAnswers ?? {}));
  if (Array.isArray(booking?.qualificationResponses)) {
    for (const item of booking.qualificationResponses) if (item?.id) answers.set(item.id, item.answer);
  }
  const total = rules.questions.length;
  let matched = 0, requiredPassed = true;
  for (const q of rules.questions) {
    if (matches(q, answers.get(q.questionId))) matched++;
    else if (q.required) requiredPassed = false;
  }
  const threshold = rules.match === 'all' ? total : rules.match === 'any' ? 1 : rules.count;
  return { passed: requiredPassed && matched >= threshold, matched, total };
}

// Published documents can contain snapshots nested inside booking widgets.
export function stripCalendarAutomation(value) {
  if (Array.isArray(value)) return value.map(stripCalendarAutomation);
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return value;
  const result = { ...value };
  for (const [key, child] of Object.entries(value)) {
    if (key === 'automation' && child && typeof child === 'object' &&
        ('rules' in child || 'onPass' in child || 'onFail' in child || 'duration' in value || 'availability' in value)) {
      delete result[key];
    } else if (key === 'gosNestedArrayV1' && typeof child === 'string' && child.includes('automation')) {
      try { result[key] = JSON.stringify(stripCalendarAutomation(JSON.parse(child))); } catch { /* Leave malformed legacy data alone. */ }
    } else result[key] = stripCalendarAutomation(child);
  }
  return result;
}
