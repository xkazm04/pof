/** The decision page's lists: problems and checks, the Studio rounds it was picked from, and its history. */
import { useState, type MouseEvent, type ReactNode } from 'react';
import type { DimensionItem } from '@/lib/floor/model/l2/dimension';
import { sizedPicture } from '@/lib/floor/routes';
import { Icon } from '../../media/Icon';
import { hrefWithAt, navigate } from '../../shell/route';
import { GamePicture } from '../GamePicture';
import type { DeskContext } from '../L2Page';
import { ProofButton } from '../proof/ProofButton';
import { hasCode } from '@/lib/floor/model/l2/codeText';
import { Section, plain } from '../parts';
import { historyLines, longDate, person } from './words';
import { Worded } from './Worded';
import { StaleChip } from '@/components/floor/provenance/PickStamp';
import s from './dimension.module.css';
import d from '../L2Page.module.css';

export function ProblemList({ item, ctx }: { item: DimensionItem; ctx: DeskContext }) {
  // The Hall names a problem `<game>:problem:<id>`; the decision's own Hall id starts with the game.
  const inHall = (id: string) => ({ layer: 'hall', item: { kind: 'operation', id: `${item.hallId.split(':')[0]}:problem:${id}` } }) as const;
  const answer = (id: string) => (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // a new tab is the browser's
    e.preventDefault();
    navigate(inHall(id));
  };
  const open = item.problems.filter((p) => p.open);
  const fixed = item.problems.filter((p) => !p.open);
  if (!item.problems.length && !item.checks.length) {
    return <Section title="Problems and checks"><p className={s.empty}>No problem and no check is recorded on this decision.</p></Section>;
  }
  return (
    <>
      {open.length > 0 && (
        <Section title="Open problems" count={open.length}>
          {open.map((p) => (
            <article key={p.id} className={s.problem}>
              <h4 aria-level={3}><Worded>{p.title}</Worded></h4>
              {p.detail && !hasCode(p.detail) && <p>{plain(p.detail)}</p>}
              {p.next && <p><b>Next: </b><Worded>{p.next}</Worded></p>}
              {p.choices.length > 0 && <ul>{p.choices.map((c) => <li key={c.label}><b>{c.label}</b>{c.then ? <span>{plain(c.then)}</span> : null}</li>)}</ul>}
              {p.needsYou && <p><a className={`${d.textBtn} ${d.tell}`} href={hrefWithAt(inHall(p.id))} onClick={answer(p.id)}>Answer in the Hall</a></p>}
              {p.detail && hasCode(p.detail) && <details><summary>What the agent found, with file names</summary><p><Worded>{p.detail}</Worded></p></details>}
              <small>{p.needsYou ? 'Needs you' : 'The agent can fix it'}{`, open since ${longDate(p.openedAt)}`}</small>
            </article>
          ))}
        </Section>
      )}
      {item.checks.length > 0 && (
        <Section title="Checks" count={item.checks.length}>
          <ul className={s.checks}>{item.checks.map((c, i) => <li key={`${c.at}${i}`} data-failed={!c.passed || undefined} data-stale={c.stale || undefined}><b>{c.passed ? 'Passed' : 'Failed'}<small>{longDate(c.at)}</small>{c.stale ? <StaleChip /> : null}</b><Worded>{c.name}</Worded>{c.content && c.content.state !== 'unchanged' ? <small data-content={c.content.state}><Worded>{c.content.words}</Worded></small> : null}{c.open ? <div><ProofButton ctx={ctx} open={c.open} label="Open the report" /></div> : null}</li>)}</ul>
        </Section>
      )}
      {fixed.length > 0 && (
        <Section title="Solved problems" count={fixed.length}>
          <ul className={s.solved}>{fixed.map((p) => <li key={p.id}><Worded>{p.title}</Worded><small>{p.fixedAt ? `Solved ${longDate(p.fixedAt)}` : 'Solved'}</small></li>)}</ul>
        </Section>
      )}
    </>
  );
}

type Round = DimensionItem['rounds'][number];

const picked = (r: Round) => r.options.some((o) => o.picked);

/** One block for each exploration of the decision, the one holding the pick (else the newest) first. */
export function OptionRounds({ item, ctx }: { item: DimensionItem; ctx: DeskContext }) {
  const groups = new Map<string, Round[]>();
  for (const r of item.rounds) {
    const key = r.exploration?.id ?? '';
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const ordered = [...groups].sort(([, a], [, b]) => Number(b.some(picked)) - Number(a.some(picked)) || String(b.at(-1)?.at).localeCompare(String(a.at(-1)?.at)));
  return <>{ordered.map(([key, rounds]) => <Explored key={key} rounds={rounds} ctx={ctx} many={ordered.length > 1} />)}</>;
}

/** Every round with a picked option is open (else the newest); the others are folded, so their pictures load when asked for. */
function Explored({ rounds, ctx, many }: { rounds: Round[]; ctx: DeskContext; many: boolean }) {
  const won = rounds.filter(picked);
  const leads = won.length ? won : [rounds.find((r) => r.options.some((o) => o.pickedEarlier)) ?? rounds[rounds.length - 1]];
  const rest = rounds.filter((r) => !leads.includes(r)).reverse();
  return (
    <>
      {leads.map((lead, i) => (
        <Section key={lead.n} title={rest.length || leads.length > 1 ? `Options, round ${lead.n}` : 'The options'} count={lead.options.length} dataRole="dimension-round">
          {!i && many && lead.exploration ? <p className={s.conceptNote}>Asked: {plain(lead.exploration.question)}</p> : null}
          <Options r={lead} ctx={ctx} />
        </Section>
      ))}
      {rest.length > 0 && <div className={s.older}>{rest.map((r) => <LazyFold key={r.n} title={`Round ${r.n}, ${r.options.length} ${r.options.length === 1 ? 'option' : 'options'}`}><Options r={r} ctx={ctx} /></LazyFold>)}</div>}
    </>
  );
}

function LazyFold({ title, children }: { title: string; children: ReactNode }) {
  const [seen, setSeen] = useState(false);
  return (
    <details onToggle={(e) => { if (e.currentTarget.open) setSeen(true); }}>
      <summary>{title}<Icon name="more" /></summary>
      <div>{seen ? children : null}</div>
    </details>
  );
}

function Options({ r, ctx }: { r: Round; ctx: DeskContext }) {
  return (
    <>
      {r.options.some((o) => o.image) && <p className={s.conceptNote}>{CONCEPT}</p>}
      {r.makersHidden && <p className={s.conceptNote}>Who made each option is hidden until you pick.</p>}
      {r.options.some((o) => o.pickedEarlier) && <p className={s.conceptNote} data-role="dimension-superseded">The decision has been answered differently since this pick, so it is no longer the answer. The answer now is the one on this page.</p>}
      <ul className={s.options}>
        {[...r.options].sort((a, b) => Number(b.picked) - Number(a.picked)).map((o) => (
          <li key={o.label} data-picked={o.picked || undefined}>
            {o.image && <Enlarge src={o.image} label={o.label} summary={o.summary} width={OPTION_W} ctx={ctx} />}
            <div>
              <b>{o.label}</b>
              {o.picked && <em>Picked</em>}
              {o.pickedEarlier && <em>Picked earlier</em>}
              {!o.picked && o.recommended && <em>The agent&rsquo;s advice</em>}
              {!o.picked && o.kept && <em>Kept</em>}
            </div>
            <p>{plain(o.summary)}</p>
            {o.maker && <p className={s.optNote}>{o.maker}</p>}
            {o.note && <p className={s.optNote}>Your note: {plain(o.note)}</p>}
          </li>
        ))}
      </ul>
    </>
  );
}

const OPTION_W = 384;
const PICKED_W = 768;
const CONCEPT = 'Pictures made to choose from, not taken from the game.';

/** The pictures of what was picked: the one option, or every kept one. */
export function PickedPicture({ item, ctx }: { item: DimensionItem; ctx: DeskContext }) {
  const all = item.rounds.flatMap((r) => r.options.filter((o) => o.picked).map((o) => ({ ...o, n: r.n })));
  const spread = new Set(all.map((o) => o.n)).size > 1;
  return (
    <>
      {all.map((o) => (o.image ? (
        <figure key={`${o.n}${o.label}`} className={s.concept}>
          <Enlarge src={o.image} label={o.label} summary={o.summary} width={PICKED_W} ctx={ctx} />
          <figcaption>{spread ? `Round ${o.n}, option` : 'Option'} {o.label}, {all.length > 1 ? `one of the ${all.length} kept` : 'the one picked'}. Made to choose from, not taken from the game.</figcaption>
        </figure>
      ) : null))}
    </>
  );
}

/** `width`: the widest it is drawn, CSS px; the full picture is read only when it is enlarged. */
function Enlarge({ src, label, summary, width, ctx }: { src: string; label: string; summary: string; width: number; ctx: DeskContext }) {
  return (
    <button type="button" className={s.picture} aria-label={`Enlarge option ${label}`} onClick={() => ctx.dialog(`Option ${label}`, <Large src={src} summary={summary} />, 'loupe')}>
      <GamePicture src={sizedPicture(src, width)} alt="" loading="lazy" />
    </button>
  );
}

function Large({ src, summary }: { src: string; summary: string }) {
  return <div className={s.large}><div><GamePicture src={src} alt={summary} loading="lazy" /></div><p>{plain(summary)}<small>{CONCEPT}</small></p></div>;
}

export function HistoryList({ item }: { item: DimensionItem }) {
  const lines = historyLines(item);
  return (
    <Section title="How it got here" count={lines.length || undefined}>
      {lines.length ? (
        <ol className={s.history}>
          {lines.map((h, i) => (
            <li key={`${h.at}${i}`}><small>{longDate(h.at)}{person(h.who) ? `, ${person(h.who)}` : ''}</small><p>{plain(h.what)}{h.times > 1 ? ` (${h.times} times)` : ''}</p>{h.to && h.to.length > 24 && h.to !== item.ruling && !h.what.includes(h.to) ? <q>{plain(h.to)}</q> : null}</li>
          ))}
        </ol>
      ) : <p className={s.empty}>No change is recorded.</p>}
    </Section>
  );
}
