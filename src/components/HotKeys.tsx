import { useState } from 'react';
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
  const capture = (field: keyof KeyBindings) => (e: React.KeyboardEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { setListening(null); return; }
    if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      setSettings({ [field]: e.key.toLowerCase() });
      setListening(null);
    }
  };
  return (
    <div>
      <p className="text-sm pb-2">Click a key, then press the new key. Arrow keys always work too.</p>
      {LABELS.map(({ key, label }) => (
        <div key={key} className="flex flex-row items-center space-x-4 py-1">
          <span className="flex-grow">{label}:</span>
          <button type="button" aria-label={`Rebind ${label}, currently ${settings[key]}`}
            className={`btn font-mono ${listening === key ? 'btn-accent' : ''}`} style={listening === key ? { animation: 'toast-in var(--dur) var(--ease-spring) both' } : undefined}
            onClick={() => setListening(key)} onKeyDown={listening === key ? capture(key) : undefined}
            onBlur={() => setListening(null)}>
            {listening === key ? 'press…' : settings[key]}
          </button>
        </div>
      ))}
    </div>
  );
}
