import { Component, ReactNode } from 'react';
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return (
      <div className="p-6 pt-28" role="alert">
        <h1 className="heading">Something went wrong</h1>
        <p className="regular py-2">The reader hit an unexpected error.</p>
        <button type="button" className="min-h-11 px-4 rounded bg-panelBackgroundColour" onClick={() => window.location.assign('/')}>Return home</button>
      </div>
    );
    return this.props.children;
  }
}
