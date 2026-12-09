import { Children, Fragment, isValidElement, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';
import { useHubCopy } from './hub-copy';
import { useUILanguage } from '../../i18n/display';

export function TemplateRowActions({ children, compact }: { children: ReactNode; compact: boolean }) {
  const c = useHubCopy(), language = useUILanguage(), popup = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null), id = useId();
  const [open, setOpen] = useState(false);
  const position = () => {
    const node = popup.current, rect = trigger.current?.getBoundingClientRect();
    if (!node || !rect) return;
    const width = node.getBoundingClientRect().width, height = node.getBoundingClientRect().height;
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, language.startsWith('ar') ? rect.left : rect.right - width));
    const below = rect.bottom + 6;
    const top = below + height <= window.innerHeight - 12 ? below : Math.max(12, rect.top - height - 6);
    node.style.setProperty('left', `${left}px`, 'important');
    node.style.setProperty('top', `${top}px`, 'important');
  };
  useEffect(() => {
    if (!open) return;
    const update = (event: Event) => { if (event.target instanceof Node && popup.current?.contains(event.target)) return; popup.current?.hidePopover(); };
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => { window.removeEventListener('scroll', update, true); window.removeEventListener('resize', update); };
  }, [open]);
  if (!compact) return <div className="alm-row-actions">{children}</div>;
  const items = Children.toArray(children);
  const flatten = (nodes: ReactNode[]): ReactNode[] => nodes.flatMap(node => isValidElement<{ children?: ReactNode }>(node) && node.type === Fragment ? flatten(Children.toArray(node.props.children)) : [node]);
  const actions = flatten(items.slice(1));
  return <div className="alm-row-actions hub-compact-actions">{actions.slice(0, 1)}<button ref={trigger} className="alm-icon-button" aria-label={c('actions')} aria-expanded={open} aria-controls={id} onClick={() => {
    const node = popup.current, rect = trigger.current?.getBoundingClientRect();
    if (!node || !rect) return;
    node.togglePopover();
    if (node.matches(':popover-open')) position();
  }}><MoreHorizontal size={18}/></button>{createPortal(<div id={id} ref={popup} popover="auto" dir={language.startsWith('ar') ? 'rtl' : 'ltr'} className="hub-action-popover" onToggle={event => { setOpen(event.newState === 'open'); if (event.newState === 'open') popup.current?.querySelector<HTMLButtonElement>('button')?.focus(); }}>{items[0]}{actions.slice(1)}</div>, document.body)}</div>;
}
