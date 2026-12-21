import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LoaderCircle, MoreHorizontal } from 'lucide-react';
import { translateText, uiDirection, useUILanguage } from '../../i18n/display';

export interface AffiliateActionMenuItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  tone?: 'default' | 'approve' | 'primary' | 'danger';
  dividerBefore?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface AffiliateActionMenuProps {
  items: readonly AffiliateActionMenuItem[];
  headerTitle?: string;
  headerSubtitle?: string;
  busy?: boolean;
  ariaLabel?: string;
}

export const AffiliateActionMenu: React.FC<AffiliateActionMenuProps> = ({
  items,
  headerTitle,
  headerSubtitle,
  busy = false,
  ariaLabel = 'Actions',
}) => {
  useUILanguage();
  const dir = uiDirection();
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: 0,
    left: 0,
    ready: false,
  });

  const enabledItems = items.filter(i => !i.disabled);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuEl = menuRef.current;
    const menuWidth = menuEl?.offsetWidth || 224;
    const menuHeight = menuEl?.offsetHeight || Math.min(320, items.length * 40 + (headerTitle ? 54 : 14));

    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;

    let left = dir === 'rtl' ? rect.left : rect.right - menuWidth;
    left = Math.max(12, Math.min(viewportW - menuWidth - 12, left));

    let top = rect.bottom + 6;
    if (top + menuHeight + 12 > viewportH && rect.top - menuHeight - 6 >= 12) {
      top = rect.top - menuHeight - 6;
    }

    setCoords({ top, left, ready: true });
  }, [dir, headerTitle, items.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    return () => window.cancelAnimationFrame(raf);
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const buttons = Array.from(
        menuRef.current?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not(:disabled)') ?? [],
      );
      if (buttons.length === 0) return;
      e.preventDefault();
      const activeIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'Home') {
        buttons[0]?.focus();
      } else if (e.key === 'End') {
        buttons[buttons.length - 1]?.focus();
      } else if (e.key === 'ArrowDown') {
        const next = activeIdx < 0 ? 0 : (activeIdx + 1) % buttons.length;
        buttons[next]?.focus();
      } else if (e.key === 'ArrowUp') {
        const prev = activeIdx <= 0 ? buttons.length - 1 : activeIdx - 1;
        buttons[prev]?.focus();
      }
    };

    const handleViewportChange = () => updatePosition();

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const firstBtn = menuRef.current?.querySelector<HTMLButtonElement>(
      'button[role="menuitem"]:not(:disabled)',
    );
    firstBtn?.focus({ preventScroll: true });
  }, [open]);

  if (items.length === 0) {
    return <span style={{ color: 'var(--aff-muted)', fontSize: 12 }}>—</span>;
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`aff-dots-trigger${open ? ' is-open' : ''}`}
        aria-label={translateText(ariaLabel)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={busy || enabledItems.length === 0}
        onClick={e => {
          e.stopPropagation();
          setOpen(prev => !prev);
        }}
      >
        {busy ? <LoaderCircle size={15} className="animate-spin" /> : <MoreHorizontal size={17} />}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            dir={dir}
            aria-label={translateText(ariaLabel)}
            className="aff-dots-menu"
            style={{
              top: coords.top,
              left: coords.left,
              visibility: coords.ready ? 'visible' : 'hidden',
            }}
          >
            {(headerTitle || headerSubtitle) && (
              <div className="aff-dots-menu-head">
                {headerTitle && <strong className="aff-dots-menu-title">{headerTitle}</strong>}
                {headerSubtitle && <span className="aff-dots-menu-sub">{headerSubtitle}</span>}
              </div>
            )}

            <div className="aff-dots-menu-list">
              {items.map(item => (
                <React.Fragment key={item.id}>
                  {item.dividerBefore && <div className="aff-dots-divider" role="separator" />}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={item.disabled || busy}
                    className={`aff-dots-item${item.tone && item.tone !== 'default' ? ` aff-dots-item--${item.tone}` : ''}`}
                    onClick={e => {
                      e.stopPropagation();
                      setOpen(false);
                      item.onSelect();
                    }}
                  >
                    <span className="aff-dots-item-icon" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span className="aff-dots-item-label">{translateText(item.label)}</span>
                  </button>
                </React.Fragment>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
