import React from 'react';
import { Check, Moon, Sun } from 'lucide-react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import {
  SIDEBAR_DARK_SURFACES,
  SIDEBAR_LIGHT_SURFACES,
  type SidebarSurfaceDark,
  type SidebarSurfaceLight,
} from '../../branding/workspaceTheme';
import { translateText, useUILanguage } from '../../i18n/display';

interface SidebarSurfaceControlsProps {
  variant?: 'panel' | 'popover';
  lightValue: SidebarSurfaceLight;
  darkValue: SidebarSurfaceDark;
  onChangeLight: (value: SidebarSurfaceLight) => void;
  onChangeDark: (value: SidebarSurfaceDark) => void;
  disabled?: boolean;
}

export const SidebarSurfaceControls: React.FC<SidebarSurfaceControlsProps> = ({
  variant = 'panel',
  lightValue,
  darkValue,
  onChangeLight,
  onChangeDark,
  disabled = false,
}) => {
  const ar = useUILanguage().startsWith('ar');
  const activeMode = useSelector((state: RootState) => state.ui.theme);

  if (variant === 'popover') {
    return (
      <div
        className="sb-surface-popover"
        aria-label={ar ? 'لون القائمة الجانبية' : translateText('Sidebar Surface')}
      >
        <div className="sb-surface-popover-row">
          <span className={`sb-surface-popover-label${activeMode === 'light' ? ' is-current' : ''}`}>
            <Sun size={12} aria-hidden="true" />
            <span>{ar ? 'القائمة (فاتح)' : translateText('Light Mode Sidebar')}</span>
          </span>
          <div
            className="sb-surface-dot-group"
            role="radiogroup"
            aria-label={ar ? 'سطح القائمة الجانبية في الوضع الفاتح' : translateText('Light Mode Sidebar')}
          >
            {SIDEBAR_LIGHT_SURFACES.map(option => {
              const selected = lightValue === option.id;
              const label = translateText(option.label);
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={label}
                  title={label}
                  disabled={disabled}
                  onClick={() => onChangeLight(option.id)}
                  className={`sb-surface-dot-btn${selected ? ' is-selected' : ''}`}
                  style={{
                    background: option.swatchBg,
                    borderColor: selected ? option.swatchAccent : option.swatchBorder,
                  }}
                >
                  {selected && <Check size={10} strokeWidth={3} style={{ color: '#4c1d95' }} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
        <div className="sb-surface-popover-row">
          <span className={`sb-surface-popover-label${activeMode === 'dark' ? ' is-current' : ''}`}>
            <Moon size={12} aria-hidden="true" />
            <span>{ar ? 'القائمة (داكن)' : translateText('Dark Mode Sidebar')}</span>
          </span>
          <div
            className="sb-surface-dot-group"
            role="radiogroup"
            aria-label={ar ? 'سطح القائمة الجانبية في الوضع الداكن' : translateText('Dark Mode Sidebar')}
          >
            {SIDEBAR_DARK_SURFACES.map(option => {
              const selected = darkValue === option.id;
              const label = translateText(option.label);
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={label}
                  title={label}
                  disabled={disabled}
                  onClick={() => onChangeDark(option.id)}
                  className={`sb-surface-dot-btn${selected ? ' is-selected' : ''}`}
                  style={{
                    background: option.swatchBg,
                    borderColor: selected ? option.swatchAccent : option.swatchBorder,
                  }}
                >
                  {selected && <Check size={10} strokeWidth={3} style={{ color: option.id === 'white' ? '#4c1d95' : '#f5f3ff' }} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="sb-surface-panel"
      role="group"
      aria-label={ar ? 'سطح القائمة الجانبية' : translateText('Sidebar Surface')}
    >
      <div className="sb-surface-panel-head">
        <h3>{ar ? 'سطح القائمة الجانبية' : translateText('Sidebar Surface')}</h3>
        <p>
          {ar
            ? 'اختر درجة القائمة الجانبية بشكل مستقل للوضعين الفاتح والداكن.'
            : translateText('Choose sidebar tone independently for Light and Dark modes.')}
        </p>
      </div>

      <div className="sb-surface-mode-grid">
        <div className={`sb-surface-mode-card${activeMode === 'light' ? ' is-active-mode' : ''}`}>
          <div className="sb-surface-mode-title">
            <Sun size={14} aria-hidden="true" />
            <span>{ar ? 'القائمة في الوضع الفاتح' : translateText('Light Mode Sidebar')}</span>
            {activeMode === 'light' && (
              <span className="sb-surface-current-tag">{ar ? 'نشط' : translateText('Current mode')}</span>
            )}
          </div>
          <div
            className="sb-surface-pills"
            role="radiogroup"
            aria-label={ar ? 'سطح القائمة الجانبية في الوضع الفاتح' : translateText('Light Mode Sidebar')}
          >
            {SIDEBAR_LIGHT_SURFACES.map(option => {
              const selected = lightValue === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={disabled}
                  onClick={() => onChangeLight(option.id)}
                  className={`sb-surface-pill${selected ? ' is-selected' : ''}`}
                >
                  <span
                    className="sb-surface-swatch"
                    style={{ background: option.swatchBg, borderColor: option.swatchBorder }}
                    aria-hidden="true"
                  >
                    <i style={{ background: option.swatchAccent }} />
                  </span>
                  <span className="sb-surface-pill-label">{translateText(option.label)}</span>
                  {selected && <Check size={12} className="sb-surface-pill-check" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>

        <div className={`sb-surface-mode-card${activeMode === 'dark' ? ' is-active-mode' : ''}`}>
          <div className="sb-surface-mode-title">
            <Moon size={14} aria-hidden="true" />
            <span>{ar ? 'القائمة في الوضع الداكن' : translateText('Dark Mode Sidebar')}</span>
            {activeMode === 'dark' && (
              <span className="sb-surface-current-tag">{ar ? 'نشط' : translateText('Current mode')}</span>
            )}
          </div>
          <div
            className="sb-surface-pills"
            role="radiogroup"
            aria-label={ar ? 'سطح القائمة الجانبية في الوضع الداكن' : translateText('Dark Mode Sidebar')}
          >
            {SIDEBAR_DARK_SURFACES.map(option => {
              const selected = darkValue === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={disabled}
                  onClick={() => onChangeDark(option.id)}
                  className={`sb-surface-pill${selected ? ' is-selected' : ''}`}
                >
                  <span
                    className="sb-surface-swatch"
                    style={{ background: option.swatchBg, borderColor: option.swatchBorder }}
                    aria-hidden="true"
                  >
                    <i style={{ background: option.swatchAccent }} />
                  </span>
                  <span className="sb-surface-pill-label">{translateText(option.label)}</span>
                  {selected && <Check size={12} className="sb-surface-pill-check" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
