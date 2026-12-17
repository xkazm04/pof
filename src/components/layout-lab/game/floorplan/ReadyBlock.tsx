'use client';

/**
 * How ready the game is, with its nouns (the tested title-block cell): "63 % ready = half settled, half proven",
 * a bar where the settled share is ink and the proven share is the washed green over it with a pointer between them,
 * then "20 proven" and "52 settled of 57". The sentence is the bar's accessible name.
 */
import type { Readiness } from '@pof-std/contracts';
import { MarkGlyph } from './DecisionMark';

export function readinessSentence(r: Readiness): string {
  return `${r.pct} % ready = half settled, half proven · ${r.proven} proven · ${r.settled} settled of ${r.total}`;
}

export function ReadyBlock({ r }: { r: Readiness }) {
  const total = Math.max(1, r.total);
  const settled = (100 * Math.min(total, r.settled)) / total;
  const proven = (100 * Math.min(total, r.proven)) / total;
  const pointer = Math.max(1, Math.min(99, (settled + proven) / 2));
  return (
    <div className="fp-ready" data-testid="fp-ready" title={readinessSentence(r)}>
      <div className="fp-ready-head">
        <span className="fp-ready-pct">{r.pct}<small>%</small></span>
        <span className="fp-ready-key"><b>ready</b> = half settled,<br />half proven</span>
      </div>
      <div className="fp-ready-bar" role="img" aria-label={readinessSentence(r)}>
        <span className="fp-ready-settled" style={{ width: `${settled}%` }} />
        <span className="fp-ready-proven" style={{ width: `${proven}%` }} />
        <span className="fp-ready-pointer" style={{ left: `${pointer}%` }} />
      </div>
      <div className="fp-ready-nouns" aria-hidden="true">
        <span><MarkGlyph kind="evidenced" size={14} /><b>{r.proven}</b> proven{r.proven === 0 ? ' yet' : ''}</span>
        <span><i className="fp-ink-square" /><b>{r.settled}</b> settled of {r.total}</span>
      </div>
    </div>
  );
}
