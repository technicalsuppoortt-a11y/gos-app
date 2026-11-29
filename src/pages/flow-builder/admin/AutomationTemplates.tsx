import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Copy, Pencil, Plus, Trash2, Workflow } from 'lucide-react'
import { AutomationLoading } from '../../AutomationLoading'
import { formatDisplayMessage, translateText, useUILanguage } from '../../../i18n/display'
import { deleteAdminTemplate, saveAdminTemplate, useTemplateLibrary, type OwnedTemplate } from '../../../backend/templateOwnership'
import { deleteManagedTemplate, saveManagedTemplate } from '../../../backend/adminManagement'
import type { ManagedTemplate } from '../../admin/managed-template'
import { FlowCanvas } from '../canvas/FlowCanvas'
import { cleanGraph, withCoordinates } from '../canvas/tree'
import { BUILT_IN_TEMPLATES, TEMPLATE_CATEGORIES } from '../templates/builtIn'
import type { Graph } from '../types'
import '../flowBuilder.css'
import '../builderPage.css'
import '../templates/templates.css'
import './automationTemplates.css'

/** "mine" = an admin's templates (their users see them); "system" = the super admin's platform library (every workspace sees them). */
export type AutomationTemplateScope = 'mine' | 'system'
const base = (scope: AutomationTemplateScope) => scope === 'system' ? '/super-admin/automation-templates' : '/admin/automation-templates'
const isFlow = (t: ManagedTemplate) => t.category === 'Automations' && !!t.flowTemplate
const emptyGraph = (): Graph => ({ triggers: [], rootId: null, nodes: {}, coordinates: {}, limits: null })

export function AutomationTemplateList({ scope }: { scope: AutomationTemplateScope }) {
  const lang = useUILanguage()
  const ar = lang.startsWith('ar')
  const navigate = useNavigate()
  const { templates, loading, error } = useTemplateLibrary(scope)
  const list = useMemo(() => templates.filter(isFlow).sort((a, b) => String(b.updated).localeCompare(String(a.updated))), [templates])
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')

  const remove = async (t: OwnedTemplate) => {
    if (!window.confirm(formatDisplayMessage('Delete “{{0}}”? Workspaces that already used it keep their copy.', t.title_en || t.name))) return
    setBusy(t.id); setFailure('')
    try { await (scope === 'system' ? deleteManagedTemplate(t.id) : deleteAdminTemplate(t.id)) } catch (e) { setFailure((e as Error).message) } finally { setBusy('') }
  }
  const date = (iso?: string) => { const d = new Date(iso || ''); return isNaN(d.getTime()) ? '' : d.toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' }) }

  return (
    <div className="fb-root fbat-page" dir={ar ? 'rtl' : 'ltr'}>
      <main className="fbp-list">
        <header className="fbp-list-head">
          <div>
            <h1>{translateText('Automation templates')}</h1>
            <p className="fb-muted">{translateText(scope === 'system' ? 'Published templates show in every workspace’s template library.' : 'Published templates show in your users’ template library, next to the platform templates.')}</p>
          </div>
          <button type="button" className="fb-btn fb-btn-primary fbp-icon-text" onClick={() => navigate(`${base(scope)}/new`)}><Plus size={16} />{translateText('New template')}</button>
        </header>
        {(error || failure) && <p className="fb-error" role="alert">{failure || error}</p>}
        {loading && <AutomationLoading label={translateText('Loading…')} />}
        {!loading && !list.length && (
          <section className="fbp-empty">
            <span className="fbp-empty-icon"><Workflow size={26} /></span>
            <h2>{translateText('No automation templates yet')}</h2>
            <p className="fb-muted">{formatDisplayMessage('Users already see the {{0}} built-in templates. Add your own, or start from a built-in one and change it.', BUILT_IN_TEMPLATES.length)}</p>
            <button type="button" className="fb-btn fb-btn-primary fbp-icon-text" onClick={() => navigate(`${base(scope)}/new`)}><Plus size={16} />{translateText('New template')}</button>
          </section>
        )}
        {list.length > 0 && (
          <ul className="fbp-rows">
            {list.map(t => (
              <li key={t.id} className="fbat-row">
                <span className="fbc-tile"><Workflow size={16} /></span>
                <span className="fbat-names"><b dir="auto">{ar ? t.title_ar || t.title_en || t.name : t.title_en || t.name}</b><small dir="auto">{ar ? t.description_ar || t.description_en || t.description : t.description_en || t.description}</small></span>
                <span className="fbt-tag">{translateText(t.flowTemplate?.category || 'Other')}</span>
                <span className={`fbp-status ${t.status === 'Draft' || t.active === false ? 'is-draft' : 'is-live'}`}><i />{translateText(t.status === 'Draft' || t.active === false ? 'Draft' : 'Published')}</span>
                <span className="fbp-date">{date(t.updated) && formatDisplayMessage('Updated {{0}}', date(t.updated))}</span>
                <button type="button" className="fbc-icon-btn" aria-label={translateText('Edit')} title={translateText('Edit')} onClick={() => navigate(`${base(scope)}/${encodeURIComponent(t.id)}/edit`)}><Pencil size={16} /></button>
                <button type="button" className="fbc-icon-btn" aria-label={translateText('Delete')} title={translateText('Delete')} disabled={busy === t.id} onClick={() => remove(t)}><Trash2 size={16} /></button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  )
}

type Draft = { nameEn: string; nameAr: string; descEn: string; descAr: string; category: string; published: boolean; graph: Graph; graphAr: Graph | null }
const blankDraft = (): Draft => ({ nameEn: '', nameAr: '', descEn: '', descAr: '', category: TEMPLATE_CATEGORIES[0], published: false, graph: emptyGraph(), graphAr: null })

export function AutomationTemplateEditor({ scope }: { scope: AutomationTemplateScope }) {
  const ar = useUILanguage().startsWith('ar')
  const navigate = useNavigate()
  const { templateId } = useParams()
  const { templates, loading } = useTemplateLibrary(scope)
  const existing = templateId ? templates.find(t => t.id === templateId) : undefined
  const [draft, setDraft] = useState<Draft | null>(templateId ? null : blankDraft())
  const [lang, setLang] = useState<'en' | 'ar'>('en')
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  // Fill the form once the saved template arrives.
  useEffect(() => {
    if (draft || !existing) return
    const f = existing.flowTemplate
    setDraft({
      nameEn: existing.title_en || existing.name, nameAr: existing.title_ar || '', descEn: existing.description_en || existing.description || '', descAr: existing.description_ar || '',
      category: f?.category || 'Other', published: existing.status !== 'Draft' && existing.active !== false,
      graph: cleanGraph(f?.graph) ?? emptyGraph(), graphAr: cleanGraph(f?.graph_ar),
    })
  }, [existing, draft])

  const update = (patch: Partial<Draft>) => { setDraft(d => d && { ...d, ...patch }); setDirty(true); setNotice(null) }
  const startFrom = (id: string) => {
    const b = BUILT_IN_TEMPLATES.find(t => t.id === id)
    update(b ? { nameEn: b.name.en, nameAr: b.name.ar, descEn: b.description.en, descAr: b.description.ar, category: b.category, graph: structuredClone(b.graph.en), graphAr: structuredClone(b.graph.ar) } : { ...blankDraft(), published: draft?.published ?? false })
  }
  const back = () => { if (!dirty || window.confirm(translateText('Leave without saving? Your changes will be lost.'))) navigate(base(scope)) }

  const save = async () => {
    if (!draft) return
    if (!draft.nameEn.trim()) { setNotice({ tone: 'error', text: 'Enter the English name.' }); return }
    setBusy(true); setNotice(null)
    const id = existing?.id || templateId || `flow-${crypto.randomUUID()}`
    const now = new Date().toISOString()
    const template: ManagedTemplate = {
      ...(existing ?? {}),
      id, name: draft.nameEn.trim(), description: draft.descEn.trim(), category: 'Automations',
      industry: existing?.industry || 'General', goal: existing?.goal || 'Automation', source: 'official', tags: [draft.category],
      updated: now, popularity: existing?.popularity ?? 0, color: existing?.color || '#7C3AED',
      content: { headline: draft.nameEn.trim(), steps: [], settings: { enabled: true, language: 'en' } },
      title_en: draft.nameEn.trim(), title_ar: draft.nameAr.trim(), description_en: draft.descEn.trim(), description_ar: draft.descAr.trim(),
      status: draft.published ? 'Published' : 'Draft', active: draft.published,
      flowTemplate: { graph: withCoordinates(draft.graph), graph_ar: draft.graphAr ? withCoordinates(draft.graphAr) : null, category: draft.category },
    }
    try {
      await (scope === 'system' ? saveManagedTemplate(template) : saveAdminTemplate(template))
      setDirty(false)
      setNotice({ tone: 'ok', text: 'Template saved' })
      if (!templateId) navigate(`${base(scope)}/${encodeURIComponent(id)}/edit`, { replace: true })
    } catch (e) {
      setNotice({ tone: 'error', text: (e as Error).message })
    } finally { setBusy(false) }
  }

  if (!draft) return <div className="fb-root fbat-page"><main className="fbp-loading">{loading ? <AutomationLoading label={translateText('Loading…')} /> : <p className="fb-error">{translateText('This template was not found.')}</p>}</main></div>

  const graph = lang === 'ar' ? draft.graphAr : draft.graph
  return (
    <div className="fb-root fbat-editor" dir={ar ? 'rtl' : 'ltr'}>
      <header className="fbp-bar">
        <button type="button" className="fb-btn fb-btn-ghost fbp-icon-text" onClick={back}><ArrowLeft size={16} className="fbp-flip" />{translateText('Automation templates')}</button>
        <span aria-hidden="true" className="fb-muted">/</span>
        <b className="fbat-title" dir="auto">{(ar ? draft.nameAr : '') || draft.nameEn || translateText('New template')}</b>
        <span className="fb-spacer" />
        {notice && <span className={`fb-notice tone-${notice.tone}`} role="status">{translateText(notice.text)}</span>}
        <span className="fbp-switch-wrap">
          <span className={draft.published ? '' : 'is-on'}>{translateText('Draft')}</span>
          <button type="button" className={`fbp-switch${draft.published ? ' is-on' : ''}`} aria-pressed={draft.published} aria-label={translateText(scope === 'system' ? 'Published to workspaces' : 'Published to your users')} onClick={() => update({ published: !draft.published })}><i /></button>
          <span className={draft.published ? 'is-on' : ''}>{translateText(scope === 'system' ? 'Published to workspaces' : 'Published to your users')}</span>
        </span>
        <button type="button" className="fb-btn fb-btn-primary" onClick={save} disabled={busy}>{busy ? translateText('Saving…') : translateText('Save template')}</button>
      </header>
      <div className="fbat-body">
        <aside className="fbat-side">
          <h2>{translateText('Template details')}</h2>
          {!templateId && (
            <label>{translateText('Start from')}
              <select defaultValue="" onChange={e => startFrom(e.target.value)}>
                <option value="">{translateText('Blank flow')}</option>
                {BUILT_IN_TEMPLATES.map(t => <option key={t.id} value={t.id}>{ar ? t.name.ar : t.name.en}</option>)}
              </select>
            </label>
          )}
          <div className="fbat-pair">
            <label>{translateText('Name (English)')}<input dir="ltr" value={draft.nameEn} onChange={e => update({ nameEn: e.target.value })} maxLength={180} /></label>
            <label>{translateText('Name (Arabic)')}<input dir="rtl" value={draft.nameAr} onChange={e => update({ nameAr: e.target.value })} maxLength={180} /></label>
          </div>
          <label>{translateText('Description (English)')}<textarea dir="ltr" rows={3} value={draft.descEn} onChange={e => update({ descEn: e.target.value })} /></label>
          <label>{translateText('Description (Arabic)')}<textarea dir="rtl" rows={3} value={draft.descAr} onChange={e => update({ descAr: e.target.value })} /></label>
          <label>{translateText('Category')}
            <select value={draft.category} onChange={e => update({ category: e.target.value })}>
              {Array.from(new Set([...TEMPLATE_CATEGORIES, 'Other', draft.category])).map(c => <option key={c} value={c}>{translateText(c)}</option>)}
            </select>
          </label>
          <p className="fbat-note">{translateText('A workspace that picks this template gets its own draft copy. Later edits here change new copies only.')}</p>
        </aside>
        <section className="fbat-flow">
          <div className="fbat-flow-bar">
            <b>{translateText('Flow')}</b>
            <div className="fbat-langs" role="tablist" aria-label={translateText('Flow language')}>
              <button type="button" role="tab" aria-selected={lang === 'en'} onClick={() => setLang('en')}>{translateText('English messages')}</button>
              <button type="button" role="tab" aria-selected={lang === 'ar'} onClick={() => setLang('ar')}>{translateText('Arabic messages')}</button>
            </div>
            <span className="fb-spacer" />
            {lang === 'ar' && draft.graphAr && <button type="button" className="fb-btn fb-btn-secondary" onClick={() => { if (window.confirm(translateText('Replace the Arabic flow with a copy of the English one?'))) update({ graphAr: structuredClone(draft.graph) }) }}>{translateText('Copy English flow')}</button>}
          </div>
          {graph
            ? <FlowCanvas key={lang} graph={graph} onChange={g => update(lang === 'ar' ? { graphAr: g } : { graph: g })} />
            : (
              <div className="fbat-no-ar">
                <p>{translateText('No Arabic flow yet. Arabic workspaces get the English flow until you add one.')}</p>
                <button type="button" className="fb-btn fb-btn-primary fbp-icon-text" onClick={() => update({ graphAr: structuredClone(draft.graph) })}><Copy size={16} />{translateText('Start from the English flow')}</button>
              </div>
            )}
        </section>
      </div>
    </div>
  )
}
