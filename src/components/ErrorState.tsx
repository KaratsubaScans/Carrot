import { Link } from 'react-router-dom';
import Logo from 'assets/logo/logo.svg';
export default function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 pt-32 pb-16 text-textOnBackground" role="alert">
      <div className="mx-auto max-w-md rounded-cardlg bg-panelBackgroundColour panel-surface p-8 text-center"
        style={{ boxShadow: 'var(--shadow-lg)', border: '1px solid var(--hairline)', animation: 'pop-in var(--dur-slow) var(--ease-spring) both' }}>
        <img src={Logo} alt="" width={64} height={64} className="mx-auto opacity-70" style={{ animation: 'float-slow 5s ease-in-out infinite' }} />
        <h1 className="heading pt-4">Something went wrong</h1>
        <p className="regular py-2 text-muted">{message}</p>
        <div className="flex flex-wrap justify-center gap-3 pt-3">
          {onRetry && (
            <button type="button" className="btn btn-accent"
              onClick={() => {
                // Retry unmounts this whole state (parent swaps in its
                // loading UI, which announces via role="status"): hand
                // focus to the persistent <main> instead of <body>.
                document.getElementById('main')?.focus({ preventScroll: true });
                onRetry();
              }}>Retry</button>
          )}
          <Link to="/" className="btn">Return home</Link>
        </div>
      </div>
    </div>
  );
}
