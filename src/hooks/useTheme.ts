import { useCallback, useEffect, useState } from 'react';
import { StorageKey } from 'types/reader.types';
import colourThemes, { hasTheme } from 'types/theme.types';
import { safeGet, safeSet } from 'utils/storage';

type Rgb = [number, number, number];
function parseHex(hex: string): Rgb {
  const m = String(hex).replace('#', '');
  const full = m.length === 3 ? m.split('').map((c) => c + c).join('') : m.padEnd(6, '0').slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0) as Rgb;
}
const toHex = (rgb: Rgb) => '#' + rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
const blend = (a: Rgb, b: Rgb, t: number): Rgb => a.map((v, i) => v + (b[i] - v) * t) as Rgb;
/** Blend hex `a` toward hex `b` by t (0..1). Exported for composite tests. */
export function blendHex(a: string, b: string, t: number): string {
  return toHex(blend(parseHex(a), parseHex(b), t));
}
/* Composite surface mixes used in CSS (index.css / Home / Manga).
 * Kept here so the contrast test can verify text tokens against the
 * actual composited surfaces, not just flat background/panel. */
export const COMPOSITES = {
  glassPanel: 1,           // --glass: solid panel (97% could not reach AA over both black and white in mid-grey themes)
  heroAccent: 0.03,        // home hero: accent 3% into panel
  chipAccent: 0,        // .chip: solid panel (accent border only)
  mangaHeroPanel: 0.95,    // manga hero gradient floor: panel >=95% over cover
  bodyAccentTint: 0.03,    // body radial: accent 3% over background
  bodyPanelTint: 0.12,     // body radial: panel 12% over background
  optionFocusText: 0,   // theme option focus: outline only, bg stays solid panel
} as const;

/* Two-tone focus ring (index.css): black outline + white halo. No single
 * colour reaches 3:1 against bg + panel + accent in every theme, but
 * black/white adjacency guarantees at least one tone contrasts strongly
 * with any surface (max contrast vs black/white is always >= ~4.58). */
export const FOCUS_RING = { dark: '#000000', light: '#ffffff' } as const;

function luminance(hex: string): number {
  const rgb = parseHex(hex).map((v) => v / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Blend `colour` toward black or white (whichever direction helps) until it
 *  reaches `target` contrast on `surface`, preserving hue as far as possible. */
export function correctContrast(colour: string, surface: string, target = 4.5): string {
  if (contrast(colour, surface) >= target) return colour;
  const base = parseHex(colour);
  const ends: Rgb[] = [[0, 0, 0], [255, 255, 255]];
  let best = colour; let bestRatio = contrast(colour, surface);
  for (const end of ends) {
    for (let t = 0.02; t <= 1.0001; t += 0.02) {
      const cand = toHex(blend(base, end, Math.min(t, 1)));
      const ratio = contrast(cand, surface);
      if (ratio > bestRatio) { best = cand; bestRatio = ratio; }
      if (ratio >= target) return cand;
    }
  }
  return best;
}

/** Like correctContrast, but the result must reach `target` on EVERY
 *  surface (composite glass/hero/chip surfaces, not just flat panel). */
export function correctContrastMulti(colour: string, surfaces: string[], target = 4.5): string {
  const minRatio = (c: string) => Math.min(...surfaces.map((s) => contrast(c, s)));
  if (minRatio(colour) >= target) return colour;
  const base = parseHex(colour);
  const ends: Rgb[] = [[0, 0, 0], [255, 255, 255]];
  let best = colour; let bestRatio = minRatio(colour);
  for (const end of ends) {
    for (let t = 0.005; t <= 1.0001; t += 0.005) {
      const cand = toHex(blend(base, end, Math.min(t, 1)));
      const ratio = minRatio(cand);
      if (ratio > bestRatio) { best = cand; bestRatio = ratio; }
      if (ratio >= target) return cand;
    }
  }
  return best;
}

export interface ThemeTokens {
  background: string; panel: string;
  textOnBackground: string; textOnPanel: string;
  mutedOnBackground: string; mutedOnPanel: string;
  accentText: string; accentTextOnPanel: string;
  focus: string; focusOnPanel: string; colorScheme: 'light' | 'dark';
}

/** Pure token derivation (unit-tested): every text token is corrected to
 *  >=4.5:1 against the surface it sits on. Themes often intend primaryText
 *  for the panel and secondaryText for the background (or vice versa), so
 *  per surface we start from whichever candidate already contrasts better. */
export function themeTokens(name: string): ThemeTokens {
  const c = hasTheme(name) ? colourThemes[name] : colourThemes['Light'];
  const pick = (surface: string) =>
    contrast(c.primaryText, surface) >= contrast(c.secondaryText, surface) ? c.primaryText : c.secondaryText;
  // Composite surfaces text actually sits on (mirrors CSS mixes).
  const ACCENT = '#f59e0b';
  const hero = blendHex(c.panelBackground, ACCENT, COMPOSITES.heroAccent);
  const panelSurfaces = [
    c.panelBackground,
    blendHex(c.background, c.panelBackground, COMPOSITES.glassPanel), // glass sits over bg; reader menu/toggle are solid panel
    blendHex('#000000', c.panelBackground, COMPOSITES.glassPanel), // glass over black page/cover
    blendHex('#ffffff', c.panelBackground, COMPOSITES.glassPanel), // glass over white page/cover
    hero,
    blendHex(c.panelBackground, ACCENT, COMPOSITES.chipAccent),
    blendHex(hero, ACCENT, COMPOSITES.chipAccent),
  ];
  const bgSurfaces = [
    c.background,
    blendHex(c.background, ACCENT, COMPOSITES.bodyAccentTint),
    blendHex(c.background, c.panelBackground, COMPOSITES.bodyPanelTint),
  ];
  const textOnBackground = correctContrastMulti(pick(c.background), bgSurfaces);
  let textOnPanel = correctContrastMulti(pick(c.panelBackground), panelSurfaces);
  // Option-focus bg is derived from the panel text colour; iterate to a
  // fixed point so the derived surface matches the final token.
  let panelSurfacesAll = panelSurfaces;
  for (let i = 0; i < 3; i += 1) {
    const optionFocus = blendHex(c.panelBackground, textOnPanel, COMPOSITES.optionFocusText);
    panelSurfacesAll = [...panelSurfaces, optionFocus];
    textOnPanel = correctContrastMulti(textOnPanel, panelSurfacesAll);
  }
  const muted = (text: string, surface: string, surfaces: string[]) =>
    correctContrastMulti(toHex(blend(parseHex(text), parseHex(surface), 0.28)), surfaces);
  return {
    background: c.background,
    panel: c.panelBackground,
    textOnBackground,
    textOnPanel,
    mutedOnBackground: muted(textOnBackground, c.background, bgSurfaces),
    mutedOnPanel: muted(textOnPanel, c.panelBackground, panelSurfacesAll),
    accentText: correctContrastMulti('#d97706', bgSurfaces),
    accentTextOnPanel: correctContrastMulti('#d97706', panelSurfacesAll),
    focus: correctContrastMulti('#d97706', bgSurfaces, 3),
    focusOnPanel: correctContrastMulti('#d97706', panelSurfacesAll, 3),
    colorScheme: luminance(c.background) < 0.18 ? 'dark' : 'light',
  };
}

export function applyTheme(name: string): void {
  const t = themeTokens(name);
  const root = document.documentElement.style;
  root.setProperty('--backgroundColour', t.background);
  root.setProperty('--panelBackgroundColour', t.panel);
  root.setProperty('--textOnBackground', t.textOnBackground);
  root.setProperty('--textOnPanel', t.textOnPanel);
  root.setProperty('--mutedOnBackground', t.mutedOnBackground);
  root.setProperty('--mutedOnPanel', t.mutedOnPanel);
  root.setProperty('--accent-text', t.accentText);
  root.setProperty('--accent-text-on-panel', t.accentTextOnPanel);
  root.setProperty('--focus-ring', t.focus);
  root.setProperty('--focus-ring-on-panel', t.focusOnPanel);
  // Back-compat aliases (background-surface text).
  root.setProperty('--primaryColour', t.textOnBackground);
  root.setProperty('--secondaryColour', t.textOnBackground);
  root.setProperty('color-scheme', t.colorScheme);
  document.documentElement.style.colorScheme = t.colorScheme;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', t.colorScheme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.panel);
  // Cache resolved vars for /theme-init.js pre-paint on the next load.
  safeSet('carrotThemeTokens', JSON.stringify({
    '--backgroundColour': t.background, '--panelBackgroundColour': t.panel,
    '--textOnBackground': t.textOnBackground, '--textOnPanel': t.textOnPanel,
    '--mutedOnBackground': t.mutedOnBackground, '--mutedOnPanel': t.mutedOnPanel,
    '--accent-text': t.accentText, '--accent-text-on-panel': t.accentTextOnPanel,
    '--focus-ring': t.focus, '--focus-ring-on-panel': t.focusOnPanel,
    '--primaryColour': t.textOnBackground, '--secondaryColour': t.textOnBackground,
    colorScheme: t.colorScheme,
  }));
}

/* Single source of truth: module-level store shared by header + reader,
 * synced across tabs via the storage event. */
let currentTheme: string = (() => {
  const saved = safeGet(StorageKey.carrotTheme);
  if (hasTheme(saved)) return saved;
  // Legacy migration: theme used to live only inside carrotSettings.
  try {
    const legacy = JSON.parse(safeGet(StorageKey.carrotSettings) || '{}') as { colourTheme?: unknown };
    if (hasTheme(legacy.colourTheme)) {
      safeSet(StorageKey.carrotTheme, legacy.colourTheme);
      return legacy.colourTheme;
    }
  } catch { /* malformed legacy settings: fall through */ }
  return 'Light';
})();
const listeners = new Set<(name: string) => void>();
function setThemeGlobal(name: string) {
  if (!hasTheme(name) || name === currentTheme) { if (hasTheme(name)) applyTheme(name); return; }
  currentTheme = name;
  safeSet(StorageKey.carrotTheme, name);
  applyTheme(name);
  listeners.forEach((fn) => fn(name));
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === StorageKey.carrotTheme && hasTheme(e.newValue) && e.newValue !== currentTheme) {
      currentTheme = e.newValue;
      applyTheme(currentTheme);
      listeners.forEach((fn) => fn(currentTheme));
    }
  });
}

export default function useTheme(): [string, (theme: string) => void] {
  const [theme, setThemeState] = useState(currentTheme);
  useEffect(() => {
    applyTheme(currentTheme);
    setThemeState(currentTheme);
    const fn = (name: string) => setThemeState(name);
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, []);
  const setTheme = useCallback((name: string) => setThemeGlobal(name), []);
  return [theme, setTheme];
}
