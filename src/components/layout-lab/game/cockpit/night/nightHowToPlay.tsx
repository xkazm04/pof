'use client';

/**
 * "How to play this build" — the page's `how_to_play` lines in a collapsed block. A line starting `# ` is a
 * heading; every other non-blank line is a command, shown as code with a Copy button.
 */
import { useState } from 'react';
import { UI_TIMEOUTS } from '@/lib/constants';

export type HowToPlayLine = { kind: 'heading'; text: string } | { kind: 'command'; text: string };

/** Exported for tests. */
export function howToPlayLines(raw: readonly string[]): HowToPlayLine[] {
  return raw.flatMap((l): HowToPlayLine[] => {
    if (l.startsWith('# ')) return [{ kind: 'heading', text: l.slice(2).trim() }];
    return l.trim() ? [{ kind: 'command', text: l }] : [];
  });
}

function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copy = () => {
    const done = (s: 'copied' | 'failed') => { setState(s); setTimeout(() => setState('idle'), UI_TIMEOUTS.copyFeedback); };
    if (!navigator.clipboard) { done('failed'); return; }
    navigator.clipboard.writeText(text).then(() => done('copied'), () => done('failed'));
  };
  return (
    <button type="button" className="focus-ring" onClick={copy} aria-label={`Copy: ${text}`}
      style={{ flexShrink: 0, fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-ink)', background: 'transparent', border: '1px solid var(--lab-line)', borderRadius: 'var(--lab-r-sm)', padding: '2px var(--lab-s2)', cursor: 'pointer' }}>
      <span aria-live="polite">{state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy'}</span>
    </button>
  );
}

export function NightHowToPlay({ lines }: { lines: readonly string[] }) {
  const items = howToPlayLines(lines);
  if (items.length === 0) return null;
  return (
    <details data-testid="night-how-to-play" style={{ border: '1px solid var(--lab-line)', borderRadius: 'var(--lab-r-sm)', padding: 'var(--lab-s2) var(--lab-s3)' }}>
      <summary className="focus-ring" style={{ cursor: 'pointer', fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-ink-deep)' }}>How to play this build</summary>
      <div style={{ display: 'grid', gap: 'var(--lab-s2)', marginTop: 'var(--lab-s2)' }}>
        {items.map((it, i) => it.kind === 'heading'
          ? <h4 key={i} style={{ margin: 'var(--lab-s2) 0 0', fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-ink-deep)' }}>{it.text}</h4>
          : (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 'var(--lab-s2)', minWidth: 0 }}>
              <code data-testid="night-how-to-play-command" style={{ flex: 1, minWidth: 0, overflowX: 'auto', whiteSpace: 'pre', fontFamily: 'var(--lab-font-mono)', fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-ink-deep)', background: 'var(--lab-accent-bg)', padding: 'var(--lab-s1) var(--lab-s2)', borderRadius: 'var(--lab-r-sm)' }}>{it.text}</code>
              <CopyButton text={it.text} />
            </div>
          ))}
      </div>
    </details>
  );
}
