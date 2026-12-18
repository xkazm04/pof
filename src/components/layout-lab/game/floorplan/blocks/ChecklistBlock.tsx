'use client';

/**
 * What a production-ready project still needs, with the proof per line. Room: "N/M ready" large (only done counts;
 * partial lines are named beside it, `progressWords`), the meter, and the line most in the way (failing, then missing,
 * then the next not done) in words. Hall: a meter of every line by state, then "Left to ship"
 * (failing, not done, missing), "In progress" (partial) and "Done or settled" (done, decided, info), each a group that
 * folds (what is left opens; a long settled group starts folded), each line with its state glyph, its evidence, its
 * state in words, and the keynote of the problem it waits on.
 */
import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ViewBlock, ViewItemState } from '@pof-std/contracts';
import { Keynote } from '../DecisionMark';
import { moverOf } from '../model';
import { BlockTitle } from './BlockTitle';
import { StateGlyph, STATE_WORD } from './StateGlyph';
import { progressWords } from './progressWords';
import { useBlockEnv, type Density } from './blockContext';
import { clipWords } from '../hall/clip';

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

/** A group of lines under a heading that folds; folded lines stay in the document (hidden), so counts never change. */
function Group({ title, items, ready, open: initial }: { title: string; items: Item[]; ready?: boolean; open: boolean }) {
  const [open, setOpen] = useState(initial);
  const id = useId();
  if (items.length === 0) return null;
  return (
    <section aria-label={title}>
      <h6>
        <button type="button" className="fp-check-group focus-ring" data-ready={ready || undefined} aria-expanded={open} aria-controls={id}
          onClick={() => setOpen((o) => !o)}>
          <ChevronDown size={14} aria-hidden />{title} <b>{items.length}</b>
        </button>
      </h6>
      <ul id={id} className="fp-check-lines" hidden={!open}>{items.map((it) => <Line key={it.label} it={it} />)}</ul>
    </section>
  );
}

const FOLD_AT = 4;

export function ChecklistBlock({ b, density }: { b: B; density: Density }) {
  const left = b.items.filter((i) => LEFT.has(i.state));
  const going = b.items.filter((i) => i.state === 'partial');
  const settled = b.items.filter((i) => !LEFT.has(i.state) && i.state !== 'partial');
  const words = progressWords(b.items, 'ready');
  const meter = ORDER.flatMap((s) => b.items.filter((i) => i.state === s));
  if (density === 'room') {
    const done = b.items.filter((i) => i.state === 'done').length;
    const worst = b.items.find((i) => i.state === 'failing') ?? b.items.find((i) => i.state === 'missing') ?? b.items.find((i) => i.state === 'todo');
    const line = worst ? `${worst.state === 'todo' ? 'next' : STATE_WORD[worst.state]}: ${clipWords(worst.label, 30).text}` : '';
    return (
      <div className="fp-checklist-rest" data-density="room" data-block="checklist">
        <span className="fp-progress-cap" aria-hidden="true"><b>{done}/{b.items.length}</b> {words.replace(/^\d+ of \d+ /, '')}</span>
        <ul className="fp-check-meter" aria-label={`${b.title ? `${b.title}: ` : ''}${words}`}>
          {meter.map((it) => <li key={it.label} data-state={it.state} title={`${it.label}: ${STATE_WORD[it.state]}`}><span className="fp-sr">{it.label}: {STATE_WORD[it.state]}</span></li>)}
        </ul>
        {line && <span className="fp-rest-caption fp-check-worst" data-state={worst?.state} title={worst?.label}>{line}</span>}
      </div>
    );
  }
  return (
    <div className="fp-checklist" data-density="hall" data-block="checklist">
      <BlockTitle title={b.title} aside={b.source} />
      <div className="fp-check-meter" role="img" aria-label={words}>
        {meter.map((it) => <i key={it.label} data-state={it.state} />)}
      </div>
      <Group title="Left to ship" items={left} open />
      <Group title="In progress" items={going} open={left.length + going.length <= 8} />
      <Group title="Done or settled" items={settled} ready open={settled.length <= FOLD_AT} />
    </div>
  );
}
