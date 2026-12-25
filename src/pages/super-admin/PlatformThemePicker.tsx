import { useState, type CSSProperties } from 'react';
import { Check, Palette, PanelLeft } from 'lucide-react';
import { workspaceThemes, type WorkspacePreferences } from '../../backend/workspacePreferences';
import { workspaceTheme, themePaletteDetails } from '../../branding/workspaceTheme';
import { localizePair, translateText as t, useUILanguage } from '../../i18n/display';

type Theme = WorkspacePreferences['theme'];
type Mode = 'light' | 'dark';

function previewTokens(theme: Theme, mode: Mode): CSSProperties {
  const colors = workspaceTheme(theme)[mode];
  return Object.fromEntries(Object.entries(colors).map(([key, value]) => [`--pt-${key}`, value])) as CSSProperties;
}

function MiniWorkspace({ theme, mode, name }: { theme: Theme; mode: Mode; name?: string }) {
  return <div className="platform-theme-mini" style={previewTokens(theme, mode)} data-public-asset="" aria-hidden="true">
    <div className="platform-theme-mini-bar"><span/><span/><span/></div>
    <div className="platform-theme-mini-body">
      <div className="platform-theme-mini-sidebar"><PanelLeft size={14}/><i/><i/><i/></div>
      <div className="platform-theme-mini-main"><b>{name || t('Workspace')}</b><span className="platform-theme-mini-copy"/>
        <div className="platform-theme-mini-metrics"><i/><i/><i/></div>
        <div className="platform-theme-mini-chart"><i/><i/><i/><i/><i/><i/></div>
        <span className="platform-theme-mini-action">{t('Continue')}</span>
      </div>
    </div>
  </div>;
}

export function PlatformThemePicker({ value, mode, name, disabled, onChange }: {
  value: Theme; mode: Mode; name: string; disabled: boolean; onChange: (theme: Theme) => void;
}) {
  useUILanguage();
  const [previewMode, setPreviewMode] = useState<Mode | null>(null);
  const theme: Theme = 'violet';
  const activeMode = previewMode ?? mode;
  const colors = workspaceTheme(theme)[activeMode];
  const swatches = [['Background', colors.background], ['Surface', colors.surface], ['Accent', colors.buttonBackground], ['Text', colors.text]];
  return <section className="platform-theme-picker" aria-label={t('Theme previews')}>
    <div className="platform-appearance-heading"><div><h3><Palette size={17}/>{t('Primary Theme')}</h3><p>{t('Customize the Violet Indigo shade & brightness across Light and Dark modes.')}</p></div>
      <div className="platform-theme-mode" role="group" aria-label={t('Preview appearance mode')}>
        {(['light', 'dark'] as const).map(item => <button key={item} type="button" disabled={disabled} aria-pressed={activeMode === item} onClick={() => setPreviewMode(item)}>{t(item === 'light' ? 'Light' : 'Dark')}</button>)}
      </div>
    </div>
    <div className="platform-theme-inspector">
      <MiniWorkspace theme={theme} mode={activeMode} name={name}/>
      <div className="platform-theme-inspector-copy">
        <div className="platform-theme-title"><h4>{t(workspaceThemes[theme])}</h4><span><Check size={13}/>{t('Selected')}</span></div>
        <p>{localizePair(themePaletteDetails[theme].desc)}</p>
        <div className="platform-theme-swatches">{swatches.map(([label, color]) => <div key={label}><i style={{ background: color }} data-public-asset=""/><span>{t(label)}<code dir="ltr">{color}</code></span></div>)}</div>
        {value !== theme && (
          <button type="button" className="saw-primary" disabled={disabled} onClick={() => onChange(theme)}>{t('Use theme')}</button>
        )}
      </div>
    </div>
    <p className="platform-theme-note">{t('Theme changes are published only when you save appearance.')}</p>
  </section>;
}
