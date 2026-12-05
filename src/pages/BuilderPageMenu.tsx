import { useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal, Settings2, Trash2 } from 'lucide-react';
import { translateText, useUILanguage } from '../i18n/display';
import { useAnchoredMenu } from './useAnchoredMenu';
import { DeletePageDialog } from './StaticPageUI';
import { staticPageUIText } from './static-page-ui-text';

export function BuilderPageMenu({ name, onEdit, onDelete, canDelete }: { name: string; onEdit: () => void; onDelete: () => void; canDelete: boolean }) {
  const language = useUILanguage(), text = staticPageUIText(language);
  const [open, setOpen] = useState(false), [deleting, setDeleting] = useState(false);
  const { trigger, popup, style } = useAnchoredMenu(open, () => setOpen(false));
  const dismiss = () => { setDeleting(false); trigger.current?.focus({ preventScroll: true }); };
  return <><button type="button" ref={trigger} className="fb-page-options" aria-label={`${name} · ${translateText('Page actions')}`} aria-haspopup="menu" aria-expanded={open} onClick={event => { event.stopPropagation(); setOpen(value => !value); }} onKeyDown={event => { if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); setOpen(true); } }}><MoreHorizontal size={15}/></button>{open && createPortal(<div ref={popup} role="menu" aria-label={name} dir={language.startsWith('ar') ? 'rtl' : 'ltr'} className="sp-action-menu" style={style}>
    <button type="button" role="menuitem" onClick={() => { setOpen(false); onEdit(); }}><Settings2 size={16}/>{translateText('Page Settings')}</button>
    <button type="button" role="menuitem" data-danger disabled={!canDelete} onClick={() => { trigger.current?.focus({ preventScroll: true }); setOpen(false); setDeleting(true); }}><Trash2 size={16}/>{text.deletePage}</button>
  </div>, document.body)}{deleting && <DeletePageDialog name={name} close={dismiss} confirm={() => { if (!canDelete) return; dismiss(); onDelete(); }}/>}</>;
}
