/** Copy link / Copy citation. */
import { useEffect, useState } from 'react';
import { useMetaStats } from '../hooks';
import { citation } from '../lib/format';

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export default function CopyButton({ what = 'link' }: { what?: 'link' | 'citation' }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle');
  const { data } = useMetaStats();

  useEffect(() => {
    if (state === 'idle') return;
    const id = setTimeout(() => setState('idle'), 1800);
    return () => clearTimeout(id);
  }, [state]);

  const label = what === 'link' ? 'Copy link' : 'Copy citation';
  return (
    <button
      type="button"
      className="cv-btn cv-copy"
      onClick={async () => {
        const url = window.location.href;
        const ok = await copy(what === 'link' ? url : citation(url, data?.data_through));
        setState(ok ? 'done' : 'failed');
      }}
    >
      {/* The idle label keeps the button's width while the answer shows. */}
      <span aria-hidden={state !== 'idle'} style={state === 'idle' ? undefined : { visibility: 'hidden' }}>{label}</span>
      <span aria-live="polite" className="cv-copy-said">{state === 'done' ? 'Copied' : state === 'failed' ? 'Copy failed' : ''}</span>
    </button>
  );
}
