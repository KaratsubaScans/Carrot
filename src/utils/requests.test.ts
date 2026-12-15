import { describe, expect, it } from 'vitest';
import { chapterLabel, isValidMangafile, naturalCompare, safeCoverUrl } from './requests';
describe('mangafile validation', () => {
  it('accepts normal slugs', () => { expect(isValidMangafile('blue_lock')).toBe(true); });
  it('rejects traversal and static', () => {
    expect(isValidMangafile('..')).toBe(false);
    expect(isValidMangafile('../etc')).toBe(false);
    expect(isValidMangafile('static')).toBe(false);
    expect(isValidMangafile(undefined)).toBe(false);
  });
});
describe('ordering and labels', () => {
  it('natural sorts unpadded names', () => {
    expect(['chapter_10','chapter_9','chapter_100'].sort(naturalCompare)).toEqual(['chapter_9','chapter_10','chapter_100']);
  });
  it('parses real chapter numbers', () => {
    expect(chapterLabel('chapter_00057', 0)).toBe('57');
    expect(chapterLabel('chapter_10.5', 0)).toBe('10.5');
    expect(chapterLabel('special', 3)).toBe('4');
  });
});
describe('cover urls', () => {
  it('allows files-host covers', () => {
    expect(safeCoverUrl('https://files.karatsubascans.com/static/covers/x.jpg')).toContain('files.karatsubascans.com');
  });
  it('rejects third-party and javascript urls', () => {
    expect(safeCoverUrl('https://evil.example/x.jpg')).toBe('/placeholder.svg');
    expect(safeCoverUrl('javascript:alert(1)')).toBe('/placeholder.svg');
    expect(safeCoverUrl(undefined)).toBe('/placeholder.svg');
  });
});
