import { useRef, useState } from 'react';
import { File, LayoutTemplate, Sparkles } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { generateBuilderDraft, BUILDER_CREDIT_COSTS } from '../../backend/aiBuilders';
import { backendError } from '../../backend/firebase';
import { useUILanguage } from '../../i18n/display';
import { createPageAsset } from '../page-templates';
import { initializeTemplateAsset } from '../system-template-assets';
import { templateArabicDesign, type ManagedTemplate } from './managed-template';
import { AdminSelect } from './AdminSelect';
import { useHubCopy } from './hub-copy';
import './template-hub.css';

export function TemplateCreationChoice({ blank, presets, choose, close }: { blank: ManagedTemplate; presets: ManagedTemplate[]; choose: (value: ManagedTemplate) => void; close: () => void }) {
  const c = useHubCopy(), language = useUILanguage(), reduce = useReducedMotion();
  const [mode, setMode] = useState<'blank' | 'templates' | 'ai'>('blank'), [preset, setPreset] = useState(''), [brief, setBrief] = useState('');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), lock = useRef(false);
  const candidates = presets.filter(template => template.category === blank.category);
  async function start() {
    if (lock.current) return;
    if (mode === 'blank') { choose(blank); return; }
    if (mode === 'templates') {
      const selected = candidates.find(template => template.id === preset);
      if (!selected) return;
      const copy = structuredClone(selected) as ManagedTemplate & { ownerUid?: string; ownerName?: string; ownerEmail?: string };
      delete copy.ownerUid; delete copy.ownerName; delete copy.ownerEmail;
      choose({ ...copy, pageTemplate: copy.pageTemplate ? { ...copy.pageTemplate, id: blank.id } : undefined, builder_document_ar: templateArabicDesign(selected), id: blank.id, updated: '', active: false, status: 'Draft', popularity: 0 }); return;
    }
    lock.current = true; setBusy(true); setError('');
    try {
      const kind = blank.category === 'Funnels' ? 'funnel' : 'website';
      const generated = await generateBuilderDraft(kind, `Language: ${language}. Template category: ${blank.category}. ${brief.trim()}`);
      const document = ['Funnels', 'Websites', 'Forms', 'Landing Pages'].includes(blank.category) ? createPageAsset(blank.category === 'Forms' ? 'form' : kind, generated.headline).document : undefined;
      if (document?.pages[0]) { document.pages[0].headline = generated.headline; document.pages[0].subheadline = generated.description; document.pages[0].cta = generated.cta; }
      choose(initializeTemplateAsset({ ...blank, name: generated.headline.slice(0, 180), description: generated.description.slice(0, 2000), content: { ...blank.content, headline: generated.headline, steps: generated.benefits.length ? generated.benefits : blank.content.steps, settings: { ...blank.content.settings, language } }, builderDocument: document }));
    } catch (cause) { setError(backendError(cause)); }
    finally { lock.current = false; setBusy(false); }
  }
  return <motion.section className="adm-workspace adm-live" initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }}>
    <div className="alm-page-head"><h1>{c('create')}</h1></div>
    <div className="hub-mode-grid" role="group" aria-label={c('create')}>
      {([{ id: 'blank', icon: File }, { id: 'templates', icon: LayoutTemplate }, { id: 'ai', icon: Sparkles }] as const).map(({ id, icon: Icon }) => <button key={id} className="alm-button" disabled={busy} aria-pressed={mode === id} onClick={() => { setMode(id); setError(''); }}><Icon size={24}/>{c(id)}</button>)}
    </div>
    <div className="hub-checkout" style={{ marginBlock: 24 }}>
      {mode === 'templates' && <AdminSelect label={c('templates')} value={preset} onChange={setPreset} options={[{ value: '', label: c('templates') }, ...candidates.map(template => ({ value: template.id, label: template.name }))]}/>}
      {mode === 'ai' && <><p className="hub-note">{c('aiNote')} · {BUILDER_CREDIT_COSTS[blank.category === 'Funnels' ? 'funnel' : 'website']}</p><label>{c('brief')}<textarea maxLength={4000} rows={5} value={brief} onChange={e => setBrief(e.target.value)}/></label></>}
      {error && <p role="alert">{error}</p>}
      <div className="hub-actions"><button className="alm-button" disabled={busy} onClick={close}>{c('cancel')}</button><button className="alm-button primary" disabled={busy || mode === 'ai' && brief.trim().length < 10 || mode === 'templates' && !preset} onClick={() => void start()}>{busy ? '…' : c(mode === 'ai' ? 'generate' : 'confirm')}</button></div>
    </div>
  </motion.section>;
}
