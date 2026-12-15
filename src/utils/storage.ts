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
    // carrotTheme is the single source of truth (header + reader share it).
    colourTheme: (() => { const t = safeGet(StorageKey.carrotTheme); return t && colourThemes[t] ? t : (typeof p.colourTheme === 'string' && colourThemes[p.colourTheme] ? p.colourTheme : 'Light'); })(),
    menuOpen: typeof p.menuOpen === 'boolean' ? p.menuOpen : defaultSettings.menuOpen,
    autoLoadChapter: typeof p.autoLoadChapter === 'boolean' ? p.autoLoadChapter : defaultSettings.autoLoadChapter,
  };
}
export const defaultKeyBindings: KeyBindings = { previousPage: 'k', nextPage: 'j', previousChapter: 'h', nextChapter: 'l' };
export function loadKeyBindings(): KeyBindings {
  const p = parseJson(safeGet(StorageKey.carrotKeyBindings));
  const out = { ...defaultKeyBindings };
  (Object.keys(out) as (keyof KeyBindings)[]).forEach((k) => {
    if (typeof p[k] === 'string' && (p[k] as string).length === 1 && p[k] !== ' ') out[k] = (p[k] as string).toLowerCase();
  });
  // Reject duplicates: later fields revert to their default (or a free key).
  const seen = new Set<string>();
  (Object.keys(out) as (keyof KeyBindings)[]).forEach((k) => {
    if (seen.has(out[k])) out[k] = seen.has(defaultKeyBindings[k]) ? '' : defaultKeyBindings[k];
    if (out[k]) seen.add(out[k]);
  });
  return out;
}
export function loadProgress(): Record<string, Progress> {
  const p = parseJson(safeGet(StorageKey.carrotProgress));
  const out: Record<string, Progress> = {};
  for (const [k, v] of Object.entries(p)) {
    if (v && typeof v === 'object') {
      const r = v as Record<string, unknown>;
      const clampIdx = (v: unknown) => Number.isInteger(v) ? Math.min(100000, Math.max(0, v as number)) : null;
      const chapter = clampIdx(r.chapter); const page = clampIdx(r.page);
      if (chapter !== null && page !== null) {
        out[k] = { chapter, page, updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) && r.updatedAt >= 0 ? r.updatedAt : 0 };
      }
    }
  }
  return out;
}
export function saveProgress(mangafile: string, chapter: number, page: number): void {
  if (!Number.isInteger(chapter) || !Number.isInteger(page) || chapter < 0 || page < 0) return;
  chapter = Math.min(chapter, 100000); page = Math.min(page, 100000);
  const all = loadProgress();
  all[mangafile] = { chapter, page, updatedAt: Date.now() };
  safeSet(StorageKey.carrotProgress, JSON.stringify(all));
}
