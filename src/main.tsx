import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

/* Static SEO tags in index.html are for crawlers/unfurlers that don't run
 * JS. Once React mounts, Helmet owns the head — remove the static copies
 * so every route has exactly one canonical/description/OG set, and
 * Reader/NotFound don't inherit the home canonical. */
document.querySelectorAll('[data-static-seo]').forEach((el) => el.remove());
// Prerendered ComicSeries JSON-LD: Helmet emits the live copy on Manga.
document.getElementById('ld-comicseries')?.remove();

createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode><App /></React.StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      // Periodic update check: long-lived tabs pick up new deploys.
      const check = () => { reg.update().catch(() => { /* offline */ }); };
      window.setInterval(check, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    }).catch(() => { /* offline support is optional */ });
  });
}
