import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';
import { AssetAsyncButton } from './AssetAsyncButton';
import { translateText, useUILanguage } from '../i18n/display';
import { useAnchoredMenu } from './useAnchoredMenu';
import './static-pages.css';

export function AssetOptionsMenu({ label, actions }: { label: string; actions: { label: string; onSelect: () => unknown }[] }) {
  const language = useUILanguage();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), lock = useRef(false);
  const { trigger, popup, style } = useAnchoredMenu(open, () => setOpen(false), busy);
  return <div className="crm-options"><button type="button" ref={trigger} className="crm-options-trigger" aria-label={translateText(label)} aria-haspopup="menu" aria-expanded={open} disabled={busy} onClick={event => { event.stopPropagation(); setOpen(value => !value); }} onKeyDown={event => { if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); setOpen(true); } }}><MoreHorizontal size={16}/></button>{open && createPortal(<div ref={popup} role="menu" dir={language.startsWith('ar') ? 'rtl' : 'ltr'} className="sp-action-menu" aria-label={translateText(label)} style={style}>{actions.map(action => <AssetAsyncButton type="button" role="menuitem" key={action.label} disabled={busy} data-danger={/delete/i.test(action.label) || undefined} busyText={/publish/i.test(action.label) ? 'Publishing...' : /create|duplicate/i.test(action.label) ? 'Creating...' : 'Saving...'} onClick={async () => {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try { await action.onSelect(); setOpen(false); } finally { lock.current = false; setBusy(false); }
  }}>{translateText(action.label)}</AssetAsyncButton>)}</div>, document.body)}</div>;
}
