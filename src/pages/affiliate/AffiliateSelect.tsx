import React, { useId } from 'react';
import * as Select from '@radix-ui/react-select';
import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { useSelectPortal } from '../../components/ui/select-layer';
import { translateText as t, uiDirection, useUILanguage } from '../../i18n/display';

export interface AffiliateSelectOption {
  value: string;
  label: string;
  description?: string;
  badge?: string;
  disabled?: boolean;
  /** When true, `label` is already localized/dynamic and will not be re-translated. */
  rawLabel?: boolean;
}

export interface AffiliateSelectProps {
  id?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly AffiliateSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  leadingIcon?: React.ReactNode;
  className?: string;
}

export const AffiliateSelect: React.FC<AffiliateSelectProps> = ({
  id,
  value,
  onValueChange,
  options,
  placeholder = 'Select an option',
  disabled = false,
  ariaLabel,
  size = 'md',
  leadingIcon,
  className = '',
}) => {
  useUILanguage();
  const direction = uiDirection();
  const autoId = useId();
  const resolvedId = id || autoId;
  const { trigger, container, onOpenChange } = useSelectPortal();

  const selected = options.find(opt => opt.value === value);
  const displayLabel = selected
    ? selected.rawLabel
      ? selected.label
      : t(selected.label)
    : t(placeholder);

  return (
    <Select.Root
      dir={direction}
      value={value}
      onValueChange={onValueChange}
      disabled={disabled}
      onOpenChange={onOpenChange}
    >
      <Select.Trigger
        ref={trigger}
        id={resolvedId}
        type="button"
        aria-label={ariaLabel ? t(ariaLabel) : undefined}
        className={`aff-cselect-trigger aff-cselect-trigger--${size}${className ? ` ${className}` : ''}`}
      >
        <span className="aff-cselect-trigger-main">
          {leadingIcon && <span className="aff-cselect-leading">{leadingIcon}</span>}
          <span className="aff-cselect-value" title={displayLabel}>
            <Select.Value placeholder={t(placeholder)}>{displayLabel}</Select.Value>
          </span>
          {selected?.badge && <span className="aff-cselect-badge">{selected.badge}</span>}
        </span>
        <Select.Icon className="aff-cselect-chevron">
          <ChevronDown size={15} />
        </Select.Icon>
      </Select.Trigger>

      <Select.Portal container={container || undefined}>
        <Select.Content
          className="aff-cselect-content"
          position="popper"
          sideOffset={6}
          collisionPadding={12}
        >
          <Select.ScrollUpButton className="aff-cselect-scroll-btn">
            <ChevronUp size={14} />
          </Select.ScrollUpButton>
          <Select.Viewport className="aff-cselect-viewport">
            {options.map(opt => {
              const itemLabel = opt.rawLabel ? opt.label : t(opt.label);
              const itemDesc = opt.description ? t(opt.description) : undefined;
              return (
                <Select.Item
                  key={opt.value}
                  value={opt.value}
                  disabled={opt.disabled}
                  textValue={itemLabel}
                  className="aff-cselect-item"
                >
                  <div className="aff-cselect-item-copy">
                    <Select.ItemText>{itemLabel}</Select.ItemText>
                    {itemDesc && <small className="aff-cselect-item-desc">{itemDesc}</small>}
                  </div>
                  <div className="aff-cselect-item-end">
                    {opt.badge && <span className="aff-cselect-badge">{opt.badge}</span>}
                    <Select.ItemIndicator className="aff-cselect-check">
                      <Check size={14} strokeWidth={2.6} />
                    </Select.ItemIndicator>
                  </div>
                </Select.Item>
              );
            })}
          </Select.Viewport>
          <Select.ScrollDownButton className="aff-cselect-scroll-btn">
            <ChevronDown size={14} />
          </Select.ScrollDownButton>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
};
