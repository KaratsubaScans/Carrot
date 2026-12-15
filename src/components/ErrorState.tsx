import { Link } from 'react-router-dom';
export default function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="p-6 pt-28 bg-backgroundColour text-secondaryColour" role="alert">
      <h1 className="heading">Something went wrong</h1>
      <p className="regular py-2">{message}</p>
      <div className="flex gap-3 pt-2">
        {onRetry && <button type="button" onClick={onRetry} className="min-h-11 px-4 rounded bg-panelBackgroundColour">Retry</button>}
        <Link to="/" className="min-h-11 px-4 rounded bg-panelBackgroundColour inline-flex items-center">Return home</Link>
      </div>
    </div>
  );
}
