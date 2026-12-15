import { describe, expect, it, beforeEach } from 'vitest';
import { loadSettings, loadKeyBindings, defaultSettings } from './storage';
// vitest node env has no localStorage; storage helpers must not throw.
describe('storage validation without localStorage', () => {
  beforeEach(() => { /* no-op */ });
  it('returns defaults', () => {
    expect(loadSettings()).toEqual(defaultSettings);
    expect(loadKeyBindings().nextPage).toBe('j');
  });
});
