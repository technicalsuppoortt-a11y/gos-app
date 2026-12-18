import type { PhoenixBrand } from '../backend/phoenixBrand';
import type { WorkspacePreferences } from '../backend/workspacePreferences';

export const themePaletteDetails: Record<
  WorkspacePreferences['theme'],
  {
    primary: string;
    accent: string;
    soft: string;
    hover: string;
    darkBg: string;
    badge: [string, string];
    desc: [string, string];
  }
> = {
  violet: {
    primary: '#7c3aed',
    accent: '#a78bfa',
    soft: '#ede9fe',
    hover: '#6d28d9',
    darkBg: '#0a0c1b',
    badge: ['Default Brand', 'السمة الافتراضية'],
    desc: ['Signature royal violet & indigo contrast', 'بنفسجي ملكي متوازن وعصري'],
  },
  slate: {
    primary: '#334155',
    accent: '#cbd5e1',
    soft: '#e2e8f0',
    hover: '#1e293b',
    darkBg: '#0f172a',
    badge: ['Minimal Pro', 'احترافي هادئ'],
    desc: ['Crisp architectural slate & neutral tones', 'درجات رمادية نظيفة ومريحة للعين'],
  },
  midnight: {
    primary: '#4338ca',
    accent: '#a5b4fc',
    soft: '#e0e7ff',
    hover: '#3730a3',
    darkBg: '#080e21',
    badge: ['High Contrast', 'تباين عالي'],
    desc: ['Electric indigo with deep midnight surfaces', 'نيلي غامق مع تباين واضح وحديث'],
  },
  emerald: {
    primary: '#047857',
    accent: '#6ee7b7',
    soft: '#d1fae5',
    hover: '#065f46',
    darkBg: '#0c1917',
    badge: ['Enterprise', 'مؤسسي'],
    desc: ['Refined emerald green for growth & finance', 'أخضر زمردي أنيق للنمو والأعمال'],
  },
  amber: {
    primary: '#d97706',
    accent: '#fcd34d',
    soft: '#fef3c7',
    hover: '#b45309',
    darkBg: '#18130d',
    badge: ['Warm Energy', 'دافئ وحيوي'],
    desc: ['Golden sunset amber with warm highlights', 'عنبر ذهبي دافئ بلمسات مشرقة'],
  },
  ocean: {
    primary: '#0284c7',
    accent: '#7dd3fc',
    soft: '#e0f2fe',
    hover: '#0369a1',
    darkBg: '#0b1622',
    badge: ['Modern SaaS', 'تقني حديث'],
    desc: ['Clear ocean cyan for modern cloud teams', 'أزرق محيطي صافٍ للفرق التقنية'],
  },
  royal: {
    primary: '#7e22ce',
    accent: '#d8b4fe',
    soft: '#f3e8ff',
    hover: '#6b21a8',
    darkBg: '#13091f',
    badge: ['Royal Luxury', 'ملكي فاخر'],
    desc: ['Vibrant royal purple with noble highlights', 'أرجواني ملكي فاخر للمشاريع الرائدة'],
  },
  crimson: {
    primary: '#be123c',
    accent: '#fda4af',
    soft: '#ffe4e6',
    hover: '#9f1239',
    darkBg: '#1c0a10',
    badge: ['Executive', 'تنفيذي قيادي'],
    desc: ['Bold crimson red for high-impact leadership', 'قرمزي جريء للعلامات التجارية القيادية'],
  },
  cyber: {
    primary: '#0d9488',
    accent: '#5eead4',
    soft: '#ccfbf1',
    hover: '#0f766e',
    darkBg: '#041716',
    badge: ['Tech Futuristic', 'تقني مستقبلي'],
    desc: ['High-tech cyber teal with luminous accents', 'تيل سيبراني تقني بلمسات متوهجة'],
  },
  minimalist: {
    primary: '#18181b',
    accent: '#a1a1aa',
    soft: '#f4f4f5',
    hover: '#09090b',
    darkBg: '#09090b',
    badge: ['Monochrome', 'أحادي نقي'],
    desc: ['Pure black & white aesthetic for design purists', 'تصميم أحادي نقي لمحبي البساطة المطلقة'],
  },
};

type WorkspaceGradients = Record<'buttonGradient' | 'navGradient' | 'sidebarGradient' | 'canvasGradient' | 'cardHeaderGradient', string>;
type WorkspaceTheme = NonNullable<PhoenixBrand['theme']> & { gradients: Record<'light' | 'dark', WorkspaceGradients> };

function mixHex(baseHex: string, targetHex: string, weight: number): string {
  const parse = (h: string) => [0, 2, 4].map(i => parseInt(h.replace('#', '').slice(i, i + 2), 16));
  const a = parse(baseHex), b = parse(targetHex);
  return '#' + a.map((ch, idx) => Math.round(ch * (1 - weight) + b[idx] * weight).toString(16).padStart(2, '0')).join('');
}

function hexToHsl(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? [...clean].map(c => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return [h, s * 100, l * 100];
}

function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0, g = 0, b = 0;
  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Computes a hue-locked shade variation of a workspace theme palette.
 * Preserves the exact base color family (e.g. Emerald green stays green from deep forest to bright mint)
 * while smoothly adapting primary, hover, accent, soft tint, and dark surface luminance across Light & Dark modes.
 */
export function resolveThemePaletteWithBrightness(
  id: WorkspacePreferences['theme'],
  rawBrightness = 0,
): (typeof themePaletteDetails)[WorkspacePreferences['theme']] {
  const base = themePaletteDetails[id] ?? themePaletteDetails.violet;
  const brightness = Number.isFinite(rawBrightness) ? Math.max(-40, Math.min(40, Math.round(rawBrightness))) : 0;
  if (brightness === 0) return base;

  const [h, s, baseL] = hexToHsl(base.primary);
  const [, accentS, baseAccentL] = hexToHsl(base.accent);
  const [, darkS, baseDarkL] = hexToHsl(base.darkBg);
  const ratio = brightness / 40; // -1 .. +1
  const isNeutral = s <= 18;

  const minL = isNeutral ? 7 : Math.max(13, baseL - 20);
  const maxL = isNeutral ? 62 : Math.min(72, baseL + 28);
  const nextL = ratio < 0
    ? baseL + (baseL - minL) * ratio
    : baseL + (maxL - baseL) * ratio;

  const nextS = isNeutral
    ? s
    : ratio > 0
      ? Math.max(38, Math.min(96, s * (1 - ratio * 0.12)))
      : Math.max(42, Math.min(96, s * (1 + Math.abs(ratio) * 0.06)));

  const primary = hslToHex(h, nextS, nextL);
  const hoverL = Math.max(isNeutral ? 4 : 9, nextL - (nextL > 56 ? 9 : 7));
  const hover = hslToHex(h, nextS, hoverL);

  const accentL = Math.max(
    Math.min(88, nextL + 14),
    Math.min(90, baseAccentL + ratio * 12),
  );
  const accent = hslToHex(h, isNeutral ? accentS : Math.max(nextS * 0.85, accentS * 0.9), accentL);

  const softL = Math.max(88, Math.min(96.5, 93.5 + ratio * 2.2));
  const softS = isNeutral ? Math.min(24, s * 0.8) : Math.min(82, Math.max(36, nextS * 0.72));
  const soft = hslToHex(h, softS, softL);

  const darkL = Math.max(3.5, Math.min(11.5, baseDarkL + ratio * 2.8));
  const darkBg = hslToHex(h, isNeutral ? darkS : Math.max(darkS, Math.min(48, nextS * 0.45)), darkL);

  return {
    ...base,
    primary,
    accent,
    soft,
    hover,
    darkBg,
  };
}

export const THEME_SHADE_PRESETS = [-36, -24, -12, 0, 12, 24, 36] as const;

export function getThemeShadeStops(id: WorkspacePreferences['theme']) {
  return THEME_SHADE_PRESETS.map(offset => {
    const pal = resolveThemePaletteWithBrightness(id, offset);
    return {
      offset,
      primary: pal.primary,
      accent: pal.accent,
      soft: pal.soft,
      darkBg: pal.darkBg,
    };
  });
}

export function workspaceTheme(id: WorkspacePreferences['theme'], rawBrightness = 0): WorkspaceTheme {
  const brightness = Number.isFinite(rawBrightness) ? Math.max(-40, Math.min(40, Math.round(rawBrightness))) : 0;
  const p = resolveThemePaletteWithBrightness(id, brightness);
  const violet = id === 'violet' && brightness === 0;
  const darkSurface = violet ? '#14182e' : mixHex(p.darkBg, '#ffffff', 0.08);
  const buttonEnd = violet ? '#A78BFA' : 'color-mix(in srgb, ' + p.primary + ' 80%, ' + p.hover + ')';
  const buttonGradient = 'linear-gradient(115deg, ' + p.primary + ', ' + buttonEnd + ')';
  const lightBackground = violet ? '#f3f7fc' : '#f8fafc';
  // Upklick's official palette (671c48c) and shell (202efed's parent).
  const navGradient = violet ? 'linear-gradient(105deg, #7C3AED 0%, #A78BFA 58%, #A78BFA 100%)' : buttonGradient;
  return {
    paletteId: brightness !== 0 ? `workspace-${id}-shade-${brightness}` : `workspace-${id}`,
    gradients: {
      light: {
        buttonGradient,
        navGradient: navGradient,
        sidebarGradient: violet
          ? 'linear-gradient(180deg, #f7faff 0%, #f3f7fc 100%)'
          : 'linear-gradient(180deg, #fff, color-mix(in srgb, ' + p.soft + ' 42%, #f5f8fc))',
        canvasGradient: 'linear-gradient(160deg, #fff, ' + lightBackground + ')',
        cardHeaderGradient: 'linear-gradient(105deg, color-mix(in srgb, ' + p.soft + ' 38%, #fff), #fff)',
      },
      dark: {
        buttonGradient,
        navGradient: navGradient,
        sidebarGradient: violet
          ? 'linear-gradient(180deg, #12162b 0%, #0d1022 100%)'
          : 'linear-gradient(180deg, ' + darkSurface + ', ' + p.darkBg + ')',
        canvasGradient: violet ? 'radial-gradient(65% 48% at 14% 0%, rgba(124, 58, 237, 0.16), transparent 68%), radial-gradient(52% 42% at 88% 8%, rgba(167, 139, 250, 0.10), transparent 65%), linear-gradient(180deg, #0b0e20 0%, #090b19 100%)' : 'linear-gradient(160deg, color-mix(in srgb, ' + p.darkBg + ', ' + p.primary + ' 12%), ' + p.darkBg + ')',
        cardHeaderGradient: 'linear-gradient(105deg, color-mix(in srgb, ' + darkSurface + ', ' + p.primary + ' 15%), ' + darkSurface + ')',
      },
    },
    light: {
      primary: p.primary,
      hover: p.hover,
      buttonBackground: p.primary,
      background: lightBackground,
      surface: '#ffffff',
      text: violet ? '#0F172A' : '#172033',
      mutedText: '#475569',
      border: '#cbd5e1',
      soft: p.soft,
      success: '#047857',
      headerBackground: '#ffffff',
      footerBackground: '#ffffff',
    },
    dark: {
      primary: p.accent,
      hover: p.primary,
      buttonBackground: p.primary,
      background: p.darkBg,
      surface: darkSurface,
      text: '#f6f7ff',
      mutedText: '#c8d1ed',
      border: violet ? '#2d3558' : 'color-mix(in srgb, ' + darkSurface + ', white 18%)',
      soft: violet ? '#271f4a' : 'color-mix(in srgb, ' + darkSurface + ', ' + p.accent + ' 16%)',
      success: '#6ee7b7',
      headerBackground: violet ? '#11152a' : darkSurface,
      footerBackground: violet ? '#11152a' : darkSurface,
    },
    typography: { heading: 'Inter', body: 'Inter', arabic: 'Cairo' },
    buttons: { shape: 'rounded', variant: 'solid' },
    appearance: { radius: 12, shadow: 'soft', density: 'comfortable' },
  };
}
