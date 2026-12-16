import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import {
  loadSettings, loadKeyBindings, defaultSettings,
  loadProgress, saveProgress, mergeProgress, parseProgress,
  resolveProgress, progressFraction,
} from './storage';
import { StorageKey, Progress, ImageSizing } from 'types/reader.types';

// vitest node env has no localStorage; storage helpers must not throw.
describe('storage validation without localStorage', () => {
  it('returns defaults', () => {
    expect(loadSettings()).toEqual(defaultSettings);
    expect(loadKeyBindings().nextPage).toBe('j');
    expect(loadProgress()).toEqual({});
  });
});

describe('progress storage', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('round-trips chapterName and pages', () => {
    saveProgress('blue_lock', 3, 7, { chapterName: 'chapter_4', pages: 20, updatedAt: 1000 });
    expect(loadProgress().blue_lock).toEqual({
      chapter: 3, page: 7, updatedAt: 1000, chapterName: 'chapter_4', pages: 20,
    });
  });

  it('merge-on-save preserves other titles written by another tab', () => {
    saveProgress('a', 1, 1, { updatedAt: 100 });
    // Another tab writes title b directly.
    store.set(StorageKey.carrotProgress, JSON.stringify({
      a: { chapter: 1, page: 1, updatedAt: 100 },
      b: { chapter: 5, page: 2, updatedAt: 200 },
    }));
    saveProgress('a', 2, 0, { updatedAt: 300 });
    const all = loadProgress();
    expect(all.a.chapter).toBe(2);
    expect(all.b).toEqual({ chapter: 5, page: 2, updatedAt: 200 });
  });

  it('merge-on-save does not clobber a newer entry for the same title', () => {
    store.set(StorageKey.carrotProgress, JSON.stringify({
      a: { chapter: 9, page: 9, updatedAt: 500 },
    }));
    saveProgress('a', 1, 1, { updatedAt: 100 }); // stale tab
    expect(loadProgress().a).toEqual({ chapter: 9, page: 9, updatedAt: 500 });
  });

  it('rejects dangerous keys and prototype pollution', () => {
    saveProgress('__proto__', 1, 1);
    expect(store.has(StorageKey.carrotProgress)).toBe(false);
    const parsed = parseProgress('{"__proto__":{"chapter":1,"page":1,"updatedAt":1},'
      + '"constructor":{"chapter":1,"page":1,"updatedAt":1},'
      + '"ok":{"chapter":2,"page":3,"updatedAt":4}}');
    expect(Object.keys(parsed)).toEqual(['ok']);
    expect(Object.getPrototypeOf(parsed)).toBeNull();
    expect(({} as Record<string, unknown>).chapter).toBeUndefined();
  });

  it('validates and clamps malformed entries', () => {
    const parsed = parseProgress(JSON.stringify({
      good: { chapter: 1, page: 2, updatedAt: 3, chapterName: 'c2', pages: 10 },
      neg: { chapter: -5, page: -1, updatedAt: -9 },
      frac: { chapter: 1.5, page: 2, updatedAt: 3 },
      junk: 'nope',
      badName: { chapter: 0, page: 0, updatedAt: 1, chapterName: 42, pages: -3 },
    }));
    expect(parsed.good).toEqual({ chapter: 1, page: 2, updatedAt: 3, chapterName: 'c2', pages: 10 });
    expect(parsed.neg).toEqual({ chapter: 0, page: 0, updatedAt: 0 });
    expect(parsed.frac).toBeUndefined();
    expect(parsed.junk).toBeUndefined();
    expect(parsed.badName).toEqual({ chapter: 0, page: 0, updatedAt: 1 });
  });

  it('theme names from storage cannot resolve via prototype', () => {
    store.set(StorageKey.carrotTheme, 'constructor');
    expect(loadSettings().colourTheme).toBe('Light');
    store.set(StorageKey.carrotTheme, '__proto__');
    expect(loadSettings().colourTheme).toBe('Light');
    store.set(StorageKey.carrotTheme, 'Dark');
    expect(loadSettings().colourTheme).toBe('Dark');
  });
});

describe('mergeProgress', () => {
  const p = (chapter: number, page: number, updatedAt: number): Progress => ({ chapter, page, updatedAt });
  it('newer updatedAt wins per title, union of keys', () => {
    const merged = mergeProgress(
      { a: p(1, 1, 100), b: p(2, 2, 100) },
      { a: p(5, 5, 50), c: p(3, 3, 10) },
    );
    expect(merged.a).toEqual(p(1, 1, 100));
    expect(merged.b).toEqual(p(2, 2, 100));
    expect(merged.c).toEqual(p(3, 3, 10));
    expect(Object.getPrototypeOf(merged)).toBeNull();
  });
  it('ties go to the further-along position', () => {
    expect(mergeProgress({ a: p(1, 9, 100) }, { a: p(2, 0, 100) }).a).toEqual(p(2, 0, 100));
    expect(mergeProgress({ a: p(2, 0, 100) }, { a: p(1, 9, 100) }).a).toEqual(p(2, 0, 100));
  });
});

describe('resolveProgress (re-anchor by chapter name)', () => {
  const chapters = [{ name: 'chapter_1' }, { name: 'chapter_1.5' }, { name: 'chapter_2' }];
  it('finds the saved chapter name at its new index', () => {
    const saved: Progress = { chapter: 1, page: 4, updatedAt: 1, chapterName: 'chapter_2' };
    expect(resolveProgress(saved, chapters)?.chapter).toBe(2);
  });
  it('falls back to clamped saved index when name is gone', () => {
    const saved: Progress = { chapter: 99, page: 0, updatedAt: 1, chapterName: 'deleted' };
    expect(resolveProgress(saved, chapters)?.chapter).toBe(2);
    const noName: Progress = { chapter: 1, page: 0, updatedAt: 1 };
    expect(resolveProgress(noName, chapters)?.chapter).toBe(1);
  });
  it('clamps page to the stored page count', () => {
    const saved: Progress = { chapter: 1, page: 99, updatedAt: 1, pages: 20 };
    expect(resolveProgress(saved, chapters)?.page).toBe(19);
    const unknown: Progress = { chapter: 1, page: 99, updatedAt: 1 };
    expect(resolveProgress(unknown, chapters)?.page).toBe(99);
  });
  it('undefined for missing progress or empty chapter list', () => {
    expect(resolveProgress(undefined, chapters)).toBeUndefined();
    expect(resolveProgress({ chapter: 0, page: 0, updatedAt: 1 }, [])).toBeUndefined();
  });
});

describe('settings v1->v2 fitHeight migration', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  it('resets a pre-versioning stored Fit Height to Fit Width once', () => {
    // Pre-v2 storage has no settingsVersion: Fit Height there was the
    // old no-op default persisted by any settings patch, not a choice.
    store.set(StorageKey.carrotSettings, JSON.stringify({
      readerMode: 'Long Strip', imageSizing: 'Fit Height', menuOpen: false,
    }));
    const s = loadSettings();
    expect(s.imageSizing).toBe(ImageSizing.fitWidth);
    expect(s.settingsVersion).toBe(2);
    expect(s.menuOpen).toBe(false); // other stored settings untouched
  });
  it('preserves a deliberate Fit Height stored at v2', () => {
    store.set(StorageKey.carrotSettings, JSON.stringify({
      imageSizing: 'Fit Height', settingsVersion: 2,
    }));
    expect(loadSettings().imageSizing).toBe(ImageSizing.fitHeight);
  });
  it('preserves other pre-v2 sizing choices', () => {
    store.set(StorageKey.carrotSettings, JSON.stringify({ imageSizing: 'Original' }));
    expect(loadSettings().imageSizing).toBe(ImageSizing.original);
    store.set(StorageKey.carrotSettings, JSON.stringify({ imageSizing: 'Fit Width' }));
    expect(loadSettings().imageSizing).toBe(ImageSizing.fitWidth);
  });
});

describe('key bindings off state', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  it('empty binding means off and round-trips; multiple offs do not clash', () => {
    store.set(StorageKey.carrotKeyBindings, JSON.stringify({
      previousPage: '', nextPage: '', previousChapter: 'h', nextChapter: 'l',
    }));
    const kb = loadKeyBindings();
    expect(kb.previousPage).toBe('');
    expect(kb.nextPage).toBe('');
    expect(kb.previousChapter).toBe('h');
  });
});

describe('progressFraction', () => {
  it('includes page position within the chapter', () => {
    // Chapter 2 of 10, page 10/20 => (1 + 0.5) / 10 = 15%
    expect(progressFraction({ chapter: 1, page: 9, updatedAt: 0, pages: 20 }, 10)).toBeCloseTo(0.15);
    expect(progressFraction({ chapter: 0, page: 0, updatedAt: 0, pages: 20 }, 10)).toBeCloseTo(0.005);
    expect(progressFraction({ chapter: 9, page: 19, updatedAt: 0, pages: 20 }, 10)).toBe(1);
  });
  it('chapter-only when page count unknown; clamps', () => {
    expect(progressFraction({ chapter: 2, page: 5, updatedAt: 0 }, 10)).toBeCloseTo(0.2);
    expect(progressFraction({ chapter: 99, page: 0, updatedAt: 0 }, 10)).toBe(1);
    expect(progressFraction({ chapter: 0, page: 0, updatedAt: 0 }, 0)).toBe(0);
  });
});
