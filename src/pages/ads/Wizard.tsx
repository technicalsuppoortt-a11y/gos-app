import React from 'react'
import { CheckCircle2, ChevronLeft, ChevronRight, Rocket, Save, ShieldCheck, Upload } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { showToast } from '../../utils/toast'
import { adsApi, type Account, type Blueprint, type BlueprintCheck, type Draft, type LeadForm, type Media, type Page, type Pixel } from './api'
import { ErrorNote, Modal, OBJECTIVES, errorText, objectiveLabel } from './shared'

const STEPS = ['Objective', 'Campaign details', 'Ad set', 'Ad', 'Review and publish'] as const
const GOALS: Record<string, string[]> = {
  OUTCOME_LEADS: ['LEAD_GENERATION', 'QUALITY_LEAD', 'OFFSITE_CONVERSIONS', 'CONVERSATIONS'],
  OUTCOME_ENGAGEMENT: ['CONVERSATIONS', 'POST_ENGAGEMENT', 'THRUPLAY'],
  OUTCOME_TRAFFIC: ['LINK_CLICKS', 'LANDING_PAGE_VIEWS'],
  OUTCOME_SALES: ['OFFSITE_CONVERSIONS', 'VALUE', 'CONVERSATIONS'],
  OUTCOME_AWARENESS: ['REACH', 'IMPRESSIONS', 'THRUPLAY'],
  OUTCOME_APP_PROMOTION: ['APP_INSTALLS'],
}
const CTAS = ['LEARN_MORE', 'SIGN_UP', 'BOOK_NOW', 'CONTACT_US', 'GET_QUOTE', 'APPLY_NOW', 'SHOP_NOW', 'ORDER_NOW', 'GET_OFFER', 'SUBSCRIBE', 'DOWNLOAD', 'MESSAGE_PAGE', 'WHATSAPP_MESSAGE', 'CALL_NOW']

type Form = {
  objective: string
  campaignName: string
  budgetOn: 'campaign' | 'adset'
  dailyBudget: string
  adSetName: string
  countries: string
  ageMin: string
  ageMax: string
  goal: string
  destination: '' | 'WHATSAPP' | 'MESSENGER' | 'INSTAGRAM_DIRECT'
  leadAd: boolean
  pixelId: string
  startTime: string
  endTime: string
  adName: string
  pageId: string
  mediaId: number | null
  coverId: number | null
  message: string
  headline: string
  link: string
  cta: string
  leadFormId: string
}

const initial = (): Form => ({
  objective: 'OUTCOME_LEADS', campaignName: '', budgetOn: 'campaign', dailyBudget: '', adSetName: '', countries: 'EG', ageMin: '18', ageMax: '65',
  goal: 'LEAD_GENERATION', destination: '', leadAd: true, pixelId: '', startTime: '', endTime: '', adName: '', pageId: '', mediaId: null, coverId: null,
  message: '', headline: '', link: '', cta: 'LEARN_MORE', leadFormId: '',
})

/** The form, as the blueprint the API validates and publishes (CampaignBlueprint). */
function toBlueprint(f: Form): Blueprint {
  const budget = f.dailyBudget ? Number(f.dailyBudget) : undefined
  const countries = f.countries.split(/[\s,]+/).map(c => c.trim().toUpperCase()).filter(Boolean)
  const conversational = !!f.destination
  return {
    campaign: { name: f.campaignName.trim(), objective: f.objective, ...(f.budgetOn === 'campaign' && budget ? { daily_budget: budget } : {}) },
    ad_set: {
      name: f.adSetName.trim() || `${f.campaignName.trim()} — Ad set`,
      countries,
      age_min: Number(f.ageMin) || undefined,
      age_max: Number(f.ageMax) || undefined,
      ...(conversational ? { destinations: [f.destination] } : { optimization_goal: f.goal }),
      ...(f.objective === 'OUTCOME_LEADS' && f.leadAd && !conversational ? { lead_ad: true } : {}),
      ...(f.pixelId ? { promoted_object: { pixel_id: f.pixelId } } : {}),
      ...(f.budgetOn === 'adset' && budget ? { daily_budget: budget } : {}),
      ...(f.startTime ? { start_time: new Date(f.startTime).toISOString() } : {}),
      ...(f.endTime ? { end_time: new Date(f.endTime).toISOString() } : {}),
      ...(f.pageId ? { page_id: f.pageId } : {}),
    },
    ad: {
      name: f.adName.trim() || `${f.campaignName.trim()} — Ad`,
      creative: {
        page_id: f.pageId || undefined,
        message: f.message,
        headline: f.headline || undefined,
        link: f.link || undefined,
        call_to_action: f.cta,
        ...(f.mediaId ? { media_id: f.mediaId } : {}),
        ...(f.coverId ? { cover_media_id: f.coverId } : {}),
        ...(f.leadFormId ? { lead_form_id: f.leadFormId } : {}),
        ...(conversational ? { destinations: [f.destination] } : {}),
      },
    },
  }
}

/** Back from a saved blueprint into the form, so a draft opens where it was left. */
function fromBlueprint(bp: Partial<Blueprint> | null | undefined): Form {
  const f = initial()
  if (!bp) return f
  const c = bp.campaign ?? {}, s = bp.ad_set ?? {}, a = bp.ad ?? { creative: {} }, cr = a.creative ?? {}
  const dest = (s.destinations?.[0] ?? cr.destinations?.[0] ?? '') as Form['destination']
  const local = (iso?: string) => (iso ? new Date(iso).toISOString().slice(0, 16) : '')
  return {
    ...f,
    objective: c.objective ?? f.objective,
    campaignName: c.name ?? '',
    budgetOn: s.daily_budget && !c.daily_budget ? 'adset' : 'campaign',
    dailyBudget: String(c.daily_budget ?? s.daily_budget ?? ''),
    adSetName: s.name ?? '',
    countries: Array.isArray(s.countries) ? s.countries.join(', ') : f.countries,
    ageMin: String(s.age_min ?? f.ageMin), ageMax: String(s.age_max ?? f.ageMax),
    goal: s.optimization_goal ?? f.goal,
    destination: dest,
    leadAd: s.lead_ad ?? (c.objective === 'OUTCOME_LEADS' && !dest),
    pixelId: s.promoted_object?.pixel_id ?? '',
    startTime: local(s.start_time), endTime: local(s.end_time),
    adName: a.name ?? '',
    pageId: cr.page_id ?? s.page_id ?? '',
    mediaId: cr.media_id ?? null, coverId: cr.cover_media_id ?? null,
    message: cr.message ?? '', headline: cr.headline ?? '', link: cr.link ?? '', cta: cr.call_to_action ?? f.cta, leadFormId: cr.lead_form_id ?? '',
  }
}

export function ManualWizard({ account, draft, onClose, onPublished, onDraftSaved }: { account: Account; draft?: Draft | null; onClose: () => void; onPublished: () => void; onDraftSaved?: () => void }) {
  const [step, setStep] = React.useState(0)
  const [form, setForm] = React.useState<Form>(() => (draft ? fromBlueprint(draft.payload as Blueprint) : initial()))
  const [draftId, setDraftId] = React.useState<number | null>(draft?.id ?? null)
  const [forms, setForms] = React.useState<LeadForm[] | null>(null)
  const [pages, setPages] = React.useState<Page[]>([])
  const [pixels, setPixels] = React.useState<Pixel[]>([])
  const [media, setMedia] = React.useState<Media[]>([])
  const [check, setCheck] = React.useState<BlueprintCheck | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const set = <K extends keyof Form>(key: K, value: Form[K]) => { setForm(f => ({ ...f, [key]: value })); setCheck(null) }

  React.useEffect(() => {
    adsApi.pages().then(list => { setPages(list); if (list[0]) setForm(f => ({ ...f, pageId: f.pageId || list[0].meta_id })) }).catch(() => undefined)
    adsApi.pixels(account.id).then(setPixels).catch(() => undefined)
    adsApi.media(account.id).then(setMedia).catch(() => undefined)
  }, [account.id])

  const upload = async (file: File | undefined, cover = false) => {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const m = await adsApi.uploadMedia(account.id, file)
      setMedia(list => [m, ...list])
      set(cover ? 'coverId' : 'mediaId', m.id)
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  const pageDbId = pages.find(p => p.meta_id === form.pageId)?.id
  const wantsForm = form.leadAd && form.objective === 'OUTCOME_LEADS' && !form.destination
  React.useEffect(() => {
    if (!wantsForm || !pageDbId) { setForms(null); return }
    let live = true
    setForms(null)
    adsApi.leadForms(pageDbId).then(list => { if (live) setForms(list.filter(f => (f.status ?? '').toUpperCase() === 'ACTIVE')) }).catch(() => { if (live) setForms([]) })
    return () => { live = false }
  }, [pageDbId, wantsForm])

  const saveDraft = async (quiet = false) => {
    const payload = toBlueprint(form) as unknown as Record<string, unknown>
    const title = form.campaignName.trim() || undefined
    const saved = draftId ? await adsApi.saveDraft(draftId, payload, title) : await adsApi.createDraft(account.id, payload, title)
    setDraftId(saved.id)
    if (!quiet) showToast.success(t('Saved as a draft.'))
    onDraftSaved?.()
    return saved
  }
  const onSaveDraft = async () => {
    setBusy(true)
    setError('')
    try { await saveDraft() } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  const canNext = [
    !!form.objective,
    !!form.campaignName.trim() && !!form.dailyBudget,
    !!form.countries.trim(),
    !!form.message.trim(),
    true,
  ][step]

  const validate = async () => {
    setBusy(true)
    setError('')
    try { setCheck(await adsApi.validateBlueprint(account.id, toBlueprint(form))) } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  React.useEffect(() => { if (step === 4) void validate() }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

  const publish = async () => {
    setBusy(true)
    setError('')
    try {
      const draft = draftId ? await adsApi.publishDraft((await saveDraft(true)).id) : await adsApi.publishBlueprint(account.id, toBlueprint(form))
      if (draft.status === 'failed') throw new Error(String(draft.result?.error ?? t('Publishing failed on Meta.')))
      showToast.success(t('Campaign created on Meta. It starts paused until you turn it on.'))
      onPublished()
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  const selectedMedia = media.find(m => m.id === form.mediaId)
  return (
    <Modal title="Create a new campaign · manual" onClose={onClose} wide className="ad-wizard">
      <ol className="ad-stepper" aria-label={t('Steps')}>
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? 'is-current' : i < step ? 'is-done' : ''} aria-current={i === step ? 'step' : undefined}>
            <span className="ad-step">{i < step ? <CheckCircle2 size={14} /> : i + 1}</span><span>{t(s)}</span>
          </li>
        ))}
      </ol>
      <p className="ad-muted ad-small">{t('Step')} {step + 1} {t('of')} 5 · {t(STEPS[step])}{draftId ? ` · ${t('Draft')}` : ''}</p>
      <div className="ad-progress" role="progressbar" aria-valuemin={1} aria-valuemax={5} aria-valuenow={step + 1}><span style={{ width: `${(step + 1) * 20}%` }} /></div>

      {step === 0 && (
        <div className="ad-choice-grid" role="radiogroup" aria-label={t('Campaign objective')}>
          {OBJECTIVES.map(o => (
            <button key={o.value} type="button" role="radio" aria-checked={form.objective === o.value}
              className={`ad-mode ${form.objective === o.value ? 'is-active' : ''}`}
              onClick={() => { set('objective', o.value); set('goal', GOALS[o.value][0]) }}>
              <b>{t(o.label)}</b><span className="ad-muted ad-small">{t(o.text)}</span>
            </button>
          ))}
        </div>
      )}

      {step === 1 && (
        <div className="ad-grid">
          <label className="ad-field"><span>{t('Campaign name')}</span><input value={form.campaignName} onChange={e => set('campaignName', e.target.value)} maxLength={200} /></label>
          <label className="ad-field">
            <span>{t('Where the budget lives')}</span>
            <select value={form.budgetOn} onChange={e => set('budgetOn', e.target.value as Form['budgetOn'])}>
              <option value="campaign">{t('Campaign budget (Advantage+ / CBO)')}</option>
              <option value="adset">{t('Ad set budget')}</option>
            </select>
          </label>
          <label className="ad-field"><span>{t('Daily budget')} ({account.currency})</span><input type="number" min={1} value={form.dailyBudget} onChange={e => set('dailyBudget', e.target.value)} /></label>
        </div>
      )}

      {step === 2 && (
        <div className="ad-grid">
          <label className="ad-field"><span>{t('Ad set name')}</span><input value={form.adSetName} onChange={e => set('adSetName', e.target.value)} placeholder={`${form.campaignName} — Ad set`} /></label>
          <label className="ad-field"><span>{t('Countries (ISO codes)')}</span><input value={form.countries} onChange={e => set('countries', e.target.value)} placeholder="EG, SA, AE" /></label>
          <label className="ad-field"><span>{t('Minimum age')}</span><input type="number" min={13} max={65} value={form.ageMin} onChange={e => set('ageMin', e.target.value)} /></label>
          <label className="ad-field"><span>{t('Maximum age')}</span><input type="number" min={13} max={65} value={form.ageMax} onChange={e => set('ageMax', e.target.value)} /></label>
          <label className="ad-field">
            <span>{t('Conversation destination')}</span>
            <select value={form.destination} onChange={e => set('destination', e.target.value as Form['destination'])}>
              <option value="">{t('None (form or website)')}</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="MESSENGER">Messenger</option>
              <option value="INSTAGRAM_DIRECT">Instagram Direct</option>
            </select>
          </label>
          {!form.destination && (
            <label className="ad-field">
              <span>{t('Optimization goal')}</span>
              <select value={form.goal} onChange={e => set('goal', e.target.value)}>
                {(GOALS[form.objective] ?? []).map(g => <option key={g} value={g}>{g}</option>)}
              </select>
            </label>
          )}
          {form.objective === 'OUTCOME_LEADS' && !form.destination && (
            <label className="ad-check"><input type="checkbox" checked={form.leadAd} onChange={e => set('leadAd', e.target.checked)} /> {t('Instant form (lead ad)')}</label>
          )}
          <label className="ad-field">
            <span>{t('Pixel')}</span>
            <select value={form.pixelId} onChange={e => set('pixelId', e.target.value)}>
              <option value="">{t('No pixel')}</option>
              {pixels.map(p => <option key={p.meta_id} value={p.meta_id}>{p.name || p.meta_id}</option>)}
            </select>
          </label>
          <label className="ad-field"><span>{t('Start')}</span><input type="datetime-local" value={form.startTime} onChange={e => set('startTime', e.target.value)} /></label>
          <label className="ad-field"><span>{t('End (optional)')}</span><input type="datetime-local" value={form.endTime} onChange={e => set('endTime', e.target.value)} /></label>
        </div>
      )}

      {step === 3 && (
        <div className="ad-stack-sm">
          <div className="ad-grid">
            <label className="ad-field"><span>{t('Ad name')}</span><input value={form.adName} onChange={e => set('adName', e.target.value)} placeholder={`${form.campaignName} — Ad`} /></label>
            <label className="ad-field">
              <span>{t('Facebook page')}</span>
              <select value={form.pageId} onChange={e => set('pageId', e.target.value)}>
                <option value="">{t('Choose a page')}</option>
                {pages.map(p => <option key={p.meta_id} value={p.meta_id}>{p.name || p.meta_id}</option>)}
              </select>
            </label>
            <label className="ad-field">
              <span>{t('Image or video')}</span>
              <select value={form.mediaId ?? ''} onChange={e => set('mediaId', e.target.value ? Number(e.target.value) : null)}>
                <option value="">{t('Choose an upload')}</option>
                {media.map(m => <option key={m.id} value={m.id}>{m.original_name} ({m.kind})</option>)}
              </select>
            </label>
            <label className="ad-btn ad-upload">
              <Upload size={15} /> {t('Upload a file')}
              <input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" onChange={e => void upload(e.target.files?.[0])} />
            </label>
            {selectedMedia?.kind === 'video' && (
              <label className="ad-btn ad-upload">
                <Upload size={15} /> {form.coverId ? t('Cover image ready') : t('Upload a cover image')}
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => void upload(e.target.files?.[0], true)} />
              </label>
            )}
          </div>
          <label className="ad-field"><span>{t('Primary text')}</span><textarea rows={4} maxLength={2200} value={form.message} onChange={e => set('message', e.target.value)} /></label>
          <div className="ad-grid">
            <label className="ad-field"><span>{t('Headline')}</span><input maxLength={255} value={form.headline} onChange={e => set('headline', e.target.value)} /></label>
            <label className="ad-field"><span>{t('Website link')}</span><input type="url" value={form.link} onChange={e => set('link', e.target.value)} placeholder="https://" /></label>
            <label className="ad-field">
              <span>{t('Call to action')}</span>
              <select value={form.cta} onChange={e => set('cta', e.target.value)}>{CTAS.map(c => <option key={c} value={c}>{c}</option>)}</select>
            </label>
            {wantsForm && (
              <label className="ad-field">
                <span>{t('Instant form')}</span>
                <select value={form.leadFormId} onChange={e => set('leadFormId', e.target.value)} disabled={!pageDbId || forms === null}>
                  <option value="">{!pageDbId ? t('Choose a page first') : forms === null ? t('Loading…') : forms.length ? t('Choose a form') : t('No active forms on this page')}</option>
                  {form.leadFormId && forms && !forms.some(f => f.id === form.leadFormId) && <option value={form.leadFormId}>{form.leadFormId}</option>}
                  {(forms ?? []).map(f => <option key={f.id} value={f.id}>{f.name}{f.leads_count !== null && f.leads_count !== undefined ? ` · ${f.leads_count} ${t('leads')}` : ''}</option>)}
                </select>
              </label>
            )}
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="ad-stack-sm">
          <ul className="ad-kv">
            <li><span>{t('Objective')}</span><b>{objectiveLabel(form.objective)}</b></li>
            <li><span>{t('Campaign')}</span><b>{form.campaignName}</b></li>
            <li><span>{t('Daily budget')}</span><b>{form.dailyBudget} {account.currency}</b></li>
            <li><span>{t('Audience')}</span><b>{form.countries} · {form.ageMin}–{form.ageMax}</b></li>
            <li><span>{t('Page')}</span><b>{pages.find(p => p.meta_id === form.pageId)?.name ?? '—'}</b></li>
            <li><span>{t('Media')}</span><b>{selectedMedia?.original_name ?? '—'}</b></li>
          </ul>
          <div className="ad-card ad-stack-sm">
            <div className="ad-row"><ShieldCheck size={18} /><b>{t('Readiness check')}</b>{busy && <span className="ad-muted ad-small">{t('Checking…')}</span>}</div>
            {check?.ready && <p className="ad-note ad-note-ok"><CheckCircle2 size={15} /> {t('Everything is ready. The campaign will be created paused.')}</p>}
            {check && check.missing.length > 0 && (
              <ul className="ad-issues">{check.missing.map((m, i) => <li key={i}><b>{m.field}</b>: {m.message}</li>)}</ul>
            )}
            {check && check.permissions.missing.length > 0 && (
              <p className="ad-note ad-note-warn">{t('Missing Meta permissions')}: {check.permissions.missing.join(', ')}</p>
            )}
            {check && check.warnings.length > 0 && <ul className="ad-issues ad-muted">{check.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
          </div>
        </div>
      )}

      <ErrorNote error={error} />
      <div className="ad-row ad-row-between ad-wrap ad-wiz-foot">
        <div className="ad-row">
          <button className="ad-btn" onClick={onClose}>{t('Cancel')}</button>
          <button className="ad-btn ad-btn-ghost" onClick={onSaveDraft} disabled={busy || !form.campaignName.trim()} title={t('Save as draft')}><Save size={15} /> <span className="ad-hide-sm">{t('Save as draft')}</span></button>
        </div>
        <div className="ad-row">
          {step > 0 && <button className="ad-btn" onClick={() => setStep(s => s - 1)} disabled={busy}><ChevronRight size={15} className="ad-flip-rtl" /> {t('Back')}</button>}
          {step < 4 && <button className="ad-btn ad-btn-primary" onClick={() => setStep(s => s + 1)} disabled={!canNext || busy}>{t('Next')} <ChevronLeft size={15} className="ad-flip-rtl" /></button>}
          {step === 4 && <button className="ad-btn" onClick={validate} disabled={busy}>{t('Check again')}</button>}
          {step === 4 && <button className="ad-btn ad-btn-primary" onClick={publish} disabled={busy || !check?.ready}><Rocket size={15} /> {t('Publish')}</button>}
        </div>
      </div>
    </Modal>
  )
}
