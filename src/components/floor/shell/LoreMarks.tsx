/**
 * What the story board's marks mean, for the shortcuts dialog on the board and on a full lore record. The marks are drawn with the board's own classes
 * (`lore/LoreBoard.module.css`), so what is explained here is what the board shows.
 */
import type { ReactNode } from 'react';
import k from '../keys/Keys.module.css';
import s from '../lore/LoreBoard.module.css';
import { cx } from '../lore/select';

type Line = readonly [mark: ReactNode, name: string, means: string];
const box = (...names: string[]) => <i className={cx(s, 'k', ...names)} />;
const letter = (kind: string, t: string) => <i className={cx(s, 'lx-dm', kind)}>{t}</i>;
const line = (kind: 'w' | 'o') => <i className={k.life}><i className={cx(s, 'lx-life', kind)} /></i>;

const GROUPS: readonly (readonly [string, readonly Line[]])[] = [
  ['Squares after a name', [
    [box('f-done'), 'Written', 'a document tells it'],
    [box('f-partial'), 'Started', 'only part of it is written'],
    [box('f-missing'), 'Missing', 'a document says it is not written'],
    [box('f-unknown'), 'Unknown', 'no document has a place for it; never counted as missing'],
    [box('f-done', 'f-prop'), 'Corner cut off', 'it stands only in a draft or a proposal'],
  ]],
  ['Story events', [
    [box('t-written'), 'Written', 'its scene text exists'],
    [box('t-outlined'), 'Outlined', 'planned, not written as a scene'],
    [box('t-missing'), 'Missing', 'the story needs it and nothing outlines it'],
    [<i key="open" className={s['fg-open']}>{'\u25C6'}</i>, 'Open question', 'something in it is still undecided'],
    [<i key="plus" className={s['fg-prop']}>+</i>, 'Only proposed', 'not agreed yet'],
    [<i key="ink" className={k.ink} />, 'Writing stops here', 'the last event with scene text'],
  ]],
  ['Along a row', [
    [<i key="in" className={k.pair}>{box('s-written')}{box('s-outlined')}</i>, 'In this event', 'filled when the event is written, hollow when it is not'],
    [box('pay'), 'Pays off here', 'the event that resolves a thread'],
    [<i key="flags" className={k.pair}><b>S</b><b className={s['fg-open']}>{'\u2260'}</b></i>, 'Secret, conflict', 'a thread you keep secret; two documents disagree on it'],
    [<i key="life" className={k.pair}>{line('w')}{line('o')}</i>, 'From first to last event', 'dashed after the writing stops; events it only crosses do not count'],
  ]],
  ['Names', [
    [letter('dm-ok', '\u2713'), 'Says approved', 'its document says it is approved; nobody checked that'],
    [letter('dm-design', '\u25E6'), 'Design only', 'it stands in a design document'],
    [<i key="dp" className={k.pair}>{letter('dm-draft', 'D')}{letter('dm-prop', 'P')}</i>, 'Draft, proposal', 'its document calls it that'],
    [letter('dm-other', '?'), 'Other status', 'its document uses its own word; nothing is claimed from it'],
    [<em key="it">Abc</em>, 'Italic', 'named in documents, not in the game data'],
  ]],
];

export function LoreMarks() {
  return (
    <section aria-label="What the marks mean" className={k.lore}>
      {GROUPS.map(([title, lines]) => (
        <div key={title}>
          <h3>{title}</h3>
          <dl className={k.marks}>
            {lines.map(([mark, name, means]) => <div key={name}><dt aria-hidden="true">{mark}</dt><dd><b>{name}</b>: {means}</dd></div>)}
          </dl>
        </div>
      ))}
    </section>
  );
}
