/* Pre-paint theme: apply the token vars cached by applyTheme() on the
 * last visit, before first paint, so a dark theme never flashes Light.
 * External file (CSP script-src 'self'); whitelist of var names only. */
(function () {
  try {
    var raw = localStorage.getItem('carrotThemeTokens');
    if (!raw) return;
    var tokens = JSON.parse(raw);
    if (!tokens || typeof tokens !== 'object') return;
    var allowed = ['--backgroundColour', '--panelBackgroundColour', '--textOnBackground',
      '--textOnPanel', '--mutedOnBackground', '--mutedOnPanel', '--accent-text',
      '--accent-text-on-panel', '--focus-ring', '--focus-ring-on-panel',
      '--primaryColour', '--secondaryColour'];
    var root = document.documentElement.style;
    for (var i = 0; i < allowed.length; i += 1) {
      var v = tokens[allowed[i]];
      if (typeof v === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(v)) root.setProperty(allowed[i], v);
    }
    if (tokens.colorScheme === 'light' || tokens.colorScheme === 'dark') {
      root.setProperty('color-scheme', tokens.colorScheme);
      document.documentElement.style.colorScheme = tokens.colorScheme;
    }
  } catch (e) { /* storage unavailable: default Light paint */ }
})();
