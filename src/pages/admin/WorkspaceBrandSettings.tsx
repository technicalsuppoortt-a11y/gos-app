import { currencyOptions } from '../../utils/currency';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Globe, Info, Loader2, Moon, Palette, RotateCcw, Sparkles, Sun } from 'lucide-react';
import { backendError } from '../../backend/firebase';
import { browserStorage } from '../../utils/browserStorage';
import { showToast } from '../../utils/toast';
import {
  clampLogoSize,
  clampThemeBrightness,
  DEFAULT_LOGO_SIZE,
  DEFAULT_SUPPORT_EMAIL,
  MAX_THEME_BRIGHTNESS,
  MIN_THEME_BRIGHTNESS,
  preferenceDefaults,
  sanitizeWorkspacePreferences,
  uploadBrandFile,
  useWorkspacePreferences,
  workspaceThemes,
  inheritWorkspacePreferences,
  saveWorkspacePreferences,
  type PersonalPreferences,
  type WorkspacePreferences,
} from '../../backend/workspacePreferences';
import {
  getThemeShadeStops,
  resolveThemePaletteWithBrightness,
  themePaletteDetails,
} from '../../branding/workspaceTheme';
import { readableSurfaceForeground } from '../../branding/dashboardBrandTokens';
import { translateText, useUILanguage } from '../../i18n/display';
import { AdminGeneral } from './AdminGeneral';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import './admin-workspace.css';
import '../settings/settings-controls.css';
import '../settings/settings.css';
import { Select } from '../../components/ui/Select';
import { TimezoneSelect } from '../../components/ui/TimezoneSelect';
import { Link } from 'react-router-dom';
import { BrandLogoUploader } from '../settings/BrandLogoUploader';
import { ChangePasswordCard } from '../settings/ChangePasswordCard';
import { DomainsSettingsPanel } from '../settings/DomainsSettingsPanel';

export function WorkspaceBrandSettings({ workspaceOnly = false }: { workspaceOnly?: boolean }) {
  const { values, effective, topbarChange, tenantId, loading, error: loadError, canPublish, preview } = useWorkspacePreferences();
  const ar = useUILanguage().startsWith('ar');
  const role = useSelector((s: RootState) => s.auth.role);
  const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(role ?? '');

  const [edits, setEdits] = useState<Partial<WorkspacePreferences>>({});
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [tab, setTab] = useState<'general' | 'domains' | 'email'>('general');
  const changedEdits = useMemo(() => {
    const baseline = values ?? preferenceDefaults;
    const changes = Object.fromEntries(Object.entries(edits).filter(([key, value]) => {
      if (key === 'themeSource') return false;
      if (key === 'themeBrightness') {
        return clampThemeBrightness(value) !== clampThemeBrightness(baseline.themeBrightness);
      }
      if (key === 'logoSize') {
        return clampLogoSize(value) !== clampLogoSize(baseline.logoSize);
      }
      return value !== baseline[key as keyof WorkspacePreferences];
    })) as Partial<WorkspacePreferences>;
    if ((changes.theme || changes.themeBrightness !== undefined) && edits.themeSource) {
      changes.themeSource = edits.themeSource;
    }
    return changes;
  }, [edits, values]);
  const draft = resetting ? preferenceDefaults : { ...(values ?? preferenceDefaults), ...changedEdits };
  const dirty = Object.keys(changedEdits).length > 0;

  useEffect(() => {
    const { name, logoUrl, logoSize, theme, themeBrightness, mode, language, currency } = changedEdits;
    preview(resetting ? { ...preferenceDefaults, themeSource: 'workspace' } : dirty && tab === 'general' ? {
      ...(name !== undefined && { name }),
      ...(logoUrl !== undefined && { logoUrl }),
      ...(logoSize !== undefined && { logoSize }),
      ...(theme && { theme }),
      ...(themeBrightness !== undefined && { themeBrightness }),
      ...(mode && { mode }),
      ...(language && { language }),
      ...(currency && { currency }),
      ...((theme || themeBrightness !== undefined || logoUrl !== undefined || logoSize !== undefined) && { themeSource: 'workspace' }),
    } : null);
    return () => preview(null);
  }, [dirty, changedEdits, preview, resetting, tab]);

  const previousTopbarChange = useRef(topbarChange);
  useEffect(() => {
    if (!topbarChange || previousTopbarChange.current === topbarChange) return;
    previousTopbarChange.current = topbarChange;
    const { language, mode } = topbarChange;
    if (!language && !mode) return;
    // The Topbar saves a personal choice. Saving this draft publishes it to the workspace.
    setEdits(current => ({
      ...current,
      ...(language && { language }),
      ...(mode && { mode }),
    }));
    setSaved(false);
  }, [topbarChange]);

  function update<K extends keyof WorkspacePreferences>(key: K, value: WorkspacePreferences[K]) {
    setEdits(current => ({
      ...current,
      [key]: value,
      ...(key === 'theme' || key === 'themeBrightness' ? { themeSource: 'workspace' } : {}),
    }));
    setSaved(false);
  }

  async function save(reset = false) {
    if (loading || busy || resetting || (!reset && !dirty)) return;
    if (reset) {
      setResetting(true);
      for (const key of ['workspace_theme', 'workspace_preferences_local', 'gos-theme-mode']) {
        browserStorage.removeItem(key);
      }
      preview({ ...preferenceDefaults, themeSource: 'workspace' });
    } else {
      setBusy(true);
    }
    setError('');
    setSaved(false);
    try {
      const next: WorkspacePreferences = reset ? { ...preferenceDefaults, themeSource: 'workspace' } : draft;
      Intl.DateTimeFormat('en', { timeZone: next.timezone });
      if (next.logoUrl && !/^(https:\/\/|\/(?!\/)|data:image\/)/.test(next.logoUrl.trim())) {
        throw new Error('Use an HTTPS logo URL, a local path (/...), or upload an image.');
      }
      const personalPatch: PersonalPreferences = reset ? inheritWorkspacePreferences : {};
      if (!reset) {
        if (changedEdits.language) personalPatch.language = null;
        if (changedEdits.currency) personalPatch.currency = null;
        if (changedEdits.mode) personalPatch.mode = null;
        if (changedEdits.timezone) personalPatch.timezone = null;
      }
      await saveWorkspacePreferences(tenantId, sanitizeWorkspacePreferences(next), canPublish, personalPatch);
      setEdits({});
      setSaved(true);
      showToast.success(reset
        ? (ar ? 'تمت استعادة الإعدادات الافتراضية' : translateText('Workspace defaults restored.'))
        : (ar ? 'تم حفظ التغييرات بنجاح' : translateText('Settings saved successfully')));
    } catch (cause) {
      const message = backendError(cause);
      setError(message);
      showToast.error(message);
    } finally {
      setBusy(false);
      setResetting(false);
    }
  }

  const activeBrightness = clampThemeBrightness(draft.themeBrightness);
  const activeLogoSize = clampLogoSize(draft.logoSize ?? DEFAULT_LOGO_SIZE);
  const activeShadedPalette = useMemo(
    () => resolveThemePaletteWithBrightness(draft.theme, activeBrightness),
    [draft.theme, activeBrightness],
  );
  const shadeStops = useMemo(() => getThemeShadeStops(draft.theme), [draft.theme]);
  const deepStop = shadeStops[0]!;
  const midStop = shadeStops[Math.floor(shadeStops.length / 2)]!;
  const brightStop = shadeStops[shadeStops.length - 1]!;
  const activeThemeLabel = workspaceThemes[draft.theme] ?? workspaceThemes.violet;
  const shadeBadgeFg = readableSurfaceForeground(activeShadedPalette.primary);

  return (
    <div className="adm-workspace workspace-customization-panel">
      <div className="adm-page-head">
        <div>
          <h1>{ar ? 'إعدادات مساحة العمل' : translateText('Workspace Settings')}</h1>
          <p>
            {ar
              ? 'الهوية والتفضيلات المشتركة لجميع أعضاء مساحة العمل.'
              : translateText('Branding and preferences shared by every member of this workspace.')}
          </p>
        </div>
      </div>

      <div className="adm-tabs" hidden={workspaceOnly}>
        <button className={tab === 'general' ? 'active' : ''} onClick={() => setTab('general')}>
          {ar ? 'عام' : translateText('General')}
        </button>
        {!isAdmin ? (
          <Link to="/dashboard/settings/domains" className="adm-tab-link">
            <Globe size={14} style={{ display: 'inline', marginInlineEnd: 6, verticalAlign: '-2px' }} />
            {ar ? 'النطاقات' : translateText('Domains')}
          </Link>
        ) : (
          <button className={tab === 'domains' ? 'active' : ''} onClick={() => setTab('domains')}>
            {ar ? 'النطاقات' : translateText('Domains')}
          </button>
        )}
        {isAdmin && (
          <button className={tab === 'email' ? 'active' : ''} onClick={() => setTab('email')}>
            {ar ? 'إعدادات البريد' : translateText('Platform email')}
          </button>
        )}
      </div>

      {tab === 'email' && isAdmin ? (
        <AdminGeneral />
      ) : tab === 'domains' ? (
        <DomainsSettingsPanel />
      ) : !tenantId ? (
        <p role="alert">Select a workspace to manage its settings.</p>
      ) : (
        <div className="ws-settings-stack">
          <form
            className="adm-panel ws-brand-form-panel"
            onSubmit={e => {
              e.preventDefault();
              void save();
            }}
          >
            <fieldset disabled={loading || busy || resetting || !!loadError} className="ws-brand-fieldset">
              {/* Section 1: Brand Identity & Logo Upload with Live Preview */}
              <div className="ws-section-block">
                <div className="ws-section-head">
                  <div>
                    <h2>{ar ? 'الهوية والشعار الرسمي' : translateText('Brand Identity & Logo')}</h2>
                    <p>
                      {ar
                        ? 'اسم مشروعك وشعارك يظهران في لوحة التحكم والصفحات العامة.'
                        : translateText('Your project name and logo appear across dashboards and customer-facing pages.')}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="ws-reset-defaults-btn"
                    onClick={() => void save(true)}
                    disabled={loading || busy || resetting}
                    title={ar ? 'استعادة إعدادات الهوية والسمة الافتراضية' : translateText('Restore system default identity & theme')}
                  >
                    {resetting ? <Loader2 size={13.5} className="ws-spinner" /> : <RotateCcw size={13.5} />}
                    <span>{resetting ? (ar ? 'جارِ الاستعادة…' : translateText('Resetting…')) : ar ? 'استعادة الافتراضي' : translateText('Reset to Default')}</span>
                  </button>
                </div>

                <div className="adm-form adm-cms-fields" style={{ marginBottom: 18 }}>
                  <label>
                    {ar ? 'اسم الشركة / المشروع' : translateText('Business name')}
                    <input
                      required
                      value={draft.name}
                      placeholder={preferenceDefaults.name}
                      onChange={e => update('name', e.target.value)}
                    />
                  </label>
                  <label>
                    {ar ? 'بريد الدعم' : translateText('Support email')}
                    <input
                      type="email"
                      value={draft.supportEmail}
                      placeholder={DEFAULT_SUPPORT_EMAIL}
                      onChange={e => update('supportEmail', e.target.value)}
                    />
                  </label>
                </div>

                <BrandLogoUploader
                  logoUrl={draft.logoUrl}
                  logoSize={activeLogoSize}
                  brandName={draft.name}
                  disabled={loading || !!loadError}
                  busy={busy}
                  onChangeUrl={nextUrl => update('logoUrl', nextUrl)}
                  onChangeLogoSize={nextSize => update('logoSize', nextSize)}
                  onUploadFile={async file => {
                    setBusy(true);
                    setError('');
                    try {
                      const uploaded = await uploadBrandFile(tenantId, file, true);
                      update('logoUrl', uploaded.url);
                    } catch (cause) {
                      setError(backendError(cause));
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              </div>

              {/* Section 2: Visual Theme Selector (Multi-Option Cards + Per-Theme Brightness & Shade Control) */}
              <div className="ws-section-block">
                <div className="ws-section-head">
                  <div>
                    <h2>
                      <Palette size={17} style={{ display: 'inline', marginInlineEnd: 8, verticalAlign: '-3px', color: 'var(--adm-accent, #6d28d9)' }} />
                      {ar ? 'محدد السمات المرئي (Themes Selector)' : translateText('Themes Selector')}
                    </h2>
                    <p>
                      {ar
                        ? 'اختر لوحة الألوان المفضلة لمساحة عملك مع التحكم في درجة اللون والسطوع في الوضعين الفاتح والداكن.'
                        : translateText('Choose a curated color palette and fine-tune its brightness & shade across Light and Dark modes.')}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="ws-reset-defaults-btn"
                    onClick={() => void save(true)}
                    disabled={loading || busy || resetting}
                    title={ar ? 'استعادة السمة الافتراضية للمنصة' : translateText('Reset to default theme')}
                  >
                    {resetting ? <Loader2 size={13.5} className="ws-spinner" /> : <RotateCcw size={13.5} />}
                    <span>{resetting ? (ar ? 'جارِ الاستعادة…' : translateText('Resetting…')) : ar ? 'السمة الافتراضية' : translateText('Reset to Default')}</span>
                  </button>
                </div>

                <div
                  className="ws-theme-grid"
                  role="radiogroup"
                  aria-label={ar ? 'السمة' : translateText('Themes Selector')}
                >
                  {(Object.entries(workspaceThemes) as [WorkspacePreferences['theme'], string][]).map(
                    ([themeKey, themeLabel]) => {
                      const isSelected = draft.theme === themeKey;
                      const palette = isSelected
                        ? activeShadedPalette
                        : (themePaletteDetails[themeKey] ?? themePaletteDetails.violet);
                      const activeBadgeColor = readableSurfaceForeground(palette.primary);
                      return (
                        <button
                          key={themeKey}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          className={`ws-theme-card${isSelected ? ' is-selected' : ''}`}
                          onClick={() => update('theme', themeKey)}
                          style={{
                            '--theme-primary': palette.primary,
                            '--theme-accent': palette.accent,
                            '--theme-soft': palette.soft,
                            '--theme-dark': palette.darkBg,
                          } as React.CSSProperties}
                        >
                          <div className="ws-theme-preview-banner">
                            <div className="ws-theme-mini-ui">
                              <span className="ws-theme-mini-sidebar" style={{ background: palette.darkBg }}>
                                <i style={{ background: palette.primary }} />
                                <i style={{ background: palette.accent, opacity: 0.75 }} />
                              </span>
                              <span className="ws-theme-mini-canvas">
                                <span className="ws-theme-mini-topbar">
                                  <b style={{ background: palette.primary }} />
                                  <em style={{ background: palette.accent }} />
                                </span>
                                <span className="ws-theme-mini-cards">
                                  <u style={{ borderColor: palette.accent }} />
                                  <u style={{ borderColor: palette.accent }} />
                                </span>
                              </span>
                            </div>
                            <div className="ws-theme-swatches" aria-hidden="true">
                              <span style={{ background: palette.primary }} title={ar ? 'اللون الأساسي' : translateText('Primary')} />
                              <span style={{ background: palette.accent }} title={ar ? 'اللون الثانوي' : translateText('Accent')} />
                              <span style={{ background: palette.darkBg }} title={ar ? 'السطح الداكن' : translateText('Surface Dark')} />
                            </div>
                          </div>

                          <div className="ws-theme-card-body">
                            <div className="ws-theme-card-title-row">
                              <b>{themeLabel}</b>
                              {isSelected ? (
                                <span className="ws-theme-active-badge" style={{ background: palette.primary, color: activeBadgeColor }}>
                                  <Check size={12} />
                                  {ar ? 'مفعل' : translateText('Active')}
                                </span>
                              ) : (
                                <span className="ws-theme-tag">
                                  {ar ? palette.badge[1] : translateText(palette.badge[0])}
                                </span>
                              )}
                            </div>
                            <small>{ar ? palette.desc[1] : translateText(palette.desc[0])}</small>
                          </div>
                        </button>
                      );
                    }
                  )}
                </div>

                {/* Per-Theme Hue-Locked Brightness & Shade Tuner */}
                <div className="ws-theme-shade-panel" role="group" aria-label={ar ? 'درجة اللون والسطوع داخل السمة' : translateText('Theme Shade & Brightness')}>
                  <div className="ws-theme-shade-header">
                    <div className="ws-theme-shade-title">
                      <span
                        className="ws-theme-shade-dot"
                        style={{ background: activeShadedPalette.primary }}
                        aria-hidden="true"
                      />
                      <div>
                        <h3>
                          {ar
                            ? `درجة اللون والسطوع — ${activeThemeLabel}`
                            : `${translateText('Brightness & Shade')} — ${activeThemeLabel}`}
                        </h3>
                        <p>
                          {ar
                            ? 'اضبط السطوع ودرجة اللون ضمن نفس العائلة اللونية المختارة في الوضعين الفاتح والداكن.'
                            : translateText('Adjust brightness and shades within the selected base color family across Light & Dark modes.')}
                        </p>
                      </div>
                    </div>

                    <div className="ws-theme-shade-meta">
                      <span
                        className="ws-theme-shade-hex-pill"
                        style={{ background: activeShadedPalette.primary, color: shadeBadgeFg }}
                        dir="ltr"
                      >
                        {activeShadedPalette.primary.toUpperCase()} ·{' '}
                        {activeBrightness === 0
                          ? (ar ? 'الأساسي' : 'Base')
                          : activeBrightness > 0
                            ? `+${activeBrightness}%`
                            : `${activeBrightness}%`}
                      </span>
                      {activeBrightness !== 0 && (
                        <button
                          type="button"
                          className="ws-theme-shade-reset-btn"
                          onClick={() => update('themeBrightness', 0)}
                          disabled={loading || busy || resetting}
                        >
                          <RotateCcw size={12} />
                          <span>{ar ? 'الدرجة الأصلية' : translateText('Reset shade')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="ws-theme-shade-controls">
                    <div className="ws-theme-shade-swatches" role="radiogroup" aria-label={ar ? 'درجات اللون الجاهزة' : translateText('Shade presets')}>
                      {shadeStops.map(stop => {
                        const selectedStop = Math.abs(activeBrightness - stop.offset) <= 4;
                        const stopFg = readableSurfaceForeground(stop.primary);
                        const stopTitle =
                          stop.offset === 0
                            ? (ar ? 'الدرجة الأساسية (0%)' : translateText('Base shade (0%)'))
                            : stop.offset < 0
                              ? (ar ? `أغمق (${stop.offset}%)` : `${translateText('Deeper')} (${stop.offset}%)`)
                              : (ar ? `أفتح (+${stop.offset}%)` : `${translateText('Brighter')} (+${stop.offset}%)`);
                        return (
                          <button
                            key={stop.offset}
                            type="button"
                            role="radio"
                            aria-checked={selectedStop}
                            aria-label={stopTitle}
                            title={stopTitle}
                            className={`ws-theme-shade-swatch${selectedStop ? ' is-active' : ''}${stop.offset === 0 ? ' is-base' : ''}`}
                            style={{ background: stop.primary, color: stopFg }}
                            onClick={() => update('themeBrightness', stop.offset)}
                          >
                            {selectedStop ? <Check size={12} /> : stop.offset === 0 ? <i /> : null}
                          </button>
                        );
                      })}
                    </div>

                    <div className="ws-theme-shade-slider-wrap">
                      <span className="ws-theme-shade-end-label">
                        <Moon size={12} />
                        {ar ? 'أغمق' : translateText('Deeper')}
                      </span>
                      <input
                        type="range"
                        dir="ltr"
                        className="ws-theme-shade-slider"
                        min={MIN_THEME_BRIGHTNESS}
                        max={MAX_THEME_BRIGHTNESS}
                        step={1}
                        value={activeBrightness}
                        aria-label={ar ? 'مستوى سطوع ودرجة السمة' : translateText('Theme brightness and shade')}
                        style={{
                          '--shade-track-start': deepStop.primary,
                          '--shade-track-mid': midStop.primary,
                          '--shade-track-end': brightStop.primary,
                          '--shade-thumb': activeShadedPalette.primary,
                        } as React.CSSProperties}
                        onChange={e => update('themeBrightness', clampThemeBrightness(Number(e.target.value)))}
                      />
                      <span className="ws-theme-shade-end-label">
                        <Sun size={12} />
                        {ar ? 'أفتح' : translateText('Brighter')}
                      </span>
                    </div>

                    <div className="ws-theme-shade-dual-preview" aria-hidden="true">
                      <span
                        className="ws-theme-shade-mode-chip is-light"
                        style={{ background: activeShadedPalette.soft, color: activeShadedPalette.hover, borderColor: activeShadedPalette.accent }}
                      >
                        <Sun size={11} />
                        {ar ? 'فاتح' : translateText('Light')}
                        <i style={{ background: activeShadedPalette.primary }} />
                      </span>
                      <span
                        className="ws-theme-shade-mode-chip is-dark"
                        style={{ background: activeShadedPalette.darkBg, color: activeShadedPalette.accent }}
                      >
                        <Moon size={11} />
                        {ar ? 'داكن' : translateText('Dark')}
                        <i style={{ background: activeShadedPalette.primary }} />
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 3: Regional & Appearance Defaults */}
              <div className="ws-section-block">
                <div className="ws-section-head">
                  <div>
                    <h2>
                      <Sparkles size={16} style={{ display: 'inline', marginInlineEnd: 8, verticalAlign: '-2px', color: 'var(--adm-accent, #6d28d9)' }} />
                      {ar ? 'اللغة والمنطقة والوضع الافتراضي' : translateText('Regional & Appearance Defaults')}
                    </h2>
                    <p>
                      {ar
                        ? 'تفضيلات العرض والعملة والمنطقة الزمنية الافتراضية.'
                        : translateText('Default display mode, language, currency, and timezone across this workspace.')}
                    </p>
                  </div>
                </div>

                <div className="adm-form adm-cms-fields">
                  <label>
                    {ar ? 'اختر اللغة' : translateText('Choose Language')}
                    <Select
                      label={ar ? 'اختر اللغة' : translateText('Choose Language')}
                      value={resetting ? preferenceDefaults.language : edits.language ?? effective.language}
                      onChange={value => update('language', value as WorkspacePreferences['language'])}
                      options={[
                        { value: 'ar', label: 'AR · Arabic' },
                        { value: 'en', label: 'EN · English' },
                        { value: 'nl', label: 'NL · Dutch' },
                        { value: 'de', label: 'DE · Deutsch' },
                      ]}
                    />
                  </label>
                  <label>
                    {ar ? 'الوضع الافتراضي' : translateText('Default Mode')}
                    <Select
                      label={ar ? 'الوضع الافتراضي' : translateText('Default Mode')}
                      value={resetting ? preferenceDefaults.mode : edits.mode ?? effective.mode}
                      onChange={value => update('mode', value as WorkspacePreferences['mode'])}
                      options={[
                        { value: 'light', label: ar ? 'فاتح' : translateText('Light') },
                        { value: 'dark', label: ar ? 'داكن' : translateText('Dark') },
                        { value: 'system', label: ar ? 'النظام' : translateText('System') },
                      ]}
                    />
                  </label>
                  <label>
                    {ar ? 'العملة' : translateText('Currency')}
                    <Select
                      label={ar ? 'العملة' : translateText('Currency')}
                      value={draft.currency}
                      onChange={value => update('currency', value)}
                      options={currencyOptions(ar ? 'ar' : 'en')}
                    />
                  </label>
                  <label>
                    {ar ? 'المنطقة الزمنية' : translateText('Timezone')}
                    <TimezoneSelect
                      value={draft.timezone}
                      onChange={value => update('timezone', value)}
                      disabled={loading || busy}
                    />
                  </label>
                </div>
              </div>

              <div className="ws-brand-save-footer">
                <div className="ws-brand-note">
                  <Info size={14} className="ws-brand-note-icon" />
                  <span>
                    {ar
                      ? 'تُطبّق التفضيلات على مستوى مساحة العمل بالكامل. تغيير العملة يؤثر على تنسيق العرض فقط.'
                      : translateText('Preferences apply globally across this workspace. Currency changes affect display format only.')}
                  </span>
                </div>
                <div className="ws-brand-save-actions">
                  {(error || loadError) && (
                    <p className="st-error" role="alert" style={{ margin: 0 }}>
                      {error || loadError}
                    </p>
                  )}
                  {saved && (
                    <p className="st-success" role="status" style={{ margin: 0 }}>
                      {ar ? 'تم الحفظ بنجاح' : translateText('Settings saved')}
                    </p>
                  )}
                  <button
                    type="button"
                    className="ws-reset-defaults-btn"
                    onClick={() => void save(true)}
                    disabled={loading || busy || resetting}
                    title={ar ? 'استعادة جميع الإعدادات الافتراضية' : translateText('Restore system defaults')}
                  >
                    {resetting ? <Loader2 size={13.5} className="ws-spinner" /> : <RotateCcw size={13.5} />}
                    <span>{resetting ? (ar ? 'جارِ الاستعادة…' : translateText('Resetting…')) : ar ? 'استعادة الافتراضي' : translateText('Reset to Default')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void save()}
                    className="adm-primary ws-save-btn"
                    disabled={!dirty || loading || busy || resetting || !!loadError}
                  >
                    {busy ? (
                      <>
                        <Loader2 size={14} className="ws-spinner" />
                        <span>{ar ? 'جارِ الحفظ…' : translateText('Saving…')}</span>
                      </>
                    ) : (
                      <span>{ar ? 'حفظ التغييرات' : translateText('Save changes')}</span>
                    )}
                  </button>
                </div>
              </div>
            </fieldset>
          </form>

          {/* Section 4: Dedicated Change Password with Auto-Logout */}
          {!workspaceOnly && <ChangePasswordCard className="w-full" />}
        </div>
      )}
    </div>
  );
}
