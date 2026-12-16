import { ReaderMode, ImageSizing, ReaderSettings, KeyBindings, StorageKey, Progress, Chapter } from 'types/reader.types';
import { hasTheme } from 'types/theme.types';

export function safeGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function safeSet(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* private mode etc. */ }
}
function parseJson(raw: string | null): Record<string, unknown> {
  if (!raw) return Object.create(null) as Record<string, unknown>;
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return Object.create(null) as Record<string, unknown>;
    // Null-prototype copy: '__proto__'/'constructor' keys from storage are
    // inert own properties, never prototype lookups or pollution.
    const out = Object.create(null) as Record<string, unknown>;
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = val;
    return out;
  } catch { return Object.create(null) as Record<string, unknown>; }
}
/** Current persisted-settings version. v2 (round 7): reset a stored
 *  Fit Height sizing to Fit Width once — see loadSettings. */
export const SETTINGS_VERSION = 2;
export const defaultSettings: ReaderSettings = {
  readerMode: ReaderMode.longStrip, imageSizing: ImageSizing.fitWidth,
  colourTheme: 'Light', menuOpen: true, autoLoadChapter: true,
  settingsVersion: SETTINGS_VERSION,
};
export function loadSettings(): ReaderSettings {
  const p = parseJson(safeGet(StorageKey.carrotSettings));
  const storedVersion = typeof p.settingsVersion === 'number' && Number.isFinite(p.settingsVersion)
    ? p.settingsVersion : 1;
  const storedSizing = Object.values(ImageSizing).includes(p.imageSizing as ImageSizing)
    ? p.imageSizing as ImageSizing : defaultSettings.imageSizing;
  return {
    readerMode: Object.values(ReaderMode).includes(p.readerMode as ReaderMode) ? p.readerMode as ReaderMode : defaultSettings.readerMode,
    // One-time v1->v2 migration: Fit Height used to be the default and
    // a no-op in long-strip, and updateSettings persists the full
    // settings object on any patch — so pre-v2 storage saying
    // "Fit Height" almost never records a deliberate choice. Now that
    // Fit Height is a real viewport-tall strip mode (opt-in), reset it
    // to Fit Width once. The returned object carries v2, so the next
    // settings write persists the migration, and a Fit Height chosen
    // after that is stored at v2 and preserved.
    imageSizing: storedVersion < SETTINGS_VERSION && storedSizing === ImageSizing.fitHeight
      ? ImageSizing.fitWidth : storedSizing,
    settingsVersion: SETTINGS_VERSION,
    // carrotTheme is the single source of truth (header + reader share it).
    colourTheme: (() => { const t = safeGet(StorageKey.carrotTheme); return hasTheme(t) ? t : (hasTheme(p.colourTheme) ? p.colourTheme : 'Light'); })(),
    menuOpen: typeof p.menuOpen === 'boolean' ? p.menuOpen : defaultSettings.menuOpen,
    autoLoadChapter: typeof p.autoLoadChapter === 'boolean' ? p.autoLoadChapter : defaultSettings.autoLoadChapter,
  };
}
export const defaultKeyBindings: KeyBindings = { previousPage: 'k', nextPage: 'j', previousChapter: 'h', nextChapter: 'l' };
export function loadKeyBindings(): KeyBindings {
  const p = parseJson(safeGet(StorageKey.carrotKeyBindings));
  const out = { ...defaultKeyBindings };
  (Object.keys(out) as (keyof KeyBindings)[]).forEach((k) => {
    // '' is a deliberate off state (WCAG 2.1.4: character shortcuts
    // must be turn-off-able); it round-trips through storage.
    if (p[k] === '') out[k] = '';
    else if (typeof p[k] === 'string' && (p[k] as string).length === 1 && p[k] !== ' ') out[k] = (p[k] as string).toLowerCase();
  });
  // Reject duplicates: later fields revert to their default (or off).
  // Off bindings never clash with each other.
  const seen = new Set<string>();
  (Object.keys(out) as (keyof KeyBindings)[]).forEach((k) => {
    if (!out[k]) return;
    if (seen.has(out[k])) out[k] = seen.has(defaultKeyBindings[k]) ? '' : defaultKeyBindings[k];
    if (out[k]) seen.add(out[k]);
  });
  return out;
}

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export function parseProgress(raw: string | null): Record<string, Progress> {
  const p = parseJson(raw);
  const out: Record<string, Progress> = Object.create(null) as Record<string, Progress>;
  for (const [k, v] of Object.entries(p)) {
    if (DANGEROUS_KEYS.has(k)) continue;
    if (v && typeof v === 'object') {
      const r = v as Record<string, unknown>;
      const clampIdx = (val: unknown) => Number.isInteger(val) ? Math.min(100000, Math.max(0, val as number)) : null;
      const chapter = clampIdx(r.chapter); const page = clampIdx(r.page);
      if (chapter !== null && page !== null) {
        out[k] = {
          chapter, page,
          updatedAt: typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt) && r.updatedAt >= 0 ? r.updatedAt : 0,
          ...(typeof r.chapterName === 'string' && r.chapterName ? { chapterName: r.chapterName } : {}),
          ...(Number.isInteger(r.pages) && (r.pages as number) > 0
            ? { pages: Math.min(100000, r.pages as number) } : {}),
        };
      }
    }
  }
  return out;
}
export function loadProgress(): Record<string, Progress> {
  return parseProgress(safeGet(StorageKey.carrotProgress));
}

/** Merge two progress snapshots (cross-tab): per title the newer
 *  updatedAt wins; ties go to the further-along position. Neither input
 *  is mutated; result is null-prototype. */
export function mergeProgress(
  a: Record<string, Progress>, b: Record<string, Progress>,
): Record<string, Progress> {
  const out: Record<string, Progress> = Object.create(null) as Record<string, Progress>;
  for (const src of [a, b]) {
    for (const [k, v] of Object.entries(src)) {
      if (DANGEROUS_KEYS.has(k)) continue;
      const cur = out[k];
      if (!cur || v.updatedAt > cur.updatedAt ||
          (v.updatedAt === cur.updatedAt &&
            (v.chapter > cur.chapter || (v.chapter === cur.chapter && v.page > cur.page)))) {
        out[k] = v;
      }
    }
  }
  return out;
}

/** Re-anchor saved progress to the current chapter list: if the saved
 *  chapter name still exists, its current index wins over the saved
 *  index (chapters inserted/renumbered since). Falls back to the saved
 *  index clamped into range. Returns undefined for no progress/empty. */
export function resolveProgress(
  progress: Progress | undefined, chapters: Pick<Chapter, 'name'>[],
): Progress | undefined {
  if (!progress || chapters.length === 0) return undefined;
  const byName = progress.chapterName
    ? chapters.findIndex((c) => c.name === progress.chapterName) : -1;
  const chapter = byName >= 0 ? byName : Math.min(progress.chapter, chapters.length - 1);
  // Clamp the page too when the chapter's page count was stored: a
  // re-uploaded shorter chapter must not resume past its end.
  const page = progress.pages && progress.pages > 0
    ? Math.min(progress.page, progress.pages - 1) : progress.page;
  return { ...progress, chapter, page };
}

/** Fraction read (0..1) including page position within the chapter when
 *  the chapter's page count was stored; chapter-only otherwise. */
export function progressFraction(progress: Progress, totalChapters: number): number {
  if (totalChapters <= 0) return 0;
  const inChapter = progress.pages && progress.pages > 0
    ? Math.min(1, (progress.page + 1) / progress.pages) : 0;
  return Math.min(1, Math.max(0, (progress.chapter + inChapter) / totalChapters));
}

export function saveProgress(
  mangafile: string, chapter: number, page: number,
  opts: { chapterName?: string; pages?: number; updatedAt?: number } = {},
): void {
  if (DANGEROUS_KEYS.has(mangafile)) return;
  if (!Number.isInteger(chapter) || !Number.isInteger(page) || chapter < 0 || page < 0) return;
  const entry: Progress = {
    chapter: Math.min(chapter, 100000),
    page: Math.min(page, 100000),
    updatedAt: opts.updatedAt ?? Date.now(),
    ...(opts.chapterName ? { chapterName: opts.chapterName } : {}),
    ...(opts.pages && opts.pages > 0 ? { pages: opts.pages } : {}),
  };
  // Merge-on-save: re-read fresh (another tab may have written since we
  // loaded) and merge, so a stale tab can't clobber newer progress for
  // other titles — or a newer entry for this title.
  const all = mergeProgress(loadProgress(), { [mangafile]: entry });
  safeSet(StorageKey.carrotProgress, JSON.stringify(all));
}
