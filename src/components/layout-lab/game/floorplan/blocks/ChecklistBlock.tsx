'use client';

/**
 * What a production-ready project still needs, with the proof per line. Room: the meter and "N of M ready" (only done
 * counts; partial lines are named beside it, `progressWords`). Hall: a meter of every line by state, then "Left to ship"
 * (failing, not done, missing), "In progress" (partial) and "Done or settled" (done, decided, info), each line with its
 * state glyph, its mono evidence, its state in words, and the keynote of the problem it waits on.
 */
import type { ViewBlock, ViewItemState } from '@pof-std/contracts';
import { Keynote } from '../DecisionMark';
import { moverOf } from '../model';
import { BlockTitle } from './BlockTitle';
import { StateGlyph, STATE_WORD } from './StateGlyph';
import { progressWords } from './progressWords';
import { useBlockEnv, type Density } from './blockContext';

type B = Extract<ViewBlock, { type: 'checklist' }>;
type Item = B['items'][number];

const LEFT: ReadonlySet<ViewItemState> = new Set(['failing', 'todo', 'missing']);
const ORDER: ViewItemState[] = ['done', 'decided', 'partial', 'info', 'failing', 'todo', 'missing'];

function Line({ it }: { it: Item }) {
  const { blockers } = useBlockEnv();
  const p = it.problem ? blockers.find((b) => b.id === it.problem) : undefined;
  return (
    <li className="fp-check-line" data-state={it.state}>
      <StateGlyph state={it.state} size={16} />
      <span className="fp-check-text">
        <span className="fp-check-label">{it.label}</span>
        {it.evidence && <span className="fp-check-evidence">{it.evidence}</span>}
      </span>
      <span className="fp-check-side">
        <span className="fp-check-word">{STATE_WORD[it.state]}</span>
        {p && (
          <span className="fp-check-problem" aria-label={`Problem ${p.rank}: ${moverOf(p).label}`}>
            <Keynote n={p.rank} severity={p.severity} mover={moverOf(p)} />
            <span aria-hidden="true">{moverOf(p).label}</span>
          </span>
        )}
      </span>
    </li>
  );
}

export function ChecklistBlock({ b, density }: { b: B; density: Density }) {
  const left = b.items.filter((i) => LEFT.has(i.state));
  const going = b.items.filter((i) => i.state === 'partial');
  const settled = b.items.filter((i) => !LEFT.has(i.state) && i.state !== 'partial');
  const words = progressWords(b.items, 'ready');
  const meter = ORDER.flatMap((s) => b.items.filter((i) => i.state === s));
  if (density === 'room') {
    return (
      <div className="fp-checklist-rest" data-density="room" data-block="checklist">
        <ul className="fp-check-meter" aria-label={`${b.title ? `${b.title}: ` : ''}${words}`}>
          {meter.map((it) => <li key={it.label} data-state={it.state} title={`${it.label}: ${STATE_WORD[it.state]}`}><span className="fp-sr">{it.label}: {STATE_WORD[it.state]}</span></li>)}
        </ul>
        <span className="fp-rest-caption" aria-hidden="true">{words}</span>
      </div>
    );
  }
  return (
    <div className="fp-checklist" data-density="hall" data-block="checklist">
      <BlockTitle title={b.title} aside={b.source} />
      <div className="fp-check-meter" role="img" aria-label={words}>
        {meter.map((it) => <i key={it.label} data-state={it.state} />)}
      </div>
      {left.length > 0 && (
        <section aria-label="Left to ship">
          <h6 className="fp-check-group">Left to ship <b>{left.length}</b></h6>
          <ul className="fp-check-lines">{left.map((it) => <Line key={it.label} it={it} />)}</ul>
        </section>
      )}
      {going.length > 0 && (
        <section aria-label="In progress">
          <h6 className="fp-check-group">In progress <b>{going.length}</b></h6>
          <ul className="fp-check-lines">{going.map((it) => <Line key={it.label} it={it} />)}</ul>
        </section>
      )}
      {settled.length > 0 && (
        <section aria-label="Done or settled">
          <h6 className="fp-check-group" data-ready>Done or settled <b>{settled.length}</b></h6>
          <ul className="fp-check-lines">{settled.map((it) => <Line key={it.label} it={it} />)}</ul>
        </section>
      )}
    </div>
  );
}
