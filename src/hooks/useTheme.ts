import { useCallback, useEffect, useState } from 'react';
import { StorageKey } from 'types/reader.types';
import colourThemes from 'types/theme.types';
import { safeGet, safeSet } from 'utils/storage';

function luminance(hex: string): number {
  const m = hex.replace('#', '');
  const full = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  const rgb = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
export function contrast(a: string, b: string): number {
  try { const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (l1 + 0.05) / (l2 + 0.05); }
  catch { return 21; }
}
/** Guarantee readable text: if a theme's text colour fails WCAG AA on a background, swap to black/white. */
function readable(text: string, backgrounds: string[]): string {
  if (backgrounds.every((bg) => contrast(text, bg) >= 4.5)) return text;
  const worst = (c: string) => Math.min(...backgrounds.map((bg) => contrast(c, bg)));
  return worst('#000000') >= worst('#ffffff') ? '#000000' : '#ffffff';
}
export function applyTheme(name: string): void {
  const colours = colourThemes[name] || colourThemes['Light'];
  const root = document.documentElement.style;
  root.setProperty('--primaryColour', readable(colours.primaryText, [colours.background, colours.panelBackground]));
  root.setProperty('--secondaryColour', readable(colours.secondaryText, [colours.background, colours.panelBackground]));
  root.setProperty('--backgroundColour', colours.background);
  root.setProperty('--panelBackgroundColour', colours.panelBackground);
}
export default function useTheme(): [string, (theme: string) => void] {
  const [theme, setThemeState] = useState(() => {
    const saved = safeGet(StorageKey.carrotTheme);
    return saved && colourThemes[saved] ? saved : 'Light';
  });
  useEffect(() => { applyTheme(theme); }, [theme]);
  const setTheme = useCallback((name: string) => {
    if (!colourThemes[name]) return;
    safeSet(StorageKey.carrotTheme, name);
    setThemeState(name);
  }, []);
  return [theme, setTheme];
}
