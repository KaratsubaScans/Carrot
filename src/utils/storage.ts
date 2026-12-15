import { ReaderMode, ImageSizing, ReaderSettings, KeyBindings, StorageKey, Progress } from 'types/reader.types';
import colourThemes from 'types/theme.types';

export function safeGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function safeSet(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* private mode etc. */ }
}
function parseJson(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try { const v = JSON.parse(raw); return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}; }
  catch { return {}; }
}
export const defaultSettings: ReaderSettings = {
  readerMode: ReaderMode.longStrip, imageSizing: ImageSizing.fitHeight,
  colourTheme: 'Light', menuOpen: true, autoLoadChapter: true,
};
export function loadSettings(): ReaderSettings {
  const p = parseJson(safeGet(StorageKey.carrotSettings));
  return {
    readerMode: Object.values(ReaderMode).includes(p.readerMode as ReaderMode) ? p.readerMode as ReaderMode : defaultSettings.readerMode,
    imageSizing: Object.values(ImageSizing).includes(p.imageSizing as ImageSizing) ? p.imageSizing as ImageSizing : defaultSettings.imageSizing,
    colourTheme: typeof p.colourTheme === 'string' && colourThemes[p.colourTheme] ? p.colourTheme : (safeGet(StorageKey.carrotTheme) && colourThemes[safeGet(StorageKey.carrotTheme) as string] ? safeGet(StorageKey.carrotTheme) as string : 'Light'),
    menuOpen: typeof p.menuOpen === 'boolean' ? p.menuOpen : defaultSettings.menuOpen,
    autoLoadChapter: typeof p.autoLoadChapter === 'boolean' ? p.autoLoadChapter : defaultSettings.autoLoadChapter,
  };
}
export const defaultKeyBindings: KeyBindings = { previousPage: 'k', nextPage: 'j', previousChapter: 'h', nextChapter: 'l' };
export function loadKeyBindings(): KeyBindings {
  const p = parseJson(safeGet(StorageKey.carrotKeyBindings));
  const out = { ...defaultKeyBindings };
  (Object.keys(out) as (keyof KeyBindings)[]).forEach((k) => {
    if (typeof p[k] === 'string' && (p[k] as string).length === 1) out[k] = p[k] as string;
  });
  return out;
}
export function loadProgress(): Record<string, Progress> {
  const p = parseJson(safeGet(StorageKey.carrotProgress));
  const out: Record<string, Progress> = {};
  for (const [k, v] of Object.entries(p)) {
    if (v && typeof v === 'object') {
      const r = v as Record<string, unknown>;
      if (Number.isInteger(r.chapter) && Number.isInteger(r.page)) {
        out[k] = { chapter: r.chapter as number, page: r.page as number, updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : 0 };
      }
    }
  }
  return out;
}
export function saveProgress(mangafile: string, chapter: number, page: number): void {
  const all = loadProgress();
  all[mangafile] = { chapter, page, updatedAt: Date.now() };
  safeSet(StorageKey.carrotProgress, JSON.stringify(all));
}
