import { useState } from 'react';
import { CopyLinkIcon, CopyLinkSuccessIcon, ShareIcon } from './Icons';

export default function Share() {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const url = window.location.href;
  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
      else {
        const ta = document.createElement('textarea');
        ta.value = url; document.body.appendChild(ta);
        ta.select();
        // execCommand reports failure by returning false, not throwing.
        const ok = document.execCommand('copy');
        ta.remove();
        if (!ok) throw new Error('copy failed');
      }
      setState('copied');
    } catch { setState('failed'); }
    window.setTimeout(() => setState('idle'), 2000);
  };
  const nativeShare = async () => {
    try { await navigator.share({ title: document.title, url }); } catch { /* user cancelled */ }
  };
  return (
    <div className="flex flex-col gap-3 pt-1">
      <p className="text-sm text-muted">Anyone with this link lands on this exact page.</p>
      <div className="flex items-center gap-2">
        <input readOnly value={url} aria-label="Link to this page" onFocus={(e) => e.currentTarget.select()}
          className="h-11 min-w-0 flex-1 rounded-xl border px-3 text-base"
          style={{ borderColor: 'var(--hairline)', background: 'var(--backgroundColour)', color: 'var(--textOnBackground)' }} />
        <button type="button" className="btn btn-accent flex-none" onClick={copy}>
          {state === 'copied' ? <CopyLinkSuccessIcon /> : <CopyLinkIcon />}
          {state === 'copied' ? 'Copied' : 'Copy'}
        </button>
      </div>
      {typeof navigator.share === 'function' && (
        <button type="button" className="btn w-full" onClick={nativeShare}><ShareIcon /> Share via…</button>
      )}
      <span role="status" className="text-sm font-semibold" key={state}
        style={state !== 'idle' ? { animation: 'toast-in var(--dur) var(--ease-spring) both' } : undefined}>
        {state === 'copied' ? 'Link copied to clipboard' : state === 'failed' ? 'Copy failed — select the link above and copy it manually' : ''}
      </span>
    </div>
  );
}
