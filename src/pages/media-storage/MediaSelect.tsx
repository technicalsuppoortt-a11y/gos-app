import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface MediaSelectOption<T extends string = string> {
  value: T;
  label: string;
  badge?: string | number;
}

export function MediaSelect<T extends string = string>({
  value,
  options,
  onChange,
  icon: Icon,
  isFiltered = false,
  upward = false,
  ariaLabel,
  minWidth,
  label,
}: {
  value: T;
  options: MediaSelectOption<T>[];
  onChange: (next: T) => void;
  icon?: React.ElementType;
  isFiltered?: boolean;
  upward?: boolean;
  ariaLabel?: string;
  minWidth?: number;
  /** Visible field name shown before the value (QA: filters had no labels). */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const current = options.find(opt => opt.value === value) || options[0];

  return (
    <div className="ms-select-wrap" ref={rootRef}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel || current?.label}
        className={`ms-select-trigger${open ? ' is-open' : ''}${isFiltered ? ' is-filtered' : ''}`}
        style={minWidth ? { minWidth } : undefined}
        onClick={() => setOpen(v => !v)}
      >
        {Icon && <Icon size={13} />}
        {label && <span style={{ opacity: 0.68, fontWeight: 500, whiteSpace: 'nowrap' }}>{label}:</span>}
        <span style={{ flex: 1, textAlign: 'start' }}>{current?.label}</span>
        <ChevronDown
          size={13}
          style={{
            transition: 'transform 0.16s ease',
            transform: open ? 'rotate(180deg)' : undefined,
            opacity: 0.72,
          }}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className={`ms-select-menu${upward ? ' is-upward' : ''}`}
        >
          {options.map(opt => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={selected}
                className={`ms-select-option${selected ? ' is-selected' : ''}`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span>{opt.label}</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {opt.badge !== undefined && (
                    <small style={{ opacity: 0.7, fontSize: 11 }}>{opt.badge}</small>
                  )}
                  {selected && <Check size={13} />}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
