import { useEffect, useState } from 'react';
import { translateText, useUILanguage } from '../../i18n/display';
import { AnswerRulesEditor, answerRulesError, ruleQuestions } from '../flow-builder/AnswerRulesEditor';
import { api } from '../flow-builder/api';
import type { FlowListItem } from '../flow-builder/api';
import { BookingSelect } from './BookingSelect';
import { Toggle } from './EditorControls';
import type { CalendarAutomation } from '../../../functions/booking-automation.js';
import type { BookingPage } from './model';

const TIMEZONE_CODES: Record<string, string> = {
  'Africa/Cairo': '20', 'Asia/Riyadh': '966', 'Asia/Dubai': '971', 'Asia/Kuwait': '965', 'Asia/Qatar': '974', 'Asia/Bahrain': '973', 'Asia/Muscat': '968',
  'Asia/Amman': '962', 'Asia/Beirut': '961', 'Asia/Baghdad': '964', 'Africa/Casablanca': '212', 'Africa/Algiers': '213', 'Africa/Tunis': '216', 'Africa/Tripoli': '218',
  'Europe/Amsterdam': '31', 'Europe/Brussels': '32', 'Europe/Berlin': '49', 'Europe/Vienna': '43', 'Europe/Zurich': '41', 'Europe/London': '44', 'Europe/Paris': '33',
  'Europe/Madrid': '34', 'Europe/Rome': '39', 'Europe/Istanbul': '90', 'America/New_York': '1', 'America/Chicago': '1', 'America/Denver': '1', 'America/Los_Angeles': '1', 'America/Toronto': '1',
};

const blankAutomation = (): CalendarAutomation => ({
  enabled: true,
  rules: { match: 'all', questions: [] },
  onPass: { flowId: null },
  onFail: { booking: 'pending', flowId: null },
});

export const validCountryCode = (code: string | undefined) => !code || /^[1-9]\d{0,2}$/.test(code);

/** Why the step cannot be saved yet, or null. A step that is off is never checked. */
export function calendarAutomationError(page: BookingPage): string | null {
  const automation = page.automation;
  if (!automation?.enabled) return null;
  const error = answerRulesError(automation.rules);
  if (error) return error;
  const available = new Set(ruleQuestions(page.questions).map(q => q.id));
  return automation.rules.questions.every(q => available.has(q.questionId)) ? null : 'An automation condition uses a question that is no longer on the booking form.';
}

/** Calendar step: check the booking answers, then confirm or hold the booking and start an automation. */
export function EditorAutomation({ page, change }: { page: BookingPage; change: (patch: Partial<BookingPage>) => void }) {
  useUILanguage();
  const [flows, setFlows] = useState<FlowListItem[] | null>(null);
  const [error, setError] = useState('');
  const step = page.automation;
  const enabled = step?.enabled === true;
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    api.list().then(list => active && setFlows(list)).catch(() => active && setError('Could not load your automations.'));
    return () => { active = false; };
  }, [enabled]);

  const patch = (next: Partial<CalendarAutomation>) => change({ automation: { ...(step ?? blankAutomation()), ...next } });
  const flowSelect = (label: string, value: string | null, onChange: (id: string | null) => void) => {
    const chosen = flows?.find(f => f.id === value);
    return (
      <>
        <label>
          {translateText(label)}
          <BookingSelect aria-label={translateText(label)} value={value ?? ''} onChange={e => onChange(e.target.value || null)}>
            <option value="">{translateText('No automation')}</option>
            {value && !chosen && <option value={value}>{translateText(flows ? 'Deleted automation' : 'Loading…')}</option>}
            {flows?.map(f => <option key={f.id} value={f.id} translate="no">{f.name}</option>)}
          </BookingSelect>
        </label>
        {chosen && chosen.status !== 'live' && <p className="bk-muted" role="status">{translateText('This automation is not published yet, so it will not run.')}</p>}
        {value && flows && !chosen && <p className="bk-muted" role="alert">{translateText('This automation was deleted. Choose another one.')}</p>}
      </>
    );
  };

  return (
    <section className="bk-card bk-form bk-section-form">
      <Toggle
        label="Check the answers and run an automation"
        checked={enabled}
        change={on => {
          patch({ enabled: on });
          const code = TIMEZONE_CODES[page.hostTimezone];
          if (on && !page.defaultCountryCode && code) change({ defaultCountryCode: code });
        }}
      />
      <p className="bk-muted">{translateText('For example: run a confirmation automation only when the budget is high enough, or when a number of questions match.')}</p>
      {enabled && step && (
        <>
          <h3>{translateText('Question conditions')}</h3>
          <AnswerRulesEditor rules={step.rules} questions={ruleQuestions(page.questions)} onChange={rules => patch({ rules })} />

          <h3>{translateText('When the answers match')}</h3>
          <p className="bk-muted">{translateText(page.requireApproval || !page.free
            ? 'The booking stays pending, because this calendar needs approval or payment. The confirmation is sent after that.'
            : 'The appointment is confirmed, then this automation starts.')}</p>
          {flowSelect('Automation to run', step.onPass.flowId, flowId => patch({ onPass: { flowId } }))}

          <h3>{translateText('When the answers don’t match')}</h3>
          <label>
            {translateText('The booking')}
            <BookingSelect aria-label={translateText('The booking')} value={step.onFail.booking} onChange={e => patch({ onFail: { ...step.onFail, booking: e.target.value as 'block' | 'pending' } })}>
              <option value="pending">{translateText('Keep it pending for my team to review')}</option>
              <option value="block">{translateText('Don’t accept the booking')}</option>
            </BookingSelect>
          </label>
          {flowSelect('Automation to run instead (optional)', step.onFail.flowId, flowId => patch({ onFail: { ...step.onFail, flowId } }))}

          <h3>{translateText('Customer phone numbers')}</h3>
          <label>
            {translateText('Default country code')}
            <input inputMode="numeric" maxLength={4} dir="ltr" placeholder="20" value={page.defaultCountryCode ?? ''} onChange={e => change({ defaultCountryCode: e.target.value.replace(/\D/g, '') || undefined })} />
          </label>
          <p className="bk-muted">{translateText('Used when a customer types a local number, so WhatsApp messages reach the right number.')}</p>
          {error && <p className="bk-muted" role="alert">{translateText(error)}</p>}
        </>
      )}
    </section>
  );
}
