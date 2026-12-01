import { useRef, useState } from 'react';
import { AlertCircle, Coins, LoaderCircle, Sparkles } from 'lucide-react';
import { backendError } from '../backend/firebase';
import { BUILDER_CREDIT_COSTS } from '../backend/aiBuilders';
import { useCredits } from '../backend/credits';
import { translateText, useUILanguage } from '../i18n/display';
import { Modal } from './settings/kit';
import './ai-generator-modal.css';

const QUICK_FORM_IDEAS: { en: string; ar: string }[] = [
  {
    en: 'Consultation booking intake with name, email, WhatsApp, budget & goals',
    ar: 'نموذج طلب استشارة يشمل الاسم، البريد، رقم الواتساب، الميزانية وأهم الأهداف',
  },
  {
    en: 'Client quote request with project type, timeline & contact details',
    ar: 'نموذج طلب عرض سعر يشمل نوع المشروع، الجدول الزمني وبيانات التواصل',
  },
  {
    en: 'Customer feedback & satisfaction survey with rating options',
    ar: 'استبيان تقييم رضا العملاء مع خيارات التقييم والملاحظات',
  },
];

export function BuilderBriefDialog({
  title,
  placeholder,
  close,
  generate,
  creditCost = BUILDER_CREDIT_COSTS.form,
}: {
  title: string;
  placeholder: string;
  close: () => void;
  generate: (brief: string) => Promise<void>;
  creditCost?: number;
}) {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const credits = useCredits();
  const lowCredits = credits !== null && credits < creditCost;

  const [brief, setBrief] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const dismiss = () => {
    if (!lock.current) close();
  };

  return (
    <Modal title={translateText(title)} close={dismiss}>
      <div className="aw-modal-body aw-ai-generator gos-ai-modal" dir={ar ? 'rtl' : 'ltr'}>
        <div className="gos-ai-hero">
          <div className="gos-ai-hero-main">
            <span className="gos-ai-hero-icon" aria-hidden="true">
              <Sparkles size={18} />
            </span>
            <div className="gos-ai-hero-copy">
              <strong>
                {ar ? 'مُنشئ النماذج الذكي بالذكاء الاصطناعي' : translateText('AI Form Builder')}
              </strong>
              <p>
                {ar
                  ? 'صف هدف النموذج والحقول المطلوبة ليتم إنشاؤه جاهزاً للتخصيص والربط مع CRM.'
                  : translateText('Describe your form goal and fields to generate a ready-to-edit form in seconds.')}
              </p>
            </div>
          </div>
          <span className={`gos-ai-credits-pill${lowCredits ? ' is-low' : ''}`} dir="ltr">
            <Coins size={13} />
            <span>
              {credits !== null
                ? `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(credits)} / ${creditCost} cr`
                : `${creditCost} ${translateText('Credits')}`}
            </span>
          </span>
        </div>

        <form
          className="gos-ai-form"
          onSubmit={async event => {
            event.preventDefault();
            if (lock.current) return;
            if (!brief.trim()) {
              setError(
                ar
                  ? 'يرجى كتابة وصف مختصر للنموذج المطلوب قبل المتابعة.'
                  : translateText('Please describe what you want to build first.')
              );
              return;
            }
            lock.current = true;
            setBusy(true);
            setError('');
            try {
              await generate(brief.trim());
              close();
            } catch (err) {
              setError(backendError(err));
            } finally {
              lock.current = false;
              setBusy(false);
            }
          }}
        >
          <div className="gos-ai-fields-stack">
            <label className="gos-ai-field">
              <span className="gos-ai-field-label">
                <span>
                  {translateText('Describe what you want to build')}
                  <em className="gos-ai-req">*</em>
                </span>
                <span className="gos-ai-char-count" dir="ltr">
                  {brief.length} / 4000
                </span>
              </span>
              <textarea
                rows={4}
                autoFocus
                maxLength={4000}
                disabled={busy}
                placeholder={translateText(placeholder)}
                value={brief}
                onChange={event => {
                  setBrief(event.target.value);
                  if (error) setError('');
                }}
              />
            </label>

            <div className="gos-ai-prompt-chips">
              {QUICK_FORM_IDEAS.map(idea => {
                const text = ar ? idea.ar : translateText(idea.en);
                return (
                  <button
                    key={idea.en}
                    type="button"
                    disabled={busy}
                    className="gos-ai-prompt-chip"
                    onClick={() => {
                      setBrief(text);
                      if (error) setError('');
                    }}
                  >
                    <Sparkles size={12} />
                    <span>{text}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="gos-ai-error-alert" role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <footer className="gos-ai-footer">
            <button type="button" className="aw-secondary" disabled={busy} onClick={dismiss}>
              {translateText('Cancel')}
            </button>
            <button type="submit" className="aw-primary" disabled={busy} aria-busy={busy}>
              {busy ? <LoaderCircle size={15} className="animate-spin" /> : <Sparkles size={15} />}
              {translateText(busy ? 'Generating…' : 'Generate draft')}
            </button>
          </footer>
        </form>
      </div>
    </Modal>
  );
}
