import { describe, expect, it } from 'vitest';
import colourThemes from 'types/theme.types';
import { contrast, themeTokens } from './useTheme';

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
  }
});
