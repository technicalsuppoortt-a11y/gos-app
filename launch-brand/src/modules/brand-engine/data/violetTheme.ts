import type { BrandColors, BrandTheme } from "./brandTheme.ts";
import { defaultBrandFont } from "./brandFonts.ts";

export const MIN_THEME_BRIGHTNESS = -40;
export const MAX_THEME_BRIGHTNESS = 40;
export const THEME_SHADE_PRESETS = [-36, -24, -12, 0, 12, 24, 36] as const;

export const VIOLET_BASE_PALETTE = {
  id: "violet-indigo",
  name: "Violet Indigo",
  nameAr: "Violet Indigo",
  primary: "#7C3AED",
  accent: "#A78BFA",
  soft: "#EDE9FE",
  hover: "#6D28D9",
  darkBg: "#0A0C1B",
  darkSurface: "#14182E",
  lightBg: "#F3F7FC",
  lightSurface: "#FFFFFF",
} as const;

export function clampThemeBrightness(raw: unknown): number {
  const num =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && raw.trim()
        ? Number(raw)
        : 0;
  if (!Number.isFinite(num)) return 0;
  return Math.max(MIN_THEME_BRIGHTNESS, Math.min(MAX_THEME_BRIGHTNESS, Math.round(num)));
}

export function extractVioletBrightnessFromPaletteId(
  paletteId?: string | null,
  explicitBrightness?: unknown,
): number {
  if (typeof explicitBrightness === "number" && Number.isFinite(explicitBrightness)) {
    return clampThemeBrightness(explicitBrightness);
  }
  if (typeof explicitBrightness === "string" && explicitBrightness.trim()) {
    const parsed = Number(explicitBrightness);
    if (Number.isFinite(parsed)) return clampThemeBrightness(parsed);
  }
  if (typeof paletteId === "string") {
    const match = paletteId.trim().match(/(?:workspace-violet|violet-indigo)-shade-(-?\d+)$/i);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed)) return clampThemeBrightness(parsed);
    }
  }
  return 0;
}

function hexToHsl(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? [...clean].map((c) => c + c).join("") : clean;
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
  let r = 0,
    g = 0,
    b = 0;
  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function mixHex(baseHex: string, targetHex: string, weight: number): string {
  const parse = (h: string) =>
    [0, 2, 4].map((i) => parseInt(h.replace("#", "").slice(i, i + 2), 16));
  const a = parse(baseHex);
  const b = parse(targetHex);
  return (
    "#" +
    a
      .map((ch, idx) =>
        Math.round(ch * (1 - weight) + b[idx]! * weight)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  ).toUpperCase();
}

function luminance(hex: string): number {
  const clean = hex.replace("#", "");
  const parts = clean.match(/.{2}/g);
  if (!parts || parts.length < 3) return 0;
  const channels = parts.slice(0, 3).map((v) => {
    const c = parseInt(v, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
}

export function readableVioletForeground(hex: string): "#11152D" | "#FFFFFF" {
  const bg = luminance(hex);
  const darkLum = luminance("#11152D");
  const whiteLum = 1;
  const contrastDark = (Math.max(bg, darkLum) + 0.05) / (Math.min(bg, darkLum) + 0.05);
  const contrastWhite = (Math.max(bg, whiteLum) + 0.05) / (Math.min(bg, whiteLum) + 0.05);
  return contrastDark > contrastWhite ? "#11152D" : "#FFFFFF";
}

/**
 * Hue-locked Violet Indigo shade resolver matching GOS-app `src/branding/workspaceTheme.ts`.
 */
export function resolveVioletPaletteWithBrightness(rawBrightness = 0) {
  const brightness = clampThemeBrightness(rawBrightness);
  if (brightness === 0) {
    return {
      primary: VIOLET_BASE_PALETTE.primary,
      accent: VIOLET_BASE_PALETTE.accent,
      soft: VIOLET_BASE_PALETTE.soft,
      hover: VIOLET_BASE_PALETTE.hover,
      darkBg: VIOLET_BASE_PALETTE.darkBg,
      darkSurface: VIOLET_BASE_PALETTE.darkSurface,
    };
  }
  const [h, s, baseL] = hexToHsl(VIOLET_BASE_PALETTE.primary);
  const [, accentS, baseAccentL] = hexToHsl(VIOLET_BASE_PALETTE.accent);
  const [, darkS, baseDarkL] = hexToHsl(VIOLET_BASE_PALETTE.darkBg);
  const ratio = brightness / 40;
  const minL = Math.max(13, baseL - 20);
  const maxL = Math.min(72, baseL + 28);
  const nextL = ratio < 0 ? baseL + (baseL - minL) * ratio : baseL + (maxL - baseL) * ratio;
  const nextS =
    ratio > 0
      ? Math.max(38, Math.min(96, s * (1 - ratio * 0.12)))
      : Math.max(42, Math.min(96, s * (1 + Math.abs(ratio) * 0.06)));

  const primary = hslToHex(h, nextS, nextL);
  const hoverL = Math.max(9, nextL - (nextL > 56 ? 9 : 7));
  const hover = hslToHex(h, nextS, hoverL);
  const accentL = Math.max(Math.min(88, nextL + 14), Math.min(90, baseAccentL + ratio * 12));
  const accent = hslToHex(h, Math.max(nextS * 0.85, accentS * 0.9), accentL);
  const softL = Math.max(88, Math.min(96.5, 93.5 + ratio * 2.2));
  const softS = Math.min(82, Math.max(36, nextS * 0.72));
  const soft = hslToHex(h, softS, softL);
  const darkL = Math.max(3.5, Math.min(11.5, baseDarkL + ratio * 2.8));
  const darkBg = hslToHex(h, Math.max(darkS, Math.min(48, nextS * 0.45)), darkL);
  const darkSurface = mixHex(darkBg, "#FFFFFF", 0.08);
  return { primary, accent, soft, hover, darkBg, darkSurface };
}

export function getVioletShadeStops() {
  return THEME_SHADE_PRESETS.map((offset) => {
    const pal = resolveVioletPaletteWithBrightness(offset);
    return { offset, ...pal };
  });
}

export function createVioletBrandTheme(
  rawBrightness = 0,
  base?: Partial<BrandTheme>,
): BrandTheme {
  const brightness = clampThemeBrightness(rawBrightness);
  const p = resolveVioletPaletteWithBrightness(brightness);
  const isBase = brightness === 0;
  const onAction = readableVioletForeground(p.primary);
  const light: BrandColors = {
    primary: p.primary,
    buttonBackground: p.primary,
    onPrimary: onAction,
    secondary: p.accent,
    background: isBase ? "#F3F7FC" : "#F8FAFC",
    surface: "#FFFFFF",
    text: "#0F172A",
    mutedText: "#475569",
    border: "#CBD5E1",
    headerBackground: "#FFFFFF",
    footerBackground: "#0D1022",
    success: "#047857",
    warning: "#B45309",
    error: "#BE123C",
    focus: p.primary,
  };
  const dark: BrandColors = {
    primary: p.accent,
    buttonBackground: p.primary,
    onPrimary: onAction,
    secondary: p.primary,
    background: p.darkBg,
    surface: p.darkSurface,
    text: "#F6F7FF",
    mutedText: "#C8D1ED",
    border: isBase ? "#2D3558" : mixHex(p.darkSurface, "#FFFFFF", 0.18),
    headerBackground: isBase ? "#11152A" : p.darkSurface,
    footerBackground: isBase ? "#11152A" : p.darkSurface,
    success: "#34D399",
    warning: "#FBBF24",
    error: "#FB7185",
    focus: p.accent,
  };
  return {
    version: 1,
    paletteId: isBase ? "violet-indigo" : `violet-indigo-shade-${brightness}`,
    themeBrightness: brightness,
    light,
    dark,
    typography: base?.typography ?? {
      heading: defaultBrandFont,
      body: defaultBrandFont,
      arabic: defaultBrandFont,
    },
    buttons: base?.buttons ?? { variant: "solid", shape: "rounded" },
    appearance: base?.appearance ?? { radius: 12, shadow: "soft", density: "comfortable" },
  };
}

export function applyLaunchBrandVioletTokens(
  root: HTMLElement | null,
  rawBrightness = 0,
  isDark = false,
): void {
  if (!root) return;
  const brightness = clampThemeBrightness(rawBrightness);
  const p = resolveVioletPaletteWithBrightness(brightness);
  const onAction = readableVioletForeground(p.primary);
  const set = (name: string, value: string) => root.style.setProperty(name, value);
  set("--lb-action-start", p.primary);
  set("--lb-action-mid", p.accent);
  set("--lb-action-end", p.hover);
  set("--lb-action", p.primary);
  set("--lb-action-hover", p.hover);
  set("--lb-on-action", onAction);
  set("--lb-accent", isDark ? p.accent : p.primary);
  set("--lb-accent-text", isDark ? p.accent : p.hover);
  set("--lb-accent-surface", isDark ? `color-mix(in srgb, ${p.primary} 22%, ${p.darkSurface})` : p.soft);
  set("--lb-accent-border", isDark ? `color-mix(in srgb, ${p.accent} 38%, transparent)` : `color-mix(in srgb, ${p.accent} 58%, #ffffff)`);
  set("--lb-gradient", `linear-gradient(105deg, ${p.primary} 0%, ${p.accent} 100%)`);
  set("--lb-gradient-hover", `linear-gradient(105deg, ${p.hover} 0%, ${p.primary} 100%)`);
  set("--lb-focus-ring", `0 0 0 2px var(--lb-card), 0 0 0 4px color-mix(in srgb, ${p.primary} 38%, transparent)`);
  if (isDark) {
    set("--lb-canvas", p.darkBg);
    set(
      "--lb-canvas-ambient",
      `radial-gradient(ellipse 840px 480px at 14% -6%, color-mix(in srgb, ${p.primary} 18%, transparent), transparent 62%), radial-gradient(ellipse 780px 460px at 92% 4%, color-mix(in srgb, ${p.accent} 12%, transparent), transparent 60%), ${p.darkBg}`,
    );
    set("--lb-card", p.darkSurface);
    set("--lb-card-subtle", mixHex(p.darkSurface, "#FFFFFF", 0.05));
    set("--lb-card-border", brightness === 0 ? "#2D3558" : mixHex(p.darkSurface, "#FFFFFF", 0.16));
  } else {
    set("--lb-canvas", "#F3F7FC");
    set(
      "--lb-canvas-ambient",
      `radial-gradient(ellipse 900px 500px at 14% -6%, color-mix(in srgb, ${p.primary} 9%, transparent), transparent 62%), radial-gradient(ellipse 820px 480px at 92% 4%, color-mix(in srgb, ${p.accent} 10%, transparent), transparent 60%), #F3F7FC`,
    );
    set("--lb-card", "#FFFFFF");
    set("--lb-card-subtle", "#F8FAFC");
    set("--lb-card-border", "#DCE3F0");
  }
}

export function readSharedWorkspaceBrightness(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const rawPre = window.localStorage.getItem("gos.preloader.brand");
    if (rawPre) {
      const parsed = JSON.parse(rawPre) as { themeBrightness?: unknown } | null;
      if (typeof parsed?.themeBrightness === "number" && Number.isFinite(parsed.themeBrightness)) {
        return clampThemeBrightness(parsed.themeBrightness);
      }
    }
    const rawWs = window.localStorage.getItem("gos.ws.appearance.active.v1");
    if (rawWs) {
      const parsed = JSON.parse(rawWs) as { values?: { themeBrightness?: unknown } } | null;
      if (typeof parsed?.values?.themeBrightness === "number" && Number.isFinite(parsed.values.themeBrightness)) {
        return clampThemeBrightness(parsed.values.themeBrightness);
      }
    }
  } catch {
    /* ignore restricted storage */
  }
  return null;
}

export function syncSharedWorkspaceBrightness(rawBrightness: number): void {
  if (typeof window === "undefined") return;
  const brightness = clampThemeBrightness(rawBrightness);
  const p = resolveVioletPaletteWithBrightness(brightness);
  try {
    const rawPre = window.localStorage.getItem("gos.preloader.brand");
    if (rawPre) {
      const parsed = JSON.parse(rawPre) as Record<string, unknown> | null;
      if (parsed && typeof parsed === "object") {
        window.localStorage.setItem(
          "gos.preloader.brand",
          JSON.stringify({
            ...parsed,
            theme: "violet",
            themeBrightness: brightness,
            primary: p.primary,
            hover: p.hover,
            accent: p.accent,
            soft: p.soft,
            darkBg: p.darkBg,
          }),
        );
      }
    }
    const rawWs = window.localStorage.getItem("gos.ws.appearance.active.v1");
    if (rawWs) {
      const parsed = JSON.parse(rawWs) as { values?: Record<string, unknown>; uid?: string; tenantId?: string } | null;
      if (parsed && typeof parsed === "object" && parsed.values && typeof parsed.values === "object") {
        const updated = JSON.stringify({
          ...parsed,
          values: {
            ...parsed.values,
            theme: "violet",
            themeBrightness: brightness,
            themeSource: "workspace",
          },
          updatedAt: Date.now(),
        });
        window.localStorage.setItem("gos.ws.appearance.active.v1", updated);
        if (parsed.uid && parsed.tenantId) {
          window.localStorage.setItem(`gos.ws.appearance.v1:${parsed.uid}:${parsed.tenantId}`, updated);
        }
      }
    }
  } catch {
    /* ignore restricted storage */
  }
}
