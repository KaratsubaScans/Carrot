import { useState } from 'react';
import { CopyLinkIcon, CopyLinkSuccessIcon } from './Icons';

export default function Share() {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const handleOnClick = async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(window.location.href);
      else {
        const ta = document.createElement('textarea');
        ta.value = window.location.href; document.body.appendChild(ta);
        ta.select(); document.execCommand('copy'); ta.remove();
      }
      setState('copied');
    } catch { setState('failed'); }
    window.setTimeout(() => setState('idle'), 2000);
  };
  return (
    <div className="flex items-center gap-2">
      <button type="button" aria-label="Copy link to this page" className="icon-btn" onClick={handleOnClick}>
        {state === 'copied' ? <CopyLinkSuccessIcon /> : <CopyLinkIcon />}
      </button>
      <span role="status" className="text-sm font-semibold" key={state} style={state !== 'idle' ? { animation: 'toast-in var(--dur) var(--ease-spring) both' } : undefined}>{state === 'copied' ? 'Link copied' : state === 'failed' ? 'Copy failed — copy the URL from the address bar' : ''}</span>
    </div>
  );
}
