import { useCallback, useEffect, useState } from 'react';
import { StorageKey } from 'types/reader.types';
import colourThemes from 'types/theme.types';
import { safeGet, safeSet } from 'utils/storage';

type Rgb = [number, number, number];
function parseHex(hex: string): Rgb {
  const m = String(hex).replace('#', '');
  const full = m.length === 3 ? m.split('').map((c) => c + c).join('') : m.padEnd(6, '0').slice(0, 6);
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0) as Rgb;
}
const toHex = (rgb: Rgb) => '#' + rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
const blend = (a: Rgb, b: Rgb, t: number): Rgb => a.map((v, i) => v + (b[i] - v) * t) as Rgb;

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
  const c = colourThemes[name] || colourThemes['Light'];
  const pick = (surface: string) =>
    contrast(c.primaryText, surface) >= contrast(c.secondaryText, surface) ? c.primaryText : c.secondaryText;
  const textOnBackground = correctContrast(pick(c.background), c.background);
  const textOnPanel = correctContrast(pick(c.panelBackground), c.panelBackground);
  const muted = (text: string, surface: string) =>
    correctContrast(toHex(blend(parseHex(text), parseHex(surface), 0.28)), surface);
  return {
    background: c.background,
    panel: c.panelBackground,
    textOnBackground,
    textOnPanel,
    mutedOnBackground: muted(textOnBackground, c.background),
    mutedOnPanel: muted(textOnPanel, c.panelBackground),
    accentText: correctContrast('#d97706', c.background),
    accentTextOnPanel: correctContrast('#d97706', c.panelBackground),
    focus: correctContrast('#d97706', c.background, 3),
    focusOnPanel: correctContrast('#d97706', c.panelBackground, 3),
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
}

/* Single source of truth: module-level store shared by header + reader,
 * synced across tabs via the storage event. */
let currentTheme: string = (() => {
  const saved = safeGet(StorageKey.carrotTheme);
  return saved && colourThemes[saved] ? saved : 'Light';
})();
const listeners = new Set<(name: string) => void>();
function setThemeGlobal(name: string) {
  if (!colourThemes[name] || name === currentTheme) { if (colourThemes[name]) applyTheme(name); return; }
  currentTheme = name;
  safeSet(StorageKey.carrotTheme, name);
  applyTheme(name);
  listeners.forEach((fn) => fn(name));
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === StorageKey.carrotTheme && e.newValue && colourThemes[e.newValue] && e.newValue !== currentTheme) {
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
