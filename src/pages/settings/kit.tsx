import { useUILanguage, translateText, localizeNode } from '../../i18n/display';
import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';

export function Toggle({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  useUILanguage();
  return <button type="button" role="switch" aria-checked={checked} aria-label={translateText(label)} disabled={disabled} className={`st-toggle${checked ? ' on' : ''}`} onClick={() => onChange(!checked)}><span/></button>;
}
export function Badge({ children, tone = 'green' }: { children: ReactNode; tone?: string }) {
  useUILanguage(); return <span className={`st-badge ${tone}`}>{localizeNode(children)}</span>; }
export function Card({ id, title, description, action, children, className = '' }: { id?: string; title?: string; description?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  useUILanguage();
  const headingId = useId();
  return <section id={id} aria-labelledby={title ? headingId : undefined} className={`st-card ${className}`}>{localizeNode(title && <div className="st-card-heading"><div><h3 id={headingId}>{localizeNode(title)}</h3>{localizeNode(description && <p>{localizeNode(description)}</p>)}</div>{localizeNode(action)}</div>)}{localizeNode(children)}</section>;
}
export function Modal({
  title,
  children,
  close,
  disableBackdropClose = false,
  disableEscapeClose = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  disableBackdropClose?: boolean;
  disableEscapeClose?: boolean;
}) {
  useUILanguage();
  const ref = useRef<HTMLDivElement>(null), titleId = useId();
  const closeRef = useRef(close);
  const disableEscapeRef = useRef(disableEscapeClose);
  useEffect(() => {
    closeRef.current = close;
    disableEscapeRef.current = disableEscapeClose;
  }, [close, disableEscapeClose]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () => Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]') ?? []);
    const initialTarget =
      ref.current?.querySelector<HTMLElement>('[autofocus],input:not([type="hidden"]):not(:disabled),textarea:not(:disabled)') ??
      focusable()[0];
    initialTarget?.focus();
    const before = document.body.style.overflow; document.body.style.overflow = 'hidden';
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !disableEscapeRef.current) closeRef.current();
      if (e.key === 'Tab') {
        const items = focusable(), first = items[0], last = items.at(-1);
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener('keydown', key);
    return () => { document.body.style.overflow = before; document.removeEventListener('keydown', key); previous?.focus(); };
  }, []);
  return (
    <div
      className="st-modal-scrim"
      onMouseDown={e => {
        if (!disableBackdropClose && e.target === e.currentTarget) close();
      }}
    >
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} className="st-modal">
        <div className="st-modal-heading">
          <h2 id={titleId}>{localizeNode(title)}</h2>
          <button className="st-icon-button" aria-label={translateText("Close dialog")} onClick={close}>
            <X size={18}/>
          </button>
        </div>
        {localizeNode(children)}
      </div>
    </div>
  );
}
export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  useUILanguage(); return <label className={`st-field ${className}`.trim()}><span>{localizeNode(label)}</span>{localizeNode(children)}</label>; }
export function PanelHeading({ title, description }: { title: string; description: string }) {
  useUILanguage(); return <div className="st-panel-heading"><h2>{localizeNode(title)}</h2><p>{localizeNode(description)}</p></div>; }
