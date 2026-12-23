import React from 'react'
import { Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, FileText, Image as ImageIcon, Rocket, Save, ShieldCheck, Upload, Video, X } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { FacebookMark, InstagramMark, TargetArt } from './art'
import { showToast } from '../../utils/toast'
import { adsApi, type Account, type Blueprint, type BlueprintCheck, type Draft, type LeadForm, type Media, type Page, type PagePost, type Pixel } from './api'
import { PostPicker } from './PostPicker'
import { fromLocalInput, toLocalInput } from './scheduleTime'
import { ErrorNote, Modal, OBJECTIVES, Switch, errorText, formatMoney, formatNumber, locale, objectiveIcon, objectiveLabel } from './shared'

const STEPS = ['Objective', 'Campaign details', 'Ad set', 'Ad', 'Review and publish'] as const
const GOALS: Record<string, string[]> = {
  OUTCOME_LEADS: ['LEAD_GENERATION', 'OFFSITE_CONVERSIONS'],
  OUTCOME_ENGAGEMENT: ['POST_ENGAGEMENT', 'THRUPLAY'],
  OUTCOME_TRAFFIC: ['LINK_CLICKS', 'LANDING_PAGE_VIEWS'],
  OUTCOME_SALES: ['OFFSITE_CONVERSIONS', 'VALUE'],
  OUTCOME_AWARENESS: ['REACH', 'IMPRESSIONS', 'THRUPLAY'],
}
/** App promotion needs the app id and store link, which this wizard does not collect yet. */
const WIZARD_OBJECTIVES = OBJECTIVES.filter(o => GOALS[o.value])
/** Goals counted on the website: Meta needs the pixel and the event. */
const PIXEL_GOALS = ['OFFSITE_CONVERSIONS', 'VALUE']
const EVENTS: Record<string, string[]> = {
  OUTCOME_LEADS: ['LEAD', 'COMPLETE_REGISTRATION', 'CONTACT', 'SCHEDULE', 'SUBMIT_APPLICATION'],
  OUTCOME_SALES: ['PURCHASE', 'ADD_TO_CART', 'INITIATED_CHECKOUT', 'COMPLETE_REGISTRATION', 'SUBSCRIBE'],
}
const EVENT_LABEL: Record<string, string> = {
  LEAD: 'Lead', COMPLETE_REGISTRATION: 'Registration completed', CONTACT: 'Contact', SCHEDULE: 'Appointment booked', SUBMIT_APPLICATION: 'Application sent',
  PURCHASE: 'Purchase', ADD_TO_CART: 'Add to cart', INITIATED_CHECKOUT: 'Checkout started', SUBSCRIBE: 'Subscribe',
}
/** Ads shown here must name who benefits and who pays (Digital Services Act). */
const EU = ['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE']
const parseCountries = (v: string) => v.split(/[\s,]+/).map(c => c.trim().toUpperCase()).filter(Boolean)
const usesForm = (f: Form) => f.objective === 'OUTCOME_LEADS' && f.leadAd && !f.destination
/** The goals that fit the form's current choices; the first one is the default. */
const goalsFor = (f: Form) => (GOALS[f.objective] ?? []).filter(g => f.objective !== 'OUTCOME_LEADS' || PIXEL_GOALS.includes(g) !== f.leadAd)
const goalOf = (f: Form) => { const list = goalsFor(f); return list.includes(f.goal) ? f.goal : list[0] }
/** A Page post runs as it is, so it only fits goals that need no link, form or chat. */
const POST_GOALS = ['POST_ENGAGEMENT', 'THRUPLAY', 'REACH', 'IMPRESSIONS']
const canUsePost = (f: Form) => !f.destination && POST_GOALS.includes(goalOf(f))
const usesPost = (f: Form) => f.fromPost && canUsePost(f)
const usesPixel = (f: Form) => !f.destination && PIXEL_GOALS.includes(goalOf(f))
const eventOf = (f: Form) => { const list = goalOf(f) === 'VALUE' ? ['PURCHASE'] : EVENTS[f.objective] ?? []; return list.includes(f.pixelEvent) ? f.pixelEvent : list[0] }
const CTAS = ['LEARN_MORE', 'SIGN_UP', 'BOOK_NOW', 'CONTACT_US', 'GET_QUOTE', 'APPLY_NOW', 'SHOP_NOW', 'ORDER_NOW', 'GET_OFFER', 'SUBSCRIBE', 'DOWNLOAD']
/** Buttons Meta accepts on an instant form. */
const FORM_CTAS = ['SIGN_UP', 'LEARN_MORE', 'APPLY_NOW', 'GET_QUOTE', 'SUBSCRIBE', 'DOWNLOAD', 'GET_OFFER', 'BOOK_NOW']

const CTA_LABEL: Record<string, string> = {
  LEARN_MORE: 'Learn more', SIGN_UP: 'Sign up', BOOK_NOW: 'Book now', CONTACT_US: 'Contact us', GET_QUOTE: 'Get quote', APPLY_NOW: 'Apply now', SHOP_NOW: 'Shop now',
  ORDER_NOW: 'Order now', GET_OFFER: 'Get offer', SUBSCRIBE: 'Subscribe', DOWNLOAD: 'Download',
}
const GOAL_LABEL: Record<string, string> = {
  LEAD_GENERATION: 'More leads', OFFSITE_CONVERSIONS: 'Website conversions', CONVERSATIONS: 'More conversations', POST_ENGAGEMENT: 'Post engagement',
  THRUPLAY: 'Full video views', LINK_CLICKS: 'Link clicks', LANDING_PAGE_VIEWS: 'Landing page views', VALUE: 'Highest purchase value', REACH: 'Reach', IMPRESSIONS: 'Impressions', APP_INSTALLS: 'App installs',
}
const CATEGORIES = [
  { value: '', label: 'Regular ads' }, { value: 'EMPLOYMENT', label: 'Employment' }, { value: 'HOUSING', label: 'Housing' },
  { value: 'FINANCIAL_PRODUCTS_SERVICES', label: 'Financial products and services' }, { value: 'ISSUES_ELECTIONS_POLITICS', label: 'Social issues, elections or politics' },
]
const COUNTRIES = ['EG', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM', 'JO', 'LB', 'IQ', 'PS', 'LY', 'SD', 'TN', 'DZ', 'MA', 'YE', 'SY', 'TR', 'GB', 'DE', 'NL', 'BE', 'AT', 'CH', 'FR', 'IT', 'ES', 'SE', 'US', 'CA', 'AU']
const AGES = Array.from({ length: 53 }, (_, i) => String(i + 13))
const countryName = (code: string) => { try { return new Intl.DisplayNames([locale()], { type: 'region' }).of(code) ?? code } catch { return code } }
/** The API names chat destinations in lower case; older drafts saved them in capitals. */
const toDestination = (d?: string): Form['destination'] => {
  const v = (d ?? '').toLowerCase()
  return v.startsWith('whatsapp') ? 'whatsapp' : v.startsWith('messenger') ? 'messenger' : v.startsWith('instagram') ? 'instagram' : ''
}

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
  destination: '' | 'whatsapp' | 'messenger' | 'instagram'
  category: string
  gender: 'all' | 'male' | 'female'
  autoPlacements: boolean
  platforms: string[]
  leadAd: boolean
  pixelId: string
  pixelEvent: string
  beneficiary: string
  payor: string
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
  fromPost: boolean
  postId: string
}

const initial = (): Form => ({
  objective: 'OUTCOME_LEADS', campaignName: '', budgetOn: 'campaign', dailyBudget: '', adSetName: '', countries: 'EG', ageMin: '18', ageMax: '65',
  goal: 'LEAD_GENERATION', destination: '', category: '', gender: 'all', autoPlacements: true, platforms: ['facebook', 'instagram'], leadAd: true, pixelId: '', pixelEvent: '', beneficiary: '', payor: '', startTime: '', endTime: '', adName: '', pageId: '', mediaId: null, coverId: null,
  message: '', headline: '', link: '', cta: 'LEARN_MORE', leadFormId: '', fromPost: false, postId: '',
})

/** The form, as the blueprint the API validates and publishes (CampaignBlueprint). */
function toBlueprint(f: Form): Blueprint {
  const budget = f.dailyBudget ? Number(f.dailyBudget) : undefined
  const countries = parseCountries(f.countries)
  const eu = countries.some(c => EU.includes(c))
  const conversational = !!f.destination
  return {
    campaign: { name: f.campaignName.trim(), objective: f.objective, ...(f.category ? { special_ad_categories: [f.category] } : {}), ...(f.budgetOn === 'campaign' && budget ? { daily_budget: budget } : {}) },
    ad_set: {
      name: f.adSetName.trim() || `${f.campaignName.trim()} — Ad set`,
      countries,
      age_min: Number(f.ageMin) || undefined,
      age_max: Number(f.ageMax) || undefined,
      ...(f.gender === 'all' ? {} : { genders: [f.gender === 'male' ? 1 : 2] }),
      ...(f.autoPlacements || !f.platforms.length ? {} : { placements: { publisher_platforms: f.platforms } }),
      ...(conversational ? { destinations: [f.destination] } : { optimization_goal: goalOf(f) }),
      ...(usesForm(f) ? { lead_ad: true } : {}),
      ...(usesPixel(f) && f.pixelId ? { promoted_object: { pixel_id: f.pixelId, custom_event_type: eventOf(f) } } : {}),
      ...(eu ? { dsa_beneficiary: f.beneficiary.trim() || undefined, dsa_payor: f.payor.trim() || undefined } : {}),
      ...(f.budgetOn === 'adset' && budget ? { daily_budget: budget } : {}),
      ...(f.startTime ? { start_time: fromLocalInput(f.startTime) } : {}),
      ...(f.endTime ? { end_time: fromLocalInput(f.endTime) } : {}),
      ...(f.pageId ? { page_id: f.pageId } : {}),
    },
    ad: {
      name: f.adName.trim() || `${f.campaignName.trim()} — Ad`,
      creative: usesPost(f) ? { page_id: f.pageId || undefined, object_story_id: f.postId || undefined } : {
        page_id: f.pageId || undefined,
        message: f.message,
        headline: f.headline || undefined,
        link: f.link || undefined,
        call_to_action: usesForm(f) && !FORM_CTAS.includes(f.cta) ? FORM_CTAS[0] : f.cta,
        ...(f.mediaId ? { media_id: f.mediaId } : {}),
        ...(f.coverId ? { cover_media_id: f.coverId } : {}),
        ...(usesForm(f) && f.leadFormId ? { lead_form_id: f.leadFormId } : {}),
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
  const dest = toDestination(s.destinations?.[0] ?? cr.destinations?.[0])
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
    category: c.special_ad_categories?.[0] ?? '',
    gender: s.genders?.[0] === 1 ? 'male' : s.genders?.[0] === 2 ? 'female' : 'all',
    autoPlacements: !s.placements, platforms: s.placements?.publisher_platforms ?? f.platforms,
    leadAd: s.lead_ad ?? (c.objective === 'OUTCOME_LEADS' && !dest),
    pixelId: s.promoted_object?.pixel_id ?? '', pixelEvent: s.promoted_object?.custom_event_type ?? '',
    beneficiary: s.dsa_beneficiary ?? '', payor: s.dsa_payor ?? '',
    startTime: toLocalInput(s.start_time), endTime: toLocalInput(s.end_time),
    adName: a.name ?? '',
    pageId: cr.page_id ?? s.page_id ?? '',
    mediaId: cr.media_id ?? null, coverId: cr.cover_media_id ?? null,
    message: cr.message ?? '', headline: cr.headline ?? '', link: cr.link ?? '', cta: cr.call_to_action ?? f.cta, leadFormId: cr.lead_form_id ?? '',
    fromPost: !!cr.object_story_id, postId: cr.object_story_id ?? '',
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
  const [format, setFormat] = React.useState<Media['kind'] | null>(null)
  const [previews, setPreviews] = React.useState<Record<number, string>>({})
  const [post, setPost] = React.useState<PagePost | null>(null)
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
      setPreviews(list => ({ ...list, [m.id]: URL.createObjectURL(file) }))
      if (!cover) setFormat(m.kind)
      set(cover ? 'coverId' : 'mediaId', m.id)
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  const pageDbId = pages.find(p => p.meta_id === form.pageId)?.id
  const wantsForm = usesForm(form)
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

  const countries = parseCountries(form.countries)
  const inEu = countries.some(c => EU.includes(c))
  const canNext = [
    !!form.objective,
    !!form.campaignName.trim() && !!form.dailyBudget,
    !!form.countries.trim() && Number(form.ageMin) <= Number(form.ageMax) && (form.autoPlacements || form.platforms.length > 0) && (!inEu || (!!form.beneficiary.trim() && !!form.payor.trim())),
    usesPost(form) ? !!form.postId : !!form.message.trim(),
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
  const kind = format ?? selectedMedia?.kind ?? 'image'
  const picture = previews[form.coverId ?? -1] ?? (selectedMedia?.kind === 'image' ? previews[selectedMedia.id] : undefined)
  const clip = selectedMedia?.kind === 'video' ? previews[selectedMedia.id] : undefined
  const ctas = wantsForm ? FORM_CTAS : CTAS
  const cta = ctas.includes(form.cta) ? form.cta : ctas[0]
  const page = pages.find(p => p.meta_id === form.pageId)
  const fromPost = usesPost(form)
  const chosenPost = post?.id === form.postId ? post : null
  /** A reopened draft knows only the post's id; its text and picture arrive with the list. */
  const onPosts = React.useCallback((list: PagePost[]) => setPost(p => list.find(x => x.id === form.postId) ?? p), [form.postId])
  const preview = fromPost
    ? chosenPost?.picture ? <img className="ad-wiz-media" src={chosenPost.picture} alt="" /> : <span className="ad-wiz-media is-empty"><FileText size={30} /><small>{t('Existing post')}</small></span>
    : clip
    ? <video className="ad-wiz-media" src={clip} poster={picture} controls muted playsInline />
    : picture ? <img className="ad-wiz-media" src={picture} alt={selectedMedia?.original_name ?? ''} />
      : <span className="ad-wiz-media is-empty">{kind === 'video' ? <Video size={30} /> : <ImageIcon size={30} />}<small>{selectedMedia?.original_name ?? t('No file yet')}</small></span>
  const platforms = form.autoPlacements ? ['facebook', 'instagram'] : form.platforms

  return (
    <Modal title="Create a new campaign" onClose={onClose} wide className="ad-wizard">
      <div className="ad-progress" role="progressbar" aria-valuemin={1} aria-valuemax={5} aria-valuenow={step + 1}><span style={{ width: `${(step + 1) * 20}%` }} /></div>
      <div className="ad-wiz">
        <ol className="ad-wiz-steps" aria-label={t('Steps')}>
          {STEPS.map((label, i) => (
            <li key={label} className={i === step ? 'is-current' : i < step ? 'is-done' : ''} aria-current={i === step ? 'step' : undefined}>
              <button type="button" aria-disabled={i >= step || busy} tabIndex={i < step ? 0 : -1} onClick={() => { if (i < step && !busy) setStep(i) }}><span className="ad-wiz-dot">{i < step && <Check size={11} strokeWidth={3.5} />}</span>{t(label)}</button>
            </li>
          ))}
        </ol>

        <div className="ad-wiz-body">
          <p className="ad-wiz-count ad-muted ad-small">{t('Step')} {step + 1} {t('of')} 5{draftId ? ` · ${t('Draft')}` : ''}</p>
          <h2>{t(['Choose the campaign objective', 'Campaign details', 'Ad set', 'Ad', 'Review the campaign'][step])}</h2>

          {step === 0 && (
            <>
              <p className="ad-muted ad-small">{t('Pick the goal you want your ads to achieve.')}</p>
              <div className="ad-wiz-goal">
                <div className="ad-opts" role="radiogroup" aria-label={t('Campaign objective')}>
                  {WIZARD_OBJECTIVES.map(o => {
                    const Icon = objectiveIcon(o.value)
                    const on = form.objective === o.value
                    return (
                      <button key={o.value} type="button" role="radio" aria-checked={on} className={`ad-opt ${on ? 'is-active' : ''}`} onClick={() => { setForm(f => ({ ...f, objective: o.value, goal: '', pixelEvent: '', destination: o.value === 'OUTCOME_ENGAGEMENT' ? 'messenger' : '' })); setCheck(null) }}>
                        <Icon size={24} aria-hidden="true" /><span><b>{t(o.label)}</b><small>{t(o.text)}</small></span><i className="ad-radio" />
                      </button>
                    )
                  })}
                </div>
                <div className="ad-wiz-art"><TargetArt /><b>{t('Choose the right goal')}</b><p className="ad-muted ad-small">{t('Start with the main goal of your campaign on Meta.')}</p></div>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <label className="ad-field"><span>{t('Campaign name')}</span><input autoFocus value={form.campaignName} onChange={e => set('campaignName', e.target.value)} maxLength={200} placeholder={t('e.g. Leads — January intake')} /></label>
              <label className="ad-field">
                <span>{t('Ad category')}</span>
                <select value={form.category} onChange={e => set('category', e.target.value)}>{CATEGORIES.map(c => <option key={c.value} value={c.value}>{t(c.label)}</option>)}</select>
                <small className="ad-muted">{t('Meta requires these categories to be declared and limits their targeting.')}</small>
              </label>
              <h4>{t('Campaign budget')}</h4>
              <div className="ad-toggle-row">
                <div><b>{t('Use one budget for the whole campaign')}</b><p className="ad-muted ad-small">{t('Meta moves the budget between ad sets for the best result. Turn off to set it on the ad set.')}</p></div>
                <Switch checked={form.budgetOn === 'campaign'} onChange={v => set('budgetOn', v ? 'campaign' : 'adset')} label={t('Use one budget for the whole campaign')} />
              </div>
              <label className="ad-field"><span>{t('Daily budget')} ({account.currency})</span><input type="number" min={1} value={form.dailyBudget} onChange={e => set('dailyBudget', e.target.value)} placeholder="600" /></label>
            </>
          )}

          {step === 2 && (
            <>
              <h4>{t('Audience')}</h4>
              <div className="ad-field">
                <span>{t('Location')}</span>
                <div className="ad-chipbox">
                  {countries.map(c => <span key={c} className="ad-tagchip">{countryName(c)}<button type="button" aria-label={`${t('Remove')} ${countryName(c)}`} onClick={() => set('countries', countries.filter(x => x !== c).join(', '))}><X size={12} /></button></span>)}
                  <select aria-label={t('Add a country')} value="" onChange={e => e.target.value && set('countries', [...countries, e.target.value].join(', '))}>
                    <option value="">{t('Add a country')}</option>
                    {COUNTRIES.filter(c => !countries.includes(c)).map(c => <option key={c} value={c}>{countryName(c)}</option>)}
                  </select>
                </div>
              </div>
              {inEu && (
                <>
                  <div className="ad-wiz-2">
                    <label className="ad-field"><span>{t('Who benefits from this ad')}</span><input value={form.beneficiary} maxLength={512} onChange={e => set('beneficiary', e.target.value)} placeholder={t('Business or person name')} /></label>
                    <label className="ad-field"><span>{t('Who pays for this ad')}</span><input value={form.payor} maxLength={512} onChange={e => set('payor', e.target.value)} placeholder={t('Business or person name')} /></label>
                  </div>
                  <small className="ad-muted">{t('Meta requires both names for ads shown in the European Union.')}</small>
                </>
              )}
              <div className="ad-wiz-2">
                <div className="ad-field">
                  <span>{t('Age')}</span>
                  <div className="ad-row">
                    <select className="ad-grow" aria-label={t('Minimum age')} value={form.ageMin} onChange={e => set('ageMin', e.target.value)}>{AGES.map(a => <option key={a}>{a}</option>)}</select>
                    <span className="ad-muted">{t('to')}</span>
                    <select className="ad-grow" aria-label={t('Maximum age')} value={form.ageMax} onChange={e => set('ageMax', e.target.value)}>{AGES.map(a => <option key={a} value={a}>{a === '65' ? '65+' : a}</option>)}</select>
                  </div>
                </div>
                <div className="ad-field">
                  <span>{t('Gender')}</span>
                  <div className="ad-pillset" role="radiogroup" aria-label={t('Gender')}>
                    {([['all', 'All'], ['male', 'Men'], ['female', 'Women']] as const).map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={form.gender === v} onClick={() => set('gender', v)}>{t(l)}</button>)}
                  </div>
                </div>
              </div>
              <h4>{t('Placements (where the ad shows)')}</h4>
              <div className="ad-toggle-row">
                <div><b>{t('Automatic placements (recommended)')}</b><p className="ad-muted ad-small">{t('Your ad shows in the best placements on Facebook and Instagram.')}</p></div>
                <Switch checked={form.autoPlacements} onChange={v => set('autoPlacements', v)} label={t('Automatic placements (recommended)')} />
              </div>
              {!form.autoPlacements && (
                <div className="ad-pillset" role="group" aria-label={t('Placements (where the ad shows)')}>
                  {(['facebook', 'instagram'] as const).map(v => <button key={v} type="button" aria-pressed={form.platforms.includes(v)} onClick={() => set('platforms', form.platforms.includes(v) ? form.platforms.filter(x => x !== v) : [...form.platforms, v])}>{v === 'facebook' ? <FacebookMark size={17} /> : <InstagramMark size={17} />}{v === 'facebook' ? 'Facebook' : 'Instagram'}</button>)}
                </div>
              )}
              <details className="ad-wiz-more" open>
                <summary>{t('Results and destination')} <ChevronDown size={16} /></summary>
                <div className="ad-wiz-2">
                  {form.objective !== 'OUTCOME_AWARENESS' && (
                    <label className="ad-field">
                      <span>{t('Conversation destination')}</span>
                      <select value={form.destination} onChange={e => set('destination', e.target.value as Form['destination'])}>
                        <option value="">{t('None (form or website)')}</option><option value="whatsapp">WhatsApp</option>
                        {/* Meta no longer lets apps create Messenger or Instagram lead chats. */}
                        {form.objective !== 'OUTCOME_LEADS' && <><option value="messenger">Messenger</option><option value="instagram">Instagram Direct</option></>}
                      </select>
                    </label>
                  )}
                  {!form.destination && (
                    <label className="ad-field">
                      <span>{t('Optimization goal')}</span>
                      <select value={goalOf(form)} onChange={e => set('goal', e.target.value)}>{goalsFor(form).map(g => <option key={g} value={g}>{t(GOAL_LABEL[g] ?? g)}</option>)}</select>
                    </label>
                  )}
                  {usesPixel(form) && (
                    <>
                      <label className="ad-field">
                        <span>{t('Pixel')}</span>
                        <select value={form.pixelId} onChange={e => set('pixelId', e.target.value)}><option value="">{t('No pixel')}</option>{pixels.map(p => <option key={p.meta_id} value={p.meta_id}>{p.name || p.meta_id}</option>)}</select>
                      </label>
                      <label className="ad-field">
                        <span>{t('Event to count')}</span>
                        <select value={eventOf(form)} onChange={e => set('pixelEvent', e.target.value)}>{(goalOf(form) === 'VALUE' ? ['PURCHASE'] : EVENTS[form.objective] ?? []).map(v => <option key={v} value={v}>{t(EVENT_LABEL[v])}</option>)}</select>
                      </label>
                    </>
                  )}
                  {form.objective === 'OUTCOME_LEADS' && !form.destination && (
                    <div className="ad-toggle-row"><b>{t('Instant form (lead ad)')}</b><Switch checked={form.leadAd} onChange={v => set('leadAd', v)} label={t('Instant form (lead ad)')} /></div>
                  )}
                </div>
              </details>
              <details className="ad-wiz-more">
                <summary>{t('Name and schedule')} <ChevronDown size={16} /></summary>
                <div className="ad-wiz-2">
                  <label className="ad-field"><span>{t('Ad set name')}</span><input value={form.adSetName} onChange={e => set('adSetName', e.target.value)} placeholder={`${form.campaignName} — Ad set`} /></label>
                  <label className="ad-field"><span>{t('Start')}</span><input type="datetime-local" value={form.startTime} onChange={e => set('startTime', e.target.value)} /></label>
                  <label className="ad-field"><span>{t('End (optional)')}</span><input type="datetime-local" value={form.endTime} onChange={e => set('endTime', e.target.value)} /></label>
                </div>
              </details>
            </>
          )}

          {step === 3 && (
            <>
              <div className="ad-wiz-2">
                <label className="ad-field">
                  <span>{t('Ad identity')}</span>
                  <select value={form.pageId} onChange={e => { set('pageId', e.target.value); set('postId', '') }}><option value="">{t('Choose a page')}</option>{pages.map(p => <option key={p.meta_id} value={p.meta_id}>{p.name || p.meta_id}</option>)}</select>
                </label>
                <div className="ad-field">
                  <span>{t('Format')}</span>
                  <div className="ad-pillset" role="radiogroup" aria-label={t('Format')}>
                    {([['video', 'Video', Video], ['image', 'Single image', ImageIcon]] as const).map(([v, l, Icon]) => (
                      <button key={v} type="button" role="radio" aria-checked={!fromPost && kind === v} onClick={() => { set('fromPost', false); setFormat(v); if (selectedMedia && selectedMedia.kind !== v) { set('mediaId', null); set('coverId', null) } }}><Icon size={17} />{t(l)}</button>
                    ))}
                    {canUsePost(form) && <button type="button" role="radio" aria-checked={fromPost} onClick={() => set('fromPost', true)}><FileText size={17} />{t('Existing post')}</button>}
                  </div>
                </div>
              </div>
              {fromPost && (
                <>
                  <h4>{t('Use an existing post')}</h4>
                  <PostPicker key={pageDbId ?? 'none'} pageId={pageDbId} value={form.postId} videoOnly={goalOf(form) === 'THRUPLAY'} onLoaded={onPosts} onPick={p => { setPost(p); set('postId', p.id) }} />
                  <label className="ad-field"><span>{t('Ad name')}</span><input value={form.adName} onChange={e => set('adName', e.target.value)} placeholder={`${form.campaignName} — Ad`} /></label>
                </>
              )}
              {!fromPost && <>
              <h4>{t('Creative')}</h4>
              <div className="ad-wiz-creative">
                {preview}
                <div className="ad-stack-sm">
                  <label className="ad-btn ad-upload">
                    <Upload size={16} /> {t(form.mediaId ? (kind === 'video' ? 'Change the video' : 'Change the image') : 'Upload a file')}
                    <input type="file" accept={kind === 'video' ? 'video/mp4,video/quicktime' : 'image/jpeg,image/png,image/webp'} onChange={e => void upload(e.target.files?.[0])} />
                  </label>
                  {selectedMedia?.kind === 'video' && (
                    <label className="ad-btn ad-upload">
                      <ImageIcon size={16} /> {form.coverId ? t('Cover image ready') : t('Upload a cover image')}
                      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => void upload(e.target.files?.[0], true)} />
                    </label>
                  )}
                  {media.some(m => m.kind === kind) && (
                    <select className="ad-input" aria-label={t('Choose an upload')} value={form.mediaId ?? ''} onChange={e => set('mediaId', e.target.value ? Number(e.target.value) : null)}>
                      <option value="">{t('Choose an upload')}</option>{media.filter(m => m.kind === kind).map(m => <option key={m.id} value={m.id}>{m.original_name}</option>)}
                    </select>
                  )}
                </div>
              </div>
              <label className="ad-field"><span>{t('Primary text')}</span><textarea rows={3} maxLength={2200} value={form.message} onChange={e => set('message', e.target.value)} /><Counter value={form.message} ideal={125} /></label>
              <label className="ad-field"><span>{t('Headline')}</span><input maxLength={255} value={form.headline} onChange={e => set('headline', e.target.value)} /><Counter value={form.headline} ideal={40} /></label>
              <div className="ad-wiz-2">
                {!form.destination && <label className="ad-field"><span>{t('Call to action')}</span><select value={cta} onChange={e => set('cta', e.target.value)}>{ctas.map(c => <option key={c} value={c}>{t(CTA_LABEL[c])}</option>)}</select></label>}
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
                {!wantsForm && !form.destination && <label className="ad-field"><span>{t('Website link')}</span><input type="url" dir="ltr" value={form.link} onChange={e => set('link', e.target.value)} placeholder="https://" /></label>}
                <label className="ad-field"><span>{t('Ad name')}</span><input value={form.adName} onChange={e => set('adName', e.target.value)} placeholder={`${form.campaignName} — Ad`} /></label>
              </div>
              </>}
            </>
          )}

          {step === 4 && (
            <>
              <ul className="ad-review">
                <li><span>{t('Objective')}</span><b>{objectiveLabel(form.objective)}</b></li>
                <li><span>{t('Campaign name')}</span><b>{form.campaignName}</b></li>
                <li><span>{t('Daily budget')}</span><b><bdi>{formatMoney(Number(form.dailyBudget), account.currency)}</bdi></b></li>
                <li><span>{t('Ad set')}</span><b>{countries.map(countryName).join('، ')} | <bdi dir="ltr">{form.ageMin}–{form.ageMax === '65' ? '65+' : form.ageMax}</bdi> | {t(form.gender === 'all' ? 'All' : form.gender === 'male' ? 'Men' : 'Women')}</b></li>
                <li><span>{t('Ad')}</span><b>{fromPost ? t('Existing post') : <>{t(kind === 'video' ? 'Video' : 'Single image')} | {t('Button')}: {t(form.destination ? 'Send message' : CTA_LABEL[cta])}</>}</b></li>
              </ul>
              <div className="ad-review-ad">
                {preview}
                <div><b>{page?.name ?? t('Choose a page')}</b>{!fromPost && form.headline && <p>{form.headline}</p>}<p className="ad-muted ad-small" dir="auto">{fromPost ? chosenPost?.message ?? form.postId : form.message}</p>
                  <span className="ad-row">{platforms.includes('facebook') && <FacebookMark size={26} />}{platforms.includes('instagram') && <InstagramMark size={26} />}</span></div>
              </div>
              {busy && !check && <p className="ad-muted ad-small ad-row"><ShieldCheck size={16} /> {t('Checking…')}</p>}
              {check?.ready && <div className="ad-ready"><CheckCircle2 size={26} /><div><b>{t('Ready to publish')}</b><p>{t('Everything is ready. The campaign will be created paused.')}</p></div></div>}
              {check && check.missing.length > 0 && <div className="ad-note ad-note-warn"><b>{t('Complete these first')}</b><ul className="ad-issues">{check.missing.map((m, i) => <li key={i}>{m.message}</li>)}</ul></div>}
              {check && check.permissions.missing.length > 0 && <p className="ad-note ad-note-warn">{t('Missing Meta permissions')}: {check.permissions.missing.join(', ')}</p>}
              {check && check.warnings.length > 0 && <ul className="ad-issues ad-muted">{check.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
            </>
          )}
          <ErrorNote error={error} />
        </div>
      </div>

      <div className="ad-row ad-row-between ad-wrap ad-wiz-foot">
        <div className="ad-row">
          {step === 0 ? <button className="ad-btn" onClick={onClose}>{t('Cancel')}</button> : <button className="ad-btn" onClick={() => setStep(v => v - 1)} disabled={busy}><ChevronRight size={16} className="ad-flip-rtl" /> {t('Previous')}</button>}
          {step > 0 && <button className="ad-btn ad-btn-quiet" onClick={onSaveDraft} disabled={busy || !form.campaignName.trim()} title={t('Save as draft')}><Save size={15} /> <span className="ad-hide-sm">{t('Save as draft')}</span></button>}
        </div>
        <div className="ad-row">
          {step === 4 && !check?.ready && <button className="ad-btn" onClick={validate} disabled={busy}>{t('Check again')}</button>}
          {step < 4
            ? <button className="ad-btn ad-btn-primary" onClick={() => setStep(v => v + 1)} disabled={!canNext || busy}>{t('Next')} <ChevronLeft size={16} className="ad-flip-rtl" /></button>
            : <button className="ad-btn ad-btn-primary" onClick={publish} disabled={busy || !check?.ready}><Rocket size={16} /> {t('Publish the campaign')}</button>}
        </div>
      </div>
    </Modal>
  )
}

/** Meta cuts longer text in the feed, so the count is a guide and not a limit. */
function Counter({ value, ideal }: { value: string; ideal: number }) {
  return <small className={`ad-count ${value.length > ideal ? 'is-over' : ''}`} dir="ltr" title={t('Longer text may be cut off in the feed')}>{formatNumber(value.length)}/{ideal}</small>
}
