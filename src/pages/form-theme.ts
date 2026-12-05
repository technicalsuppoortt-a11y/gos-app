import type { CSSProperties } from 'react';
import type { BuilderPage, BuilderSection } from './BuilderWorkspace';
import { FORM_BACKGROUND_PRESETS } from './page-template-data';
import './form-theme.css';

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
/** Normalises #abc / #aabbcc (with or without '#') to lowercase #aabbcc, or '' when invalid. */
export function normalizeHexColor(value: string): string {
  const raw = value.trim().startsWith('#') ? value.trim() : '#' + value.trim();
  if (!HEX_COLOR.test(raw)) return '';
  const hex = raw.length === 4 ? '#' + raw.slice(1).split('').map(ch => ch + ch).join('') : raw;
  return hex.toLowerCase();
}
export function hexLuminance(hex: string): number {
  const value = normalizeHexColor(hex);
  if (!value) return 1;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function readableOn(hex: string): string {
  const l = hexLuminance(hex);
  return (l + 0.05) / (hexLuminance('#0f172a') + 0.05) > 1.05 / (l + 0.05) ? '#0f172a' : '#ffffff';
}

/** Resolve saved form appearance independently of the dashboard's light/dark mode. */
export function resolveFormTheme(page: Pick<BuilderPage, 'backgroundColor'>, block?: BuilderSection) {
  const content = block?.content ?? {};
  const preset = FORM_BACKGROUND_PRESETS.find(preset => preset.id === content.themeBackgroundId);
  const background = page.backgroundColor || preset?.background || '#ffffff';
  // Older theme changes wrote only styles; prefer that value when it matches the selected preset.
  const cardBackground = (preset && block?.styles.backgroundColor === preset.cardBackground ? preset.cardBackground : content.themeCardBg)
    || preset?.cardBackground || block?.styles.backgroundColor || '#ffffff';
  // Custom colour themes store an explicit light/dark flag computed from the chosen background.
  const customDark = content.themeIsDark === 'true' ? true : content.themeIsDark === 'false' ? false : undefined;
  const dark = preset?.isDark ?? customDark ?? /#(?:090d16|0b0f19|0f172a|111827|1e1b4b)\b/i.test(background);
  const accent = /^#[0-9a-f]{6}$/i.test(content.themeAccentColor || '') ? content.themeAccentColor : '';
  const text = content.themeTextColor || preset?.textColor || (dark ? '#f8fafc' : '#0f172a');
  const border = content.themeCardBorder || preset?.cardBorder || `1px solid ${dark ? '#475569' : '#e2e8f0'}`;
  const radius = content.themeCardRadius || '24px';
  const shadow = dark ? '0 24px 60px #00000045' : '0 20px 50px #17102e12';
  const variables = {
    '--form-text': text, '--form-text-muted': dark ? '#cbd5e1' : '#475569',
    '--form-bg': dark ? '#1e293b' : '#ffffff', '--form-surface': dark ? '#1e293b' : '#f8fafc',
    '--form-border': dark ? '#475569' : '#cbd5e1', '--form-card-bg': cardBackground,
    '--form-card-border': border, '--form-card-radius': radius, '--form-card-shadow': shadow,
    '--form-accent-text': accent || (dark ? '#A78BFA' : '#7C3AED'),
    ...(accent ? { '--form-accent': accent, '--form-on-accent': readableOn(accent) } : {}),
  } as CSSProperties;
  return { background, dark, text, accent, variables, cardStyle: { background: cardBackground, color: text, border, borderRadius: radius, boxShadow: shadow } as CSSProperties };
}
