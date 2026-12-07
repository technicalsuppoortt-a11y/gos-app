import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronDown, Eye, FileText, Plus, RotateCcw, ShieldCheck } from 'lucide-react';
import { sanitizeStaticPageSlug, staticPageKinds, staticPageStarter, type StaticPageContent, type StaticPageKind } from '../static-pages';
import { staticPageUIText } from '../static-page-ui-text';
import { StaticPageDialog, StaticPageDocument, StaticPagePreviewDialog } from '../StaticPageUI';
import { useUILanguage } from '../../i18n/display';
import { Card, Field } from './primitives';
import type { FormProps } from './TypeForms';
import type { Product } from './model';
import { KnowledgeResourcePickerButton } from '../../components/business-assets/BusinessAssetPickers';
import '../static-pages.css';

export function ProductStaticPages({ config, configure, editing, product }: FormProps) {
  const language = useUILanguage(), text = staticPageUIText(language);
  const pages = config.staticPages || [];
  const starters = useMemo(() => staticPageKinds.map(kind => staticPageStarter(kind, language)), [language]);
  const [expanded, setExpanded] = useState<StaticPageKind | null>(pages.find(page => page.enabled)?.kind || null);
  const [preview, setPreview] = useState<StaticPageKind | null>(null), [reset, setReset] = useState<StaticPageKind | null>(null);
  const update = (page: StaticPageContent, patch: Partial<StaticPageContent>) => configure({ staticPages: pages.map(current => current.id === page.id ? { ...current, ...patch } : current) });
  const previewPage = pages.find(page => page.kind === preview) || starters.find(page => page.kind === preview);
  return <Card title={text.pages} className="sp-settings-card">
    <div className="sp-settings-intro" dir={language.startsWith('ar') ? 'rtl' : 'ltr'}><span className="sp-settings-icon"><ShieldCheck size={24}/></span><div><h3>{text.overview}</h3><p>{text.intro}</p><small>{pages.filter(page => page.enabled).length} / 5 {text.enabledCount}</small></div></div>
    <div className="sp-settings-list" dir={language.startsWith('ar') ? 'rtl' : 'ltr'}>{starters.map(starter => {
      const page = pages.find(current => current.kind === starter.kind), enabled = !!page?.enabled, isOpen = expanded === starter.kind;
      const toggle = () => { if (page) update(page, { enabled: !enabled }); else configure({ staticPages: [...pages, { ...starter, enabled: true }] }); if (!enabled) setExpanded(starter.kind); };
      return <section key={starter.kind} className={`sp-page-card ${enabled ? 'is-enabled' : ''}`}>
        <header className="sp-page-card-heading"><span className="sp-page-card-icon"><FileText size={20}/></span><button type="button" className="sp-page-expand" aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : starter.kind)}><strong>{page?.title || starter.title}</strong><small><span className={`sp-status-dot ${enabled ? 'on' : ''}`}/>{enabled ? text.enabled : text.disabled}</small></button><button type="button" className="sp-icon-button" aria-label={`${text.preview} · ${page?.title || starter.title}`} onClick={() => setPreview(starter.kind)}><Eye size={18}/></button><button type="button" role="switch" aria-label={starter.title} aria-checked={enabled} disabled={!editing} className="sp-switch" onClick={toggle}><span/></button><button type="button" className="sp-icon-button sp-expand-chevron" aria-label={text.edit} aria-expanded={isOpen} onClick={() => setExpanded(isOpen ? null : starter.kind)}><ChevronDown size={17}/></button></header>
        {isOpen && <div className="sp-page-card-body">{page ? <>
          <div className="sp-editor-fields"><Field label={text.title}><input dir="auto" disabled={!editing} required={enabled} value={page.title} onChange={event => update(page, { title: event.target.value })}/></Field><Field label={text.slug}><div className="sp-slug-field"><span aria-hidden="true">?page=</span><input dir="ltr" autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={!editing} required={enabled} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" value={page.slug} onChange={event => update(page, { slug: sanitizeStaticPageSlug(event.target.value) })} onBlur={event => update(page, { slug: sanitizeStaticPageSlug(event.target.value, true) })}/></div><small className="sp-slug-preview" dir="ltr">?page={encodeURIComponent(sanitizeStaticPageSlug(page.slug, true))}</small></Field></div>
          <Field label={text.body} hint={text.hint}><textarea className="sp-content-textarea" dir="auto" disabled={!editing} required={enabled} value={page.body} onChange={event => update(page, { body: event.target.value })}/></Field>
          <div className="sp-editor-actions"><button type="button" className="sp-button" disabled={!editing} onClick={() => update(page, { body: `${page.body.trimEnd()}\n\n${text.newSection}\n${text.newBody}` })}><Plus size={15}/>{text.add}</button><KnowledgeResourcePickerButton disabled={!editing} onSelect={(res, plain) => update(page, { title: res.name || page.title, body: plain })}/><button type="button" className="sp-button sp-text-button" disabled={!editing} onClick={() => setReset(starter.kind)}><RotateCcw size={15}/>{text.reset}</button><button type="button" className="sp-button sp-primary" onClick={() => setPreview(starter.kind)}><Eye size={16}/>{text.preview}</button></div>
        </> : <div className="sp-starter-cue"><p>{text.starter}</p><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><KnowledgeResourcePickerButton disabled={!editing} onSelect={(res, plain) => { configure({ staticPages: [...pages, { ...starter, title: res.name || starter.title, body: plain, enabled: true }] }); setExpanded(starter.kind); }}/><button type="button" className="sp-button" onClick={() => setPreview(starter.kind)}><Eye size={16}/>{text.preview}</button></div></div>}</div>}
      </section>;
    })}</div><p className="sp-save-hint">{text.savedHint}</p>
    {previewPage && <StaticPagePreviewDialog title={previewPage.title} page={previewPage} brand={product.name} close={() => setPreview(null)}/>}
    {reset && <StaticPageDialog title={text.reset} close={() => setReset(null)}><div className="sp-delete-body"><p>{text.resetWarning}</p></div><footer className="sp-dialog-actions"><button type="button" className="sp-button" onClick={() => setReset(null)}>{text.cancel}</button><button type="button" className="sp-button sp-primary" onClick={() => { const page = pages.find(current => current.kind === reset), starter = starters.find(current => current.kind === reset); if (page && starter) update(page, { body: starter.body }); setReset(null); }}>{text.reset}</button></footer></StaticPageDialog>}
  </Card>;
}

/** Keep checkout mounted and preserve its URL state while visitors read a page. */
export function ProductStaticPageView({ product }: { product: Product }) {
  const language = useUILanguage(), text = staticPageUIText(language);
  const [params, setParams] = useSearchParams();
  const pages = (product.config?.staticPages || []).filter(page => page.enabled);
  const slug = params.get('page'), page = pages.find(current => current.slug === slug);
  const close = () => setParams(current => { const next = new URLSearchParams(current); next.delete('page'); return next; });
  if (!pages.length && !slug) return null;
  return <div className="sp-product-pages" dir={language.startsWith('ar') ? 'rtl' : 'ltr'}>
    {slug && <StaticPageDocument key={page?.id || slug} focus page={page || { title: text.unavailable, body: '' }} brand={product.name} back={<button type="button" className="sp-button sp-document-back" onClick={close}>{text.back}</button>}/>}
    <nav className="static-page-links" aria-label={text.pages}>{pages.map(item => {
      const next = new URLSearchParams(params); next.set('page', item.slug);
      return <a key={item.id} href={`?${next}`} aria-current={page?.id === item.id ? 'page' : undefined} onClick={event => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault(); setParams(next); window.scrollTo({ top: 0, behavior: 'auto' });
      }}>{item.title}</a>;
    })}</nav>
  </div>;
}
