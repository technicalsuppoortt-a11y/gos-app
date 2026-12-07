import React from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronDown,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useSelectPortal } from '../../components/ui/select-layer';
import { useBAText } from './businessAssetsI18n';

const EMPTY_SENTINEL = '__ba_empty_option__';

export interface BASelectOption {
  value: string;
  label: string;
}

export interface BASelectProps {
  value: string;
  onChange: (value: string) => void;
  options: BASelectOption[];
  label?: string;
  ariaLabel?: string;
  placeholder?: string;
  size?: 'md' | 'sm';
  isFiltered?: boolean;
  disabled?: boolean;
  leadingIcon?: React.ReactNode;
  minWidth?: number | string;
  className?: string;
}

/**
 * Accessible, RTL/LTR & Light/Dark mode custom dropdown built on Radix Select + Portal.
 * Safely encodes empty string values (`""`) so Radix Select never throws on blank option values.
 */
export function BASelect({
  value,
  onChange,
  options,
  label,
  ariaLabel,
  placeholder,
  size = 'md',
  isFiltered = false,
  disabled = false,
  leadingIcon,
  minWidth,
  className = '',
}: BASelectProps) {
  const { dir } = useBAText();
  const portal = useSelectPortal();

  const toRadixVal = (v: string) => (v === '' ? EMPTY_SENTINEL : v);
  const fromRadixVal = (v: string) => (v === EMPTY_SENTINEL ? '' : v);

  const selectedOption = options.find(opt => opt.value === value);
  const resolvedAria = ariaLabel || label || placeholder || 'Select option';

  const triggerNode = (
    <SelectPrimitive.Root
      dir={dir}
      value={toRadixVal(value)}
      onValueChange={next => onChange(fromRadixVal(next))}
      onOpenChange={portal.onOpenChange}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        ref={portal.trigger}
        aria-label={resolvedAria}
        style={minWidth !== undefined ? { minWidth } : undefined}
        className={`ba-select-trigger is-${size} ${isFiltered ? 'is-filtered' : ''} ${className}`.trim()}
      >
        <span className="ba-select-trigger-inner">
          {leadingIcon && <span className="ba-select-leading-icon">{leadingIcon}</span>}
          <span className="ba-select-value">
            <SelectPrimitive.Value placeholder={placeholder}>
              {selectedOption ? selectedOption.label : placeholder}
            </SelectPrimitive.Value>
          </span>
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown size={size === 'sm' ? 13 : 15} className="ba-select-chevron" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal container={portal.container}>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          align={dir === 'rtl' ? 'end' : 'start'}
          dir={dir}
          className="ba-select-popup"
        >
          <SelectPrimitive.Viewport className="ba-select-viewport">
            {options.map(opt => {
              const encoded = toRadixVal(opt.value);
              return (
                <SelectPrimitive.Item
                  key={encoded}
                  value={encoded}
                  className="ba-select-item"
                >
                  <SelectPrimitive.ItemText>{opt.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className="ba-select-check">
                    <Check size={14} />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              );
            })}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );

  if (label) {
    return (
      <div className="ba-labeled-select">
        <span className="ba-labeled-select-caption">{label}</span>
        {triggerNode}
      </div>
    );
  }

  return triggerNode;
}

export interface BACollapsibleFilterBarProps {
  searchValue: string;
  onSearchChange: (next: string) => void;
  searchPlaceholder: string;
  activeFilterCount: number;
  hasAnyFilter: boolean;
  onClearAll: () => void;
  defaultExpanded?: boolean;
  variant?: 'card' | 'toolbar';
  trailingActions?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Sleek, professional collapsible filter bar with Search input, Filter toggle button
 * (with active filter count badge), smooth Framer Motion expand/collapse, Clear action,
 * and optional trailing toolbar actions (such as Table Export).
 */
export function BACollapsibleFilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder,
  activeFilterCount,
  hasAnyFilter,
  onClearAll,
  defaultExpanded = false,
  variant = 'toolbar',
  trailingActions,
  children,
}: BACollapsibleFilterBarProps) {
  const { t, tr } = useBAText();
  const [expanded, setExpanded] = React.useState(defaultExpanded);

  return (
    <div className={`ba-collapsible-filter-wrap is-${variant}`}>
      <div className="ba-collapsible-filter-top">
        <div className="ba-search-box">
          <Search size={15} className="ba-search-icon" />
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={searchValue}
            onChange={e => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
          />
          {searchValue && (
            <button
              type="button"
              className="ba-search-clear"
              onClick={() => onSearchChange('')}
              aria-label={tr('Clear search', 'مسح البحث', 'Zoekopdracht wissen', 'Suche löschen')}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="ba-collapsible-filter-actions">
          <button
            type="button"
            aria-expanded={expanded}
            className={`ba-filter-toggle-btn ${expanded ? 'is-open' : ''} ${activeFilterCount > 0 ? 'has-active' : ''}`}
            onClick={() => setExpanded(prev => !prev)}
          >
            <SlidersHorizontal size={14} />
            <span>{tr('Filters', 'الفلاتر', 'Filters', 'Filter')}</span>
            {activeFilterCount > 0 && (
              <b className="ba-filter-count-badge">{activeFilterCount}</b>
            )}
            <ChevronDown
              size={14}
              className={`ba-filter-toggle-chevron ${expanded ? 'is-rotated' : ''}`}
            />
          </button>

          {hasAnyFilter && (
            <button
              type="button"
              className="ba-clear-btn"
              onClick={onClearAll}
            >
              <RotateCcw size={13} />
              <span>{t('clearFilters')}</span>
            </button>
          )}

          {trailingActions}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="ba-filter-drawer"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="ba-collapsible-filter-drawer"
          >
            <div className="ba-collapsible-filter-grid">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
