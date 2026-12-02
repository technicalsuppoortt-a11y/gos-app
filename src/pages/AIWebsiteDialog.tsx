import { useUILanguage, translateText, localizeNode } from '../i18n/display';
import { useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Coins, LoaderCircle, Sparkles } from 'lucide-react';
import { Modal } from './settings/kit';
import { AssetSelect } from './AssetControls';
import { createPageAsset, pageTemplates } from './page-templates';
import { pickWebsiteImage } from '../backend/aiWebsiteArchitect';
import { BUILDER_CREDIT_COSTS, generateBuilderDraft } from '../backend/aiBuilders';
import { useCredits } from '../backend/credits';
import { backendError } from '../backend/firebase';
import type { Asset, BuilderMode, Workspace } from './asset-model';
import './ai-generator-modal.css';

const palettes = [
  { name: 'Indigo', colors: ['#7C3AED', '#818cf8', '#eef2ff'] },
  { name: 'Ocean', colors: ['#0369a1', '#38bdf8', '#f0f9ff'] },
  { name: 'Forest', colors: ['#15803d', '#4ade80', '#f0fdf4'] },
  { name: 'Rose', colors: ['#be185d', '#f472b6', '#fdf2f8'] },
];

export function AIWebsiteDialog({
  setWorkspace,
  close,
  go,
  kind = 'website',
  onCreate,
}: {
  setWorkspace?: Dispatch<SetStateAction<Workspace>>;
  close: () => void;
  go?: (path: string) => void;
  kind?: BuilderMode;
  onCreate?: (asset: Asset) => void | Promise<unknown>;
}) {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const credits = useCredits();
  const requiredCredits = BUILDER_CREDIT_COSTS[kind === 'funnel' ? 'funnel' : 'website'];
  const lowCredits = credits !== null && credits < requiredCredits;

  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [niche, setNiche] = useState('');
  const [audience, setAudience] = useState('');
  const [goal, setGoal] = useState('Generate leads');
  const [palette, setPalette] = useState(palettes[0]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const missingFieldsMessage = ar
    ? 'يرجى إدخال اسم النشاط ونوع النشاط والجمهور المستهدف للمتابعة.'
    : translateText('Enter your business name, business type and target audience.');

  const create = async () => {
    if (lock.current) return;
    const title = name.trim();
    const industry = niche.trim();
    if (!title || !industry || !audience.trim()) {
      setStep(0);
      setError(missingFieldsMessage);
      return;
    }
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const templateGoal = goal === 'Sell products' ? 'Sales' : goal === 'Book appointments' ? 'Bookings' : 'Lead generation';
      const sameModeTemplates = pageTemplates.filter(t => t.mode === kind);
      const industryWords = industry.toLowerCase().split(/[^a-z0-9\u0600-\u06FF]+/).filter(w => w.length >= 3);
      const matchIndustry = (list: typeof pageTemplates) =>
        list.find(item => {
          const hay = `${item.industry} ${item.name} ${(item.tags || []).join(' ')}`.toLowerCase();
          return industryWords.some(word => hay.includes(word));
        });
      const candidates = sameModeTemplates.filter(template => template.goal === templateGoal);
      const template =
        matchIndustry(candidates) ??
        matchIndustry(sameModeTemplates) ??
        candidates.find(item => !/construct|build|contract/i.test(`${item.industry} ${item.name}`)) ??
        candidates[0] ??
        sameModeTemplates[0]!;
      const matchedHeroImage = pickWebsiteImage(industry, `${goal} ${audience.trim()}`, title);
      const brief = JSON.stringify({ businessName: title, businessType: industry, audience: audience.trim(), goal });
      const funnelDraft = kind === 'funnel' ? await generateBuilderDraft('funnel', brief) : null;
      const copy = funnelDraft ?? (await generateBuilderDraft('website', brief));
      const created = createPageAsset(kind, title, {
        ...template,
        builderDocument: undefined,
        mode: kind,
        image: matchedHeroImage,
        color: palette.colors[0],
        title: copy.headline,
        body: copy.description,
        benefits: copy.benefits,
        cta: copy.cta,
      });
      created.image = matchedHeroImage;
      const document = created.document;
      document.theme = { color: palette.colors[0], font: 'Manrope', corners: 'Rounded' };
      document.funnel = { ...document.funnel, goal, audience: audience.trim(), offer: `${title} · ${industry}` };
      document.pages.forEach((page, idx) => {
        page.seoTitle = `${page.name} | ${title}`;
        page.seoDescription = copy.description;
        page.backgroundColor = '#ffffff';
        if (idx === 0) page.featuredImage = matchedHeroImage;
        page.sections.forEach(sec => {
          if (sec.type === 'Hero') {
            sec.content.src = matchedHeroImage;
          }
        });
      });
      const home = document.pages[0];
      home.sections = home.sections.filter(section => section.type !== 'Testimonials');
      const faq = home.sections.find(section => section.type === 'FAQ');
      if (faq && copy.faq.length) {
        faq.content.questions = JSON.stringify(copy.faq.map(entry => ({ ...entry, id: crypto.randomUUID() })));
      }
      if (funnelDraft) {
        const [, next, confirmation] = document.pages;
        if (next) {
          next.subheadline = funnelDraft.nextStep;
          if (next.sections[0]) next.sections[0].content.body = funnelDraft.nextStep;
        }
        if (confirmation) {
          confirmation.subheadline = funnelDraft.confirmation;
          const paragraph = confirmation.sections.find(section => section.type === 'Paragraph');
          if (paragraph) paragraph.content.body = funnelDraft.confirmation;
        }
      }
      created.description = copy.description;
      created.settings.color = palette.colors[0];
      if (onCreate) {
        await onCreate(created);
        return;
      }
      await setWorkspace?.(current => ({ ...current, assets: [created, ...current.assets] }));
      close();
      go?.((kind === 'website' ? 'websites/' : 'funnels/') + created.id + '/edit/' + document.pages[0].id);
    } catch (err) {
      setError(backendError(err));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const steps = ['Business', 'Goal & brand', 'Review'];

  return (
    <Modal
      title={translateText(kind === 'website' ? 'AI Website Generator' : 'AI Funnel Generator')}
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="aw-modal-body aw-ai-generator gos-ai-modal" dir={ar ? 'rtl' : 'ltr'}>
        <div className="gos-ai-hero">
          <div className="gos-ai-hero-main">
            <span className="gos-ai-hero-icon" aria-hidden="true">
              <Sparkles size={18} />
            </span>
            <div className="gos-ai-hero-copy">
              <strong>
                {ar
                  ? kind === 'website'
                    ? 'إنشاء موقع متكامل بالذكاء الاصطناعي'
                    : 'إنشاء مسار تسويقي بالذكاء الاصطناعي'
                  : translateText(kind === 'website' ? 'Build with AI' : 'Create with AI')}
              </strong>
              <p>
                {translateText('Generate editable page copy and a starter layout from your business brief.')}
              </p>
            </div>
          </div>
          <span className={`gos-ai-credits-pill${lowCredits ? ' is-low' : ''}`} dir="ltr">
            <Coins size={13} />
            <span>
              {credits !== null
                ? `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(credits)} / ${requiredCredits} cr`
                : `${requiredCredits} ${translateText('Credits')}`}
            </span>
          </span>
        </div>

        <ol className="gos-ai-steps" aria-label={translateText('Creation progress')}>
          {steps.map((label, index) => {
            const isDone = step > index;
            const isActive = step === index;
            return (
              <li
                key={label}
                aria-current={isActive ? 'step' : undefined}
                className={`gos-ai-step${isActive ? ' is-active' : isDone ? ' is-done' : ''}`}
              >
                <span className="gos-ai-step-badge">{isDone ? <Check size={12} /> : index + 1}</span>
                <span className="truncate">{translateText(label)}</span>
              </li>
            );
          })}
        </ol>

        <form
          className="gos-ai-form"
          onSubmit={event => {
            event.preventDefault();
            if (step === 0 && (!name.trim() || !niche.trim() || !audience.trim())) {
              setError(missingFieldsMessage);
              return;
            }
            setError('');
            if (step < 2) setStep(step + 1);
            else void create();
          }}
        >
          {step === 0 && (
            <div className="gos-ai-fields-stack">
              <div className="gos-ai-section-heading">
                <h3>{translateText('Tell us about your business')}</h3>
                <span>
                  {ar
                    ? 'أدخل المعلومات الأساسية لتخصيص النصوص والتصميم بدقة.'
                    : translateText('Share a quick overview so AI tailors headlines, sections, and FAQs.')}
                </span>
              </div>

              <label className="gos-ai-field">
                <span className="gos-ai-field-label">
                  <span>
                    {translateText('Business Name')}
                    <em className="gos-ai-req">*</em>
                  </span>
                </span>
                <input
                  autoFocus
                  maxLength={100}
                  value={name}
                  onChange={event => {
                    setName(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder={translateText('e.g. Studio North')}
                />
              </label>

              <label className="gos-ai-field">
                <span className="gos-ai-field-label">
                  <span>
                    {translateText('Business Type')}
                    <em className="gos-ai-req">*</em>
                  </span>
                </span>
                <input
                  maxLength={150}
                  value={niche}
                  onChange={event => {
                    setNiche(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder={translateText('e.g. Interior design for modern homes')}
                />
              </label>

              <label className="gos-ai-field">
                <span className="gos-ai-field-label">
                  <span>
                    {translateText('Target Audience')}
                    <em className="gos-ai-req">*</em>
                  </span>
                </span>
                <input
                  maxLength={200}
                  value={audience}
                  onChange={event => {
                    setAudience(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder={translateText('e.g. Small business owners')}
                />
              </label>
            </div>
          )}

          {step === 1 && (
            <div className="gos-ai-fields-stack">
              <div className="gos-ai-section-heading">
                <h3>{translateText('Make it yours')}</h3>
                <span>
                  {ar
                    ? 'اختر الهدف التحويلي ولوحة الألوان المناسبة لعلامتك.'
                    : translateText('Select your conversion objective and visual color palette.')}
                </span>
              </div>

              <label className="gos-ai-field">
                <span className="gos-ai-field-label">{translateText('Primary Goal')}</span>
                <AssetSelect
                  label="Primary Goal"
                  value={goal}
                  onChange={setGoal}
                  options={['Generate leads', 'Sell products', 'Book appointments', 'Build brand awareness']}
                />
              </label>

              <fieldset className="gos-ai-palettes">
                <legend>{translateText('Brand Color Palette')}</legend>
                {palettes.map(item => (
                  <button
                    type="button"
                    key={item.name}
                    className="gos-ai-palette-btn"
                    aria-pressed={palette.name === item.name}
                    onClick={() => setPalette(item)}
                  >
                    <span className="aw-ai-swatches">
                      {item.colors.map(color => (
                        <i key={color} style={{ background: color }} />
                      ))}
                    </span>
                    <span>{translateText(item.name)}</span>
                    {palette.name === item.name && <Check size={14} />}
                  </button>
                ))}
              </fieldset>
            </div>
          )}

          {step === 2 && (
            <div className="gos-ai-fields-stack">
              <div className="gos-ai-section-heading">
                <h3>{translateText('Your brief')}</h3>
                <span>
                  {ar
                    ? 'راجع ملخص اختياراتك قبل التوليد المباشر.'
                    : translateText('Confirm your details before generating your editable pages.')}
                </span>
              </div>

              <dl className="gos-ai-review-card">
                <dt>{translateText('Business Name')}</dt>
                <dd>{name.trim()}</dd>
                <dt>{translateText('Business Type')}</dt>
                <dd>{niche.trim()}</dd>
                <dt>{translateText('Target Audience')}</dt>
                <dd>{audience.trim()}</dd>
                <dt>{translateText('Primary Goal')}</dt>
                <dd>{localizeNode(goal)}</dd>
                <dt>{translateText('Brand Color Palette')}</dt>
                <dd>
                  <span>{translateText(palette.name)}</span>
                  <span className="aw-ai-swatches">
                    {palette.colors.map(color => (
                      <i key={color} style={{ background: color }} />
                    ))}
                  </span>
                </dd>
              </dl>

              <p className="gos-ai-review-note">
                {translateText(
                  'Your editable layout will reflect your audience, conversion goal and brand colors. Review each page before publishing.'
                )}
              </p>
            </div>
          )}

          {error && (
            <div className="gos-ai-error-alert" role="alert">
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          <footer className="gos-ai-footer">
            <button
              type="button"
              className="aw-secondary"
              disabled={busy}
              onClick={() => {
                setError('');
                if (step) setStep(step - 1);
                else close();
              }}
            >
              {step ? (
                <>
                  {ar ? <ArrowRight size={14} /> : <ArrowLeft size={14} />}
                  {translateText('Back')}
                </>
              ) : (
                translateText('Cancel')
              )}
            </button>

            <button type="submit" className="aw-primary" disabled={busy} aria-busy={busy}>
              {busy ? (
                <>
                  <LoaderCircle size={15} className="animate-spin" />
                  {translateText('Creating...')}
                </>
              ) : step === 2 ? (
                <>
                  <Sparkles size={15} />
                  {translateText(kind === 'website' ? 'Create Website' : 'Create Funnel')}
                </>
              ) : (
                <>
                  {translateText('Continue')}
                  {ar ? <ArrowLeft size={15} /> : <ArrowRight size={15} />}
                </>
              )}
            </button>
          </footer>
        </form>
      </div>
    </Modal>
  );
}
