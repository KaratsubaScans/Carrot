import { useRef, useState } from 'react';
import { KeyBindings } from 'types/reader.types';

const LABELS: { key: keyof KeyBindings; label: string }[] = [
  { key: 'previousPage', label: 'Previous Page' },
  { key: 'nextPage', label: 'Next Page' },
  { key: 'previousChapter', label: 'Previous Chapter' },
  { key: 'nextChapter', label: 'Next Chapter' },
];
type Props = { settings: KeyBindings; setSettings: (s: Partial<KeyBindings>) => void };
export default function HotKeys({ settings, setSettings }: Props) {
  const [listening, setListening] = useState<keyof KeyBindings | null>(null);
  const [message, setMessage] = useState('');
  const rebindRefs = useRef<Partial<Record<keyof KeyBindings, HTMLButtonElement | null>>>({});
  const capture = (field: keyof KeyBindings) => (e: React.KeyboardEvent) => {
    // Tab must move focus (keyboard users tabbing through the dialog),
    // never be swallowed as a rebind attempt: cancel listening and let
    // the browser handle it.
    if (e.key === 'Tab') { setListening(null); return; }
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { setListening(null); return; }
    if (e.key === ' ' || e.key === 'Spacebar') {
      setMessage('Space cannot be a shortcut — it activates focused controls and scrolls. Pick another key.');
      return; // stay listening
    }
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const key = e.key.toLowerCase();
      const clash = LABELS.find(({ key: k }) => k !== field && settings[k] === key);
      if (clash) {
        setMessage(`“${key}” is already used for ${clash.label}. Pick another key.`);
        return; // stay listening
      }
      setSettings({ [field]: key });
      setMessage(`${LABELS.find(({ key: k }) => k === field)?.label} is now “${key}”.`);
      setListening(null);
    }
  };
  return (
    <div>
      <p className="text-sm pb-2">Click a key, then press the new key, or turn a shortcut off. Arrow keys always work too.</p>
      <p role="status" aria-live="polite" className="text-sm font-semibold pb-1">
        {listening ? `Listening for a new key for ${LABELS.find(({ key }) => key === listening)?.label}… press Escape to cancel.` : message}
      </p>
      {LABELS.map(({ key, label }) => (
        <div key={key} className="flex flex-row items-center space-x-4 py-1">
          <span className="flex-grow">{label}:</span>
          <button type="button" ref={(el) => { rebindRefs.current[key] = el; }}
            aria-label={`Rebind ${label}, currently ${settings[key] || 'off'}`}
            className={`btn font-mono ${listening === key ? 'btn-accent' : ''}`} style={listening === key ? { animation: 'toast-in var(--dur) var(--ease-spring) both' } : undefined}
            onClick={() => { setMessage(''); setListening(key); }} onKeyDown={listening === key ? capture(key) : undefined}
            onBlur={() => setListening(null)}>
            {listening === key ? 'press…' : settings[key] || 'off'}
          </button>
          <button type="button" className="btn" disabled={!settings[key]}
            aria-label={`Turn off ${label} shortcut`}
            onClick={() => {
              // This button disables itself on activation: hand focus
              // to the row's rebind button instead of dropping it to
              // <body> inside the modal.
              rebindRefs.current[key]?.focus();
              setListening(null); setSettings({ [key]: '' }); setMessage(`${label} shortcut is off.`);
            }}>
            Off
          </button>
        </div>
      ))}
    </div>
  );
}
