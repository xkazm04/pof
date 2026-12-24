'use client';

/** Copies a text, says so for a moment; where the browser does not allow it, the text is shown to copy by hand. */
import { useEffect, useState } from 'react';
import { UI_TIMEOUTS } from '@/lib/constants';
import s from '../story/Story.module.css';

export function CopyButton({ text, label }: { text: string | (() => string); label: string }) {
  const [got, setGot] = useState<'' | 'ok' | 'no'>('');
  /** The text of the last press, to show when it could not be copied. */
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (got !== 'ok') return;
    const t = setTimeout(() => setGot(''), UI_TIMEOUTS.copyFeedback);
    return () => clearTimeout(t);
  }, [got]);
  const copy = () => {
    const now = typeof text === 'function' ? text() : text;
    setSaid(now);
    if (!navigator.clipboard) { setGot('no'); return; }
    navigator.clipboard.writeText(now).then(() => setGot('ok'), () => setGot('no'));
  };
  return (
    <>
      <button type="button" className={s.button} data-copy="" onClick={copy}><span aria-live="polite">{got === 'ok' ? 'Copied' : label}</span></button>
      {got === 'no' && (
        <>
          <p role="alert">The browser did not allow copying. Copy this text by hand:</p>
          <textarea className={s.byHand} readOnly rows={4} value={said} aria-label="The text to copy" onFocus={(e) => e.target.select()} />
        </>
      )}
    </>
  );
}
