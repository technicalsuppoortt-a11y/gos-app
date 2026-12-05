import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FileText, Monitor, Smartphone, Tablet, Trash2, X } from 'lucide-react';
import { translateText, useUILanguage } from '../i18n/display';
import { staticPageUIText } from './static-page-ui-text';
import type { StaticPageContent } from './static-pages';
import './static-pages.css';

export function StaticPageDialog({ title, children, close, wide = false, className = '' }: { title: string; children: ReactNode; close: () => void; wide?: boolean; className?: string }) {
  const language = useUILanguage(), id = useId();
  const root = useRef<HTMLDivElement>(null), closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; }, [close]);
  useEffect(() => {
    const prior = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; root.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); closeRef.current(); }
      if (event.key !== 'Tab') return;
      const items = Array.from(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),[tabindex="0"]') || []).filter(item => item.getClientRects().length);
      const first = items[0], last = items.at(-1);
      if (event.shiftKey && (document.activeElement === first || document.activeElement === root.current)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === root.current)) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener('keydown', key, true);
    return () => { document.body.style.overflow = overflow; window.removeEventListener('keydown', key, true); if (prior?.isConnected) prior.focus({ preventScroll: true }); };
  }, []);
  return createPortal(<div className="sp-dialog-backdrop" dir={language.startsWith('ar') ? 'rtl' : 'ltr'} onMouseDown={event => { if (event.target === event.currentTarget) close(); }}><div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id} className={`sp-dialog ${wide ? 'sp-dialog-wide' : ''} ${className}`}><header className="sp-dialog-heading"><h2 id={id}>{title}</h2><button type="button" className="sp-icon-button" aria-label={translateText('Close dialog')} onClick={close}><X size={20}/></button></header>{children}</div></div>, document.body);
}

export function DeletePageDialog({ name, close, confirm, canDelete = true }: { name: string; close: () => void; confirm: () => unknown; canDelete?: boolean }) {
  const text = staticPageUIText(useUILanguage());
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const lock = useRef(false);
  const dismiss = () => { if (!lock.current) close(); };
  return <StaticPageDialog title={text.deletePage} close={dismiss}><div className="sp-delete-body"><span className="sp-delete-icon"><Trash2 size={25}/></span><h3 dir="auto">{name}</h3><p>{text.warning}</p>{!canDelete && <p>{text.keepOne}</p>}{error && <p className="sp-delete-error" role="alert">{error}</p>}</div><footer className="sp-dialog-actions"><button type="button" className="sp-button" disabled={busy} onClick={dismiss}>{text.cancel}</button><button type="button" className="sp-button sp-danger" disabled={busy || !canDelete} aria-busy={busy} onClick={async () => {
    if (lock.current || !canDelete) return;
    lock.current = true; setBusy(true); setError('');
    try { await confirm(); close(); } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); } finally { lock.current = false; setBusy(false); }
  }}><Trash2 size={16}/>{text.remove}{busy && '…'}</button></footer></StaticPageDialog>;
}

export function StaticPageDocument({ page, brand, back, focus = false }: { page: Pick<StaticPageContent, 'title' | 'body'>; brand?: string; back?: ReactNode; focus?: boolean }) {
  const language = useUILanguage(), text = staticPageUIText(language), id = useId();
  const article = useRef<HTMLElement>(null);
  useEffect(() => { if (focus) article.current?.focus({ preventScroll: true }); }, [focus, page.title]);
  const sections = page.body.split(/\n\s*\n/).filter(section => section.trim());
  return <article ref={article} tabIndex={focus ? -1 : undefined} className="static-page-document" aria-labelledby={`${id}-title`} dir={language.startsWith('ar') ? 'rtl' : 'ltr'}>
    <header className="sp-document-hero">{back}<div className="sp-document-brand"><FileText size={17}/><span>{brand || text.pages}</span></div><h1 id={`${id}-title`} dir="auto">{page.title}</h1><div className="sp-hero-rule"/></header>
    <div className="sp-document-grid">{sections.length > 1 && <nav className="sp-document-toc" aria-label={text.contents}><b>{text.contents}</b>{sections.map((section, index) => <a key={index} href={`#${id}-${index}`}>{section.split('\n')[0]}</a>)}</nav>}
      <div className="sp-document-sections">{sections.length ? sections.map((section, index) => { const [heading, ...body] = section.split('\n'); return <section key={index} id={`${id}-${index}`}><span className="sp-section-number">{String(index + 1).padStart(2, '0')}</span><div className="sp-section-copy"><h2 dir="auto">{heading}</h2><p dir="auto">{body.join('\n')}</p></div></section>; }) : <p>{text.empty}</p>}</div>
    </div>
  </article>;
}

export function StaticPagePreviewDialog({ title, page, brand, children, close }: { title: string; page?: Pick<StaticPageContent, 'title' | 'body'>; brand?: string; children?: ReactNode | ((device: 'desktop' | 'tablet' | 'mobile') => ReactNode); close: () => void }) {
  const text = staticPageUIText(useUILanguage()), [device, setDevice] = useState('desktop');
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => { stage.current?.scrollTo({ top: 0, left: 0, behavior: 'instant' }); }, [device]);
  return <StaticPageDialog title={`${text.preview} · ${title}`} close={close} wide><div className="sp-preview-toolbar"><div><span className="sp-draft-dot"/>{text.draft}<small>{text.unsaved}</small></div><div className="sp-device-controls">{[[Monitor, 'desktop', text.desktop], [Tablet, 'tablet', text.tablet], [Smartphone, 'mobile', text.mobile]].map(([Icon, key, label]) => { const DeviceIcon = Icon as typeof Monitor; return <button type="button" key={String(key)} className="sp-icon-button" aria-pressed={device === key} aria-label={String(label)} onClick={() => setDevice(String(key))}><DeviceIcon size={18}/></button>; })}</div></div><div ref={stage} className="sp-preview-stage"><div className={`sp-preview-frame ${device}`}>{page ? <StaticPageDocument page={page} brand={brand}/> : typeof children === 'function' ? children(device as 'desktop' | 'tablet' | 'mobile') : children}</div></div></StaticPageDialog>;
}
