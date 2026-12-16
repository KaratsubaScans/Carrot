import { describe, expect, it } from 'vitest';
import colourThemes from 'types/theme.types';
import { COMPOSITES, FOCUS_RING, blendHex, contrast, themeTokens } from './useTheme';

const ACCENT = '#f59e0b';

describe('theme contrast (WCAG AA)', () => {
  for (const name of Object.keys(colourThemes)) {
    it(`${name}: text/muted/accent >= 4.5 on both surfaces, focus >= 3`, () => {
      const t = themeTokens(name);
      expect(contrast(t.textOnBackground, t.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.textOnPanel, t.panel)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.mutedOnBackground, t.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.mutedOnPanel, t.panel)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.accentText, t.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.accentTextOnPanel, t.panel)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.focus, t.background)).toBeGreaterThanOrEqual(3);
      expect(contrast(t.focusOnPanel, t.panel)).toBeGreaterThanOrEqual(3);
    });

    it(`${name}: >= 4.5 on composite surfaces (glass/hero/chip/body tint)`, () => {
      const t = themeTokens(name);
      const panelText = [t.textOnPanel, t.mutedOnPanel, t.accentTextOnPanel];
      const bgText = [t.textOnBackground, t.mutedOnBackground, t.accentText];
      // Glass (97% panel) over the page background (header/toolbar) and
      // over arbitrary black/white pages/covers behind it.
      const glassSurfaces = [
        blendHex(t.background, t.panel, COMPOSITES.glassPanel),
        blendHex('#000000', t.panel, COMPOSITES.glassPanel),
        blendHex('#ffffff', t.panel, COMPOSITES.glassPanel),
      ];
      // Home hero gradient (accent into panel) and chip (accent into
      // panel, and chip sitting on the hero composite).
      const hero = blendHex(t.panel, ACCENT, COMPOSITES.heroAccent);
      const chip = blendHex(t.panel, ACCENT, COMPOSITES.chipAccent);
      const chipOnHero = blendHex(hero, ACCENT, COMPOSITES.chipAccent);
      // Manga hero: text sits on a solid panel sub-surface (the >=95%
      // gradient is decorative behind/around it), so surface = panel.
      const mangaHero = [t.panel];
      // Theme option focus background (selected option text sits on it).
      const optionFocus = blendHex(t.panel, t.textOnPanel, COMPOSITES.optionFocusText);
      for (const surface of [...glassSurfaces, hero, chip, chipOnHero, ...mangaHero, optionFocus]) {
        for (const fg of panelText) {
          expect(contrast(fg, surface), `${fg} on ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }
      // Chapter circle is inverted solid: panel-coloured label on
      // textOnPanel disc — AA by symmetry with textOnPanel on panel.
      expect(contrast(t.panel, t.textOnPanel)).toBeGreaterThanOrEqual(4.5);
      // Two-tone focus ring adjacency: dark/light tones contrast each
      // other, and at least one tone reaches >=3:1 against every surface
      // a control can sit on (bg, panel, glass composites, accent).
      expect(contrast(FOCUS_RING.dark, FOCUS_RING.light)).toBeGreaterThanOrEqual(3);
      const focusSurfaces = [
        t.background, t.panel, ...glassSurfaces, hero, t.textOnPanel,
        ACCENT, '#fbbf24', '#d97706', '#000000', '#ffffff',
      ];
      for (const surface of focusSurfaces) {
        const best = Math.max(
          contrast(FOCUS_RING.dark, surface), contrast(FOCUS_RING.light, surface));
        expect(best, `focus ring vs ${surface}`).toBeGreaterThanOrEqual(3);
      }
      // Body radial tints over the background.
      const bodySurfaces = [
        blendHex(t.background, ACCENT, COMPOSITES.bodyAccentTint),
        blendHex(t.background, t.panel, COMPOSITES.bodyPanelTint),
      ];
      for (const surface of bodySurfaces) {
        for (const fg of bgText) {
          expect(contrast(fg, surface), `${fg} on ${surface}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }
});
