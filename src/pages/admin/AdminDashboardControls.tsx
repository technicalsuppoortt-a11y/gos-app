import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as RadixSelect from '@radix-ui/react-select';
import {
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  X,
} from 'lucide-react';
import { useSelectPortal } from '../../components/ui/select-layer';
import { translateText, useUILanguage } from '../../i18n/display';
import {
  formatAdminDateRangeLabel,
  parseLocalDateKey,
  resolveAdminDateLocale,
  toLocalDateKey,
} from './useAdminOverviewData';
import './admin-controls.css';

export interface AdminSelectOption {
  value: string;
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface AdminCustomSelectProps {
  value: string;
  options: readonly AdminSelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  icon?: React.ReactNode;
  size?: 'sm' | 'xs';
  fullWidth?: boolean;
  disabled?: boolean;
  className?: string;
  onOpenChange?: (open: boolean) => void;
}

const EMPTY_SENTINEL = '__adm_custom_empty__';

export const AdminCustomSelect: React.FC<AdminCustomSelectProps> = ({
  value,
  options,
  onChange,
  ariaLabel,
  icon,
  size = 'sm',
  fullWidth = false,
  disabled = false,
  className = '',
  onOpenChange,
}) => {
  const uiLang = useUILanguage();
  const dir = uiLang.startsWith('ar') ? 'rtl' : 'ltr';
  const portal = useSelectPortal();

  const selected = useMemo(
    () => options.find(opt => opt.value === value) ?? options[0],
    [options, value],
  );

  const handleOpenChange = useCallback(
    (open: boolean) => {
      portal.onOpenChange(open);
      onOpenChange?.(open);
    },
    [portal, onOpenChange],
  );

  const triggerIcon = icon ?? selected?.icon;

  return (
    <span className={`adm-cselect-wrap${fullWidth ? ' is-full' : ''}${className ? ` ${className}` : ''}`}>
      <RadixSelect.Root
        dir={dir}
        value={value === '' ? EMPTY_SENTINEL : value}
        onValueChange={next => onChange(next === EMPTY_SENTINEL ? '' : next)}
        onOpenChange={handleOpenChange}
        disabled={disabled}
      >
        <RadixSelect.Trigger
          ref={portal.trigger}
          type="button"
          aria-label={ariaLabel}
          title={selected?.label}
          className={`adm-cselect-trigger${size === 'xs' ? ' is-xs' : ''}`}
        >
          <span className="adm-cselect-trigger-main">
            {triggerIcon && (
              <span className="adm-cselect-lead-icon" aria-hidden="true">
                {triggerIcon}
              </span>
            )}
            <span className="adm-cselect-value-text">
              <RadixSelect.Value>{selected?.label}</RadixSelect.Value>
            </span>
          </span>
          <RadixSelect.Icon className="adm-cselect-chevron">
            <ChevronDown size={13} aria-hidden="true" />
          </RadixSelect.Icon>
        </RadixSelect.Trigger>

        <RadixSelect.Portal container={portal.container}>
          <RadixSelect.Content
            dir={dir}
            className="adm-cselect-popup"
            position="popper"
            sideOffset={5}
            collisionPadding={12}
            align="start"
          >
            <RadixSelect.ScrollUpButton className="adm-cselect-scroll-btn">
              <ChevronUp size={13} aria-hidden="true" />
            </RadixSelect.ScrollUpButton>
            <RadixSelect.Viewport className="adm-cselect-viewport">
              {options.map(opt => {
                const itemVal = opt.value === '' ? EMPTY_SENTINEL : opt.value;
                return (
                  <RadixSelect.Item
                    key={itemVal}
                    value={itemVal}
                    disabled={opt.disabled}
                    textValue={opt.label}
                    className="adm-cselect-item"
                  >
                    <span className="adm-cselect-item-main">
                      {opt.icon && (
                        <span className="adm-cselect-item-icon" aria-hidden="true">
                          {opt.icon}
                        </span>
                      )}
                      <span className="adm-cselect-item-copy">
                        <RadixSelect.ItemText>
                          <span className="adm-cselect-item-label">{opt.label}</span>
                        </RadixSelect.ItemText>
                        {opt.sublabel && (
                          <span className="adm-cselect-item-sub" dir="ltr">
                            {opt.sublabel}
                          </span>
                        )}
                      </span>
                    </span>
                    <RadixSelect.ItemIndicator className="adm-cselect-check">
                      <Check size={13} aria-hidden="true" />
                    </RadixSelect.ItemIndicator>
                  </RadixSelect.Item>
                );
              })}
            </RadixSelect.Viewport>
            <RadixSelect.ScrollDownButton className="adm-cselect-scroll-btn">
              <ChevronDown size={13} aria-hidden="true" />
            </RadixSelect.ScrollDownButton>
          </RadixSelect.Content>
        </RadixSelect.Portal>
      </RadixSelect.Root>
    </span>
  );
};

export interface AdminDateFilterValue {
  start: string;
  end: string;
}

export interface AdminDateFilterPopoverProps {
  value: AdminDateFilterValue | null;
  onChange: (next: AdminDateFilterValue | null) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export const AdminDateFilterPopover: React.FC<AdminDateFilterPopoverProps> = ({
  value,
  onChange,
  open: controlledOpen,
  onOpenChange,
}) => {
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const locale = resolveAdminDateLocale(uiLang);

  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = controlledOpen ?? internalOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      setInternalOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );

  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const [mode, setMode] = useState<'single' | 'range'>(() =>
    value && value.start !== value.end ? 'range' : 'single',
  );
  const [draftStart, setDraftStart] = useState<string>(() => value?.start ?? todayKey);
  const [draftEnd, setDraftEnd] = useState<string>(() => value?.end ?? todayKey);
  const [rangeAnchor, setRangeAnchor] = useState<string>('');
  const [viewMonth, setViewMonth] = useState<Date>(() => {
    const base = (value && parseLocalDateKey(value.start)) || new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  // Sync draft state whenever popover opens or external value changes
  useEffect(() => {
    if (!isOpen) return;
    const isRange = Boolean(value && value.start !== value.end);
    setMode(isRange ? 'range' : 'single');
    const s = value?.start ?? todayKey;
    const e = value?.end ?? s;
    setDraftStart(s);
    setDraftEnd(e);
    setRangeAnchor('');
    const parsed = parseLocalDateKey(s) ?? new Date();
    setViewMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
  }, [isOpen, value, todayKey]);

  useEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const popWidth = Math.min(304, window.innerWidth - 20);
      const estimatedHeight = 372;
      const top =
        rect.bottom + estimatedHeight + 12 > window.innerHeight && rect.top > estimatedHeight
          ? Math.max(10, rect.top - estimatedHeight - 6)
          : rect.bottom + 6;
      const preferredLeft = ar ? rect.right - popWidth : rect.left;
      const left = Math.max(10, Math.min(preferredLeft, window.innerWidth - popWidth - 10));
      setCoords({ top, left });
    };

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        !triggerRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    updatePosition();
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, ar, setOpen]);

  const weekdays = useMemo(() => {
    // 2026-11-01 is a Sunday (day 0)
    return Array.from({ length: 7 }, (_, i) =>
      new Date(2026, 10, 1 + i).toLocaleDateString(locale, { weekday: 'short' }).slice(0, 3),
    );
  }, [locale]);

  const year = viewMonth.getFullYear();
  const monthIdx = viewMonth.getMonth();
  const firstDayOffset = new Date(year, monthIdx, 1).getDay();
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const totalCells = Math.ceil((firstDayOffset + daysInMonth) / 7) * 7;

  const monthTitle = viewMonth.toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
  });

  const handleDayClick = (dayKey: string) => {
    if (mode === 'single') {
      setDraftStart(dayKey);
      setDraftEnd(dayKey);
      onChange({ start: dayKey, end: dayKey });
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (!rangeAnchor) {
      setRangeAnchor(dayKey);
      setDraftStart(dayKey);
      setDraftEnd(dayKey);
    } else {
      const [s, e] = [rangeAnchor, dayKey].sort();
      setDraftStart(s);
      setDraftEnd(e);
      setRangeAnchor('');
    }
  };

  const handleShortcut = (kind: 'today' | 'yesterday' | 'month') => {
    const now = new Date();
    if (kind === 'today') {
      const k = toLocalDateKey(now);
      onChange({ start: k, end: k });
      setOpen(false);
      return;
    }
    if (kind === 'yesterday') {
      const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const k = toLocalDateKey(y);
      onChange({ start: k, end: k });
      setOpen(false);
      return;
    }
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    onChange({ start: toLocalDateKey(first), end: toLocalDateKey(now) });
    setOpen(false);
  };

  const handleApply = () => {
    if (!parseLocalDateKey(draftStart)) return;
    if (mode === 'single') {
      onChange({ start: draftStart, end: draftStart });
    } else {
      const validEnd = parseLocalDateKey(draftEnd) ? draftEnd : draftStart;
      const [s, e] = [draftStart, validEnd].sort();
      onChange({ start: s, end: e });
    }
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleReset = () => {
    setRangeAnchor('');
    onChange(null);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const activeLabel = value
    ? formatAdminDateRangeLabel(value, uiLang)
    : translateText('Specific date');

  return (
    <div
      className={`adm-date-filter-group${value ? ' is-active' : ''}${isOpen ? ' is-open' : ''}`}
    >
      <button
        ref={triggerRef}
        type="button"
        className="adm-date-trigger-btn"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={translateText('Filter by specific date')}
        onClick={() => setOpen(!isOpen)}
      >
        <CalendarDays size={13} aria-hidden="true" />
        <span>{activeLabel}</span>
      </button>

      {value && (
        <button
          type="button"
          className="adm-date-clear-btn"
          aria-label={translateText('Clear date filter')}
          title={translateText('Clear date filter')}
          onClick={e => {
            e.stopPropagation();
            onChange(null);
          }}
        >
          <X size={12} aria-hidden="true" />
        </button>
      )}

      {isOpen &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-modal="false"
            dir={ar ? 'rtl' : 'ltr'}
            aria-label={translateText('Filter by specific date')}
            className="adm-date-popover"
            style={{ top: coords.top, left: coords.left }}
          >
            <div
              className="adm-date-mode-tabs"
              role="tablist"
              aria-label={translateText('Date selection mode')}
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'single'}
                className={`adm-date-mode-tab${mode === 'single' ? ' is-active' : ''}`}
                onClick={() => {
                  setMode('single');
                  setRangeAnchor('');
                  setDraftEnd(draftStart);
                }}
              >
                {translateText('Single Date')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'range'}
                className={`adm-date-mode-tab${mode === 'range' ? ' is-active' : ''}`}
                onClick={() => {
                  setMode('range');
                  setRangeAnchor('');
                }}
              >
                {translateText('Date Range')}
              </button>
            </div>

            <div className="adm-date-shortcuts">
              <button
                type="button"
                className="adm-date-shortcut-chip"
                onClick={() => handleShortcut('today')}
              >
                {translateText('Today')}
              </button>
              <button
                type="button"
                className="adm-date-shortcut-chip"
                onClick={() => handleShortcut('yesterday')}
              >
                {translateText('Yesterday')}
              </button>
              <button
                type="button"
                className="adm-date-shortcut-chip"
                onClick={() => handleShortcut('month')}
              >
                {translateText('This month')}
              </button>
            </div>

            <div className="adm-date-nav-row">
              <button
                type="button"
                className="adm-date-nav-btn"
                aria-label={translateText('Previous month')}
                onClick={() => setViewMonth(new Date(year, monthIdx - 1, 1))}
              >
                <ChevronLeft size={14} aria-hidden="true" />
              </button>
              <strong className="adm-date-month-title">{monthTitle}</strong>
              <button
                type="button"
                className="adm-date-nav-btn"
                aria-label={translateText('Next month')}
                onClick={() => setViewMonth(new Date(year, monthIdx + 1, 1))}
              >
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            </div>

            <div className="adm-date-cal-grid">
              {weekdays.map((wd, idx) => (
                <span key={idx} className="adm-date-weekday">
                  {wd}
                </span>
              ))}
              {Array.from({ length: totalCells }, (_, idx) => {
                const dayNum = idx - firstDayOffset + 1;
                if (dayNum < 1 || dayNum > daysInMonth) {
                  return <span key={`empty-${idx}`} />;
                }
                const cellKey = toLocalDateKey(new Date(year, monthIdx, dayNum));
                const isSelected =
                  mode === 'single'
                    ? cellKey === draftStart
                    : rangeAnchor
                      ? cellKey === rangeAnchor
                      : cellKey === draftStart || cellKey === draftEnd;
                const isInRange =
                  mode === 'range' &&
                  !rangeAnchor &&
                  draftStart < draftEnd &&
                  cellKey > draftStart &&
                  cellKey < draftEnd;
                const isToday = cellKey === todayKey;

                return (
                  <button
                    key={cellKey}
                    type="button"
                    aria-pressed={isSelected}
                    className={`adm-date-day-btn${isSelected ? ' is-selected' : ''}${isInRange ? ' is-in-range' : ''}${isToday ? ' is-today' : ''}`}
                    onClick={() => handleDayClick(cellKey)}
                  >
                    {dayNum}
                  </button>
                );
              })}
            </div>

            {rangeAnchor && (
              <p className="adm-date-hint" role="status">
                {translateText('Choose the end date.')}
              </p>
            )}

            <div className={`adm-date-inputs-row${mode === 'single' ? ' is-single' : ''}`}>
              <label className="adm-date-input-field">
                <span>
                  {mode === 'single' ? translateText('Date') : translateText('Start date')}
                </span>
                <input
                  type="date"
                  value={draftStart}
                  onChange={e => {
                    const next = e.target.value;
                    if (!next) return;
                    setDraftStart(next);
                    if (mode === 'single' || next > draftEnd) setDraftEnd(next);
                    const dt = parseLocalDateKey(next);
                    if (dt) setViewMonth(new Date(dt.getFullYear(), dt.getMonth(), 1));
                  }}
                />
              </label>
              {mode === 'range' && (
                <label className="adm-date-input-field">
                  <span>{translateText('End date')}</span>
                  <input
                    type="date"
                    value={draftEnd}
                    min={draftStart}
                    onChange={e => {
                      const next = e.target.value;
                      if (!next) return;
                      setDraftEnd(next < draftStart ? draftStart : next);
                      setRangeAnchor('');
                    }}
                  />
                </label>
              )}
            </div>

            <div className="adm-date-popover-foot">
              <button type="button" className="adm-date-foot-btn" onClick={handleReset}>
                {translateText('Reset')}
              </button>
              <button
                type="button"
                className="adm-date-foot-btn is-primary"
                onClick={handleApply}
              >
                {translateText('Apply')}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
};
