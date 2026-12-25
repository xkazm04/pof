'use client';

/**
 * An act whose beats no source links: numbered cards in the order the record lists them (said as an order, never as a
 * dependency), the progress strip that points at one state, and the chosen beat beside them: what is written about it,
 * its lines and people, and in one sentence what is not recorded.
 */
import type { CoverageState } from '@/lib/floor/states';
import type { JsonValue } from '@/lib/floor/types';
import { Tooltip } from '@/components/ui/Tooltip';
import type { DeskContext } from './L2Page';
import type { LineStats } from './checklist';
import { count } from '../hall/format';
import { connections } from './connections';
import { findEntry } from './directory';
import Production from './Production';
import { ProofButton } from './proof/ProofButton';
import { goalWords } from './QuestDetail';
import { stepsOf } from './recordStatus';
import { LinksRow, ScrollBox, Section, StateFlag, StateLine, arr, asRec, obj, plain, stateLook, str } from './parts';
import type { QNode, QuestMapItem } from './questGraph';
import s from './QuestMapBoard.module.css';
import d from './L2Page.module.css';

/** The Characters pages of the people a beat holds. */
const people = (ctx: DeskContext, n: QNode) => arr(asRec(n).characters).flatMap((id) => findEntry(ctx.dir, 'character', String(id)) ?? []);

/** Every state a beat can have, so the counts add up to the beats. */
const BOARD_ORDER: Readonly<Record<CoverageState, number>> = { done: 0, reported: 1, partial: 2, missing: 3, unknown: 4, proposed: 5, 'n/a': 6 };
const BOARD_STATES = (Object.keys(BOARD_ORDER) as CoverageState[]).sort((a, b) => BOARD_ORDER[a] - BOARD_ORDER[b]);

/** Columns that fill the board: a short act gets bigger cards, a long one more of them. */
export const boardCols = (n: number): number => (n <= 4 ? 2 : n <= 9 ? 3 : 4);

export function Progress({ nodes, only, onOnly }: { nodes: readonly QNode[]; only: string | null; onOnly: (state: string | null) => void }) {
  const n = (k: string) => nodes.filter((x) => stateLook(x.state).key === stateLook(k).key).length;
  return (
    <div className={s.progress} role="group" aria-label="Progress of this act">
      <div className={s.bar} aria-hidden="true">{BOARD_STATES.map((k) => (n(k) ? <i key={k} data-s={stateLook(k).key} style={{ flex: n(k) }} /> : null))}</div>
      {BOARD_STATES.filter(n).map((k) => (
        <Tooltip key={k} content={only === k ? 'Show all beats' : `Point at the ${stateLook(k).look.word.toLowerCase()} beats`}>
        <button type="button" className={s.chip} aria-pressed={only === k} onClick={() => onOnly(only === k ? null : k)}>
          <StateFlag state={k} label={`${n(k)} ${stateLook(k).look.word.toLowerCase()}`} />
        </button>
        </Tooltip>
      ))}
    </div>
  );
}

export default function QuestMapBoard({ ctx, item, node, only, stats, onPick }: {
  ctx: DeskContext; item: QuestMapItem; node: string | null; only: string | null; stats: (n: QNode) => LineStats | null; onPick: (id: string) => void;
}) {
  const cols = boardCols(item.nodes.length);
  const large = cols <= 3;
  return (
    <div className={s.room}><ScrollBox name="Beats">
      <div className={s.board} data-large={large || undefined}>
        <p>{'In the order the game\u2019s record lists them. Nothing states that one beat unlocks another.'}</p>
        <ol className={s.cards} style={{ ['--n' as string]: cols, ['--rows' as string]: Math.ceil(item.nodes.length / cols) }}>
          {item.nodes.map((n, i) => {
            const st = stats(n);
            const what = str(asRec(n).scene) ?? n.summary;
            const faces = large ? people(ctx, n).filter((e) => e.image).slice(0, 5) : [];
            return (
              <li key={n.id}>
                <button type="button" className={s.card} data-role="l2-quest-station" aria-pressed={n.id === node} data-off={(only && stateLook(n.state).key !== stateLook(only).key) || undefined} onClick={() => onPick(n.id)}>
                  <span><i>{i + 1}</i>{st ? <em>{count(st.n, 'line')}</em> : null}<StateFlag state={n.state} /></span>
                  <b>{n.title}</b>
                  {what ? <small>{plain(what)}</small> : null}
                  {faces.length ? (
                    // Game pictures served as-is (thumbnails of a record); next/image would re-encode them.
                    // eslint-disable-next-line @next/next/no-img-element
                    <span className={s.faces}>{faces.map((f) => <img key={f.key} src={f.image} alt={f.name} loading="lazy" />)}</span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </ScrollBox></div>
  );
}

/** A map nobody has written beats for: said, beside what its record does hold. `noun`: an act or a quest. */
export function Unwritten({ item, noun }: { item: QuestMapItem; noun: string }) {
  const steps = stepsOf(asRec(item).steps);
  return (
    <>
      <div className={s.blank} data-role="l2-story-empty">
        <div>
          <h2>No beats are written yet</h2>
          <p>{`Nothing says what happens in this ${noun}, or in which order. Its beats appear here as soon as they are written.`}</p>
        </div>
      </div>
      {item.summary || steps.length ? (
        <div className={s.panel}><ScrollBox name={`This ${noun}`}><div className={s.panelBody}>
          {item.summary ? <Section title={`About ${item.title}`}><p>{plain(item.summary)}</p></Section> : null}
          <Production steps={steps} />
        </div></ScrollBox></div>
      ) : null}
    </>
  );
}

const say = (v: JsonValue | undefined): string => str(v) ?? '';

/** The chosen beat of an act. */
export function BeatPanel({ ctx, item, n, lines }: { ctx: DeskContext; item: QuestMapItem; n: QNode; lines: LineStats | null }) {
  const r = asRec(n);
  const objective = obj(r.objective);
  const quest = str(r.quest);
  const who = people(ctx, n).map((e) => ({ entry: e, desc: r.scene ? 'Speaks here' : 'Named in this beat' }));
  const act = connections(ctx.dir, asRec(item), ctx.page.key);
  const places = act.filter((l) => l.entry.kind === 'zone');
  const quests = quest ? [{ entry: { kind: 'quest', key: quest, name: str(r.questTitle) ?? quest }, desc: 'Script, cast and reward' }] : act.filter((l) => l.entry.kind === 'quest');
  const missing = [r.scene ? '' : 'what happens', objective ? '' : 'the player\u2019s goal', r.zone ? '' : 'a place', r.lines ? '' : 'dialogue', 'a test of its own'].filter(Boolean);
  return (
    <div className={s.panelBody}>
      <Section title={`Beat ${item.nodes.indexOf(n) + 1} of ${item.nodes.length}`} action={<button type="button" className={d.textBtn} onClick={() => ctx.open('beat', n.id)}>Open beat</button>}>
        <h2>{n.title}</h2>
        <div><StateLine state={n.state}>{n.summary}</StateLine></div>
        {n.open ? <div><ProofButton ctx={ctx} open={n.open} /></div> : null}
      </Section>
      {r.scene || objective || r.zone || lines ? (
        <Section title={r.scene ? 'What happens' : 'What is written'}>
          {r.scene ? <p>{plain(say(r.scene))}</p> : null}
          <dl className={s.facts}>
            {objective ? <div><dt>Goal</dt><dd>{goalWords(objective)}</dd></div> : null}
            {r.zone ? <div><dt>Where</dt><dd>{say(r.zone)}</dd></div> : null}
            {lines ? <div><dt>Dialogue</dt><dd>{`${count(lines.n, 'line')}, ${lines.voiced} with a final voice`}</dd></div> : null}
          </dl>
        </Section>
      ) : null}
      {quests.length ? <Section title={quest ? 'Part of the quest' : 'Quest in this act'}><LinksRow links={quests} onOpen={ctx.open} /></Section> : null}
      {who.length ? <Section title="Who is in it"><LinksRow links={who} onOpen={ctx.open} /></Section> : null}
      <p className={s.quiet}>{`Not recorded for this beat: ${missing.join(', ')}.`}</p>
      {item.summary ? <Section title={`About ${item.title}`}><p>{plain(item.summary)}</p></Section> : null}
      {places.length ? <Section title="Places in this act" count={places.length}><LinksRow links={places} onOpen={ctx.open} /></Section> : null}
    </div>
  );
}
