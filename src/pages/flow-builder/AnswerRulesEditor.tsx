import { useId } from 'react'
import { validAnswerRules, type AnswerRule, type AnswerRules } from '../../../functions/booking-automation.js'
import { formatDisplayMessage, translateText, useUILanguage } from '../../i18n/display'
import './answerRules.css'

export type AnswerQuestion = { id: string; label: string; type?: string; options?: string[] }

/** Questions a rule can check: everything on the booking form except the name, contact details and text blocks. */
export const ruleQuestions = (questions: (AnswerQuestion & { active?: boolean })[]): AnswerQuestion[] =>
  questions.filter(q => q.active !== false && q.type !== 'text-block' && q.label.trim() && !['name', 'email', 'whatsapp'].includes(q.id))

const OPS: [AnswerRule['op'], string][] = [
  ['gte', 'is at least'], ['lte', 'is at most'], ['gt', 'is more than'], ['lt', 'is less than'],
  ['equals', 'is exactly'], ['not_equals', 'is not'], ['contains', 'contains'], ['in', 'is one of'], ['is_set', 'is answered'],
]
const CHOICE_OPS: AnswerRule['op'][] = ['equals', 'not_equals', 'in', 'is_set']

export const newAnswerRule = (q?: AnswerQuestion): AnswerRule =>
  ({ questionId: q?.id ?? '', label: q?.label ?? '', op: q?.options?.length ? 'equals' : q?.type === 'number' ? 'gte' : 'is_set' })

export function answerRulesError(rules: AnswerRules | undefined): string | null {
  if (!rules?.questions?.length) return 'Add at least one question condition.'
  return validAnswerRules(rules) ? null : 'Complete every question condition: choose the question and enter its value.'
}

/** "Budget is at least 5000": conditions on booking form answers, and how many of them must match. */
export function AnswerRulesEditor({ rules, questions, onChange }: { rules: AnswerRules; questions: AnswerQuestion[]; onChange: (rules: AnswerRules) => void }) {
  useUILanguage()
  const id = useId()
  const total = rules.questions.length
  const save = (next: AnswerRule[]) => onChange({
    ...rules, questions: next,
    ...(rules.match === 'at_least' ? { count: Math.max(1, Math.min(rules.count ?? 1, next.length)) } : {}),
  })
  const replace = (i: number, rule: AnswerRule) => save(rules.questions.map((q, j) => j === i ? rule : q))
  const error = answerRulesError(rules)
  return (
    <div className="ar-editor">
      {rules.questions.map((rule, i) => {
        const question = questions.find(q => q.id === rule.questionId)
        const options = question?.options?.filter(Boolean) ?? []
        const pick = (questionId: string) => replace(i, { ...newAnswerRule(questions.find(q => q.id === questionId)), required: rule.required })
        const setOp = (op: AnswerRule['op']) => {
          const { value, values, ...rest } = rule
          replace(i, { ...rest, op, ...(op === 'in' ? { values: values ?? (value ? [value] : []) } : op === 'is_set' ? {} : { value: value ?? values?.[0] ?? '' }) })
        }
        return (
          <div key={i} className="ar-rule">
            <select aria-label={translateText('Question')} value={rule.questionId} onChange={e => pick(e.target.value)}>
              <option value="">{translateText('Choose a question')}</option>
              {rule.questionId && !question && <option value={rule.questionId}>{rule.label} — {translateText('no longer on the form')}</option>}
              {questions.map(q => <option key={q.id} value={q.id}>{q.label}</option>)}
            </select>
            <div className="ar-line">
              <select aria-label={translateText('Operator')} value={rule.op} onChange={e => setOp(e.target.value as AnswerRule['op'])}>
                {OPS.filter(([op]) => !options.length || CHOICE_OPS.includes(op)).map(([op, label]) => <option key={op} value={op}>{translateText(label)}</option>)}
              </select>
              {rule.op !== 'in' && rule.op !== 'is_set' && (options.length
                ? <select aria-label={translateText('Value')} value={String(rule.value ?? '')} onChange={e => replace(i, { ...rule, value: e.target.value })}>
                    <option value="">{translateText('Choose an answer')}</option>
                    {options.map(o => <option key={o} value={o}>{o}</option>)}
                  </select>
                : <input aria-label={translateText('Value')} dir="auto" inputMode={['gte', 'lte', 'gt', 'lt'].includes(rule.op) ? 'decimal' : undefined} value={String(rule.value ?? '')} onChange={e => replace(i, { ...rule, value: e.target.value })} />)}
              {rule.op === 'in' && !options.length && <input aria-label={translateText('Answers, comma separated')} placeholder={translateText('Answers, comma separated')} dir="auto"
                defaultValue={(rule.values ?? []).join(', ')} onChange={e => replace(i, { ...rule, values: e.target.value.split(/[,،]/).map(v => v.trim()).filter(Boolean) })} />}
            </div>
            {rule.op === 'in' && options.length > 0 && <div className="ar-options">{options.map(o => (
              <label key={o} className="ar-check"><input type="checkbox" checked={rule.values?.includes(o) ?? false}
                onChange={e => replace(i, { ...rule, values: e.target.checked ? [...(rule.values ?? []), o] : (rule.values ?? []).filter(v => v !== o) })} /><bdi>{o}</bdi></label>
            ))}</div>}
            <div className="ar-foot">
              <label className="ar-check"><input type="checkbox" checked={rule.required ?? false} onChange={e => replace(i, { ...rule, required: e.target.checked })} />{translateText('Must match, whatever the count')}</label>
              <button type="button" onClick={() => save(rules.questions.filter((_, j) => j !== i))}>{translateText('Remove')}</button>
            </div>
          </div>
        )
      })}
      <button type="button" className="ar-add" disabled={!questions.length || total >= 20}
        onClick={() => save([...rules.questions, newAnswerRule(questions.find(q => !rules.questions.some(r => r.questionId === q.id)) ?? questions[0])])}>+ {translateText('Add question condition')}</button>
      {!questions.length && <small className="ar-hint">{translateText('Add questions to the booking form first.')}</small>}
      {total > 1 && (
        <div className="ar-line">
          <label htmlFor={`${id}-m`}>{translateText('Passes when')}</label>
          <select id={`${id}-m`} value={rules.match} onChange={e => {
            const match = e.target.value as AnswerRules['match']
            onChange({ questions: rules.questions, match, ...(match === 'at_least' ? { count: Math.min(rules.count ?? 2, total) } : {}) })
          }}>
            <option value="all">{translateText('All conditions match')}</option>
            <option value="any">{translateText('Any condition matches')}</option>
            <option value="at_least">{translateText('A number of conditions match')}</option>
          </select>
          {rules.match === 'at_least' && <input type="number" min={1} max={total} aria-label={translateText('How many must match')} title={formatDisplayMessage('Out of {{0}}', total)} value={rules.count ?? 1}
            onChange={e => onChange({ ...rules, count: Math.max(1, Math.min(total, Math.floor(Number(e.target.value)) || 1)) })} />}
        </div>
      )}
      {total > 0 && error && <small className="ar-error" role="alert">{translateText(error)}</small>}
    </div>
  )
}
