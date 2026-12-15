import { Component, ReactNode } from 'react';

// After a deploy, an already-open tab holds old hashed chunk names; the
// first lazy navigation then fails to fetch its chunk and lands here.
// Detect that case and reload once to pick up the new build instead of
// showing an error page.
const CHUNK_ERROR = /dynamically imported module|importing a module script failed|failed to fetch|chunkloaderror|loading chunk/i;

export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(error: unknown) {
    const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error);
    if (CHUNK_ERROR.test(msg)) {
      try {
        const last = Number(sessionStorage.getItem('carrot-chunk-reloaded') || 0);
        if (!last || Date.now() - last > 5 * 60 * 1000) {
          sessionStorage.setItem('carrot-chunk-reloaded', String(Date.now()));
          window.location.reload();
          return { failed: false };
        }
      } catch { /* storage unavailable: fall through to error UI */ }
    }
    return { failed: true };
  }
  componentDidMount() {
    // Clear the guard only after a sustained successful render, so a
    // persistently broken chunk can't reload-loop.
    this.clearTimer = window.setTimeout(() => {
      try { sessionStorage.removeItem('carrot-chunk-reloaded'); } catch { /* ignore */ }
    }, 30000);
  }
  componentWillUnmount() { window.clearTimeout(this.clearTimer); }
  private clearTimer = 0;
  render() {
    if (this.state.failed) return (
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-32 text-center" role="alert">
        <h1 className="heading">Something went wrong</h1>
        <p className="regular py-2">The reader hit an unexpected error. Reloading usually fixes it.</p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button type="button" className="btn btn-accent" onClick={() => window.location.reload()}>Reload page</button>
          <button type="button" className="btn" onClick={() => window.location.assign('/')}>Return home</button>
        </div>
      </div>
    );
    return this.props.children;
  }
}
