'use client';

/**
 * The Tech room at rest: up to four headline indicators, each its value and a mark for whether it meets its target:
 * those off target first, then the first of each kind (performance, build size, tests, the stack); then how many
 * measured indicators miss theirs.
 */
import type { Production } from '@pof-std/contracts';
import { metricText, techOf } from '../productionModel';

const SHOWN = 4;
const ORDER = ['perf', 'size', 'quality', 'stack'] as const;

export function TechGlyph({ p }: { p: Production | undefined }) {
  const shelves = techOf(p);
  if (!shelves.length) return <p className="fp-rest-empty">Nothing measured yet</p>;
  const views = ORDER.flatMap((k) => shelves.find((s) => s.kind === k)?.views ?? []);
  const targeted = views.filter((v) => v.verdict !== 'none').length;
  const off = views.filter((v) => v.verdict === 'missed' || v.verdict === 'near');
  const missed = off.length;
  const firsts = ORDER.flatMap((k) => shelves.find((s) => s.kind === k)?.views.slice(0, 1) ?? []);
  const headline = [...new Set([...off, ...firsts, ...views])].slice(0, SHOWN);
  return (
    <div className="fp-techglyph">
      <ul>
        {headline.map((v) => (
          <li key={v.m.id} data-v={v.verdict}><span>{v.m.label}</span><b>{metricText(v.m)}</b></li>
        ))}
      </ul>
      <span className="fp-rest-cap">{targeted ? (missed ? <><b>{missed}</b> of {targeted} off target · </> : `all ${targeted} on target · `) : ''}{views.length} indicators</span>
    </div>
  );
}
