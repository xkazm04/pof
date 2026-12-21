/** The decision page's lists: problems and checks, the Studio rounds it was picked from, and its history. */
import type { DimensionItem } from '@/lib/floor/model/l2/dimension';
import type { DeskContext } from '../L2Page';
import { Section, StateLine, plain } from '../parts';
import { historyLines, longDate, person } from './words';
import s from './dimension.module.css';

export function ProblemList({ item }: { item: DimensionItem }) {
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
              <h4>{plain(p.title)}</h4>
              {p.detail && <p>{plain(p.detail)}</p>}
              {p.next && <p><b>Next: </b>{plain(p.next)}</p>}
              {p.choices.length > 0 && <ul>{p.choices.map((c) => <li key={c.label}><b>{c.label}</b>{c.then ? <span>{plain(c.then)}</span> : null}</li>)}</ul>}
              <small>{p.needsYou ? 'Needs you' : 'The agent can fix it'}{`, open since ${longDate(p.openedAt)}`}</small>
            </article>
          ))}
        </Section>
      )}
      {item.checks.length > 0 && (
        <Section title="Checks" count={item.checks.length}>
          {item.checks.map((c, i) => <StateLine key={`${c.at}${i}`} state={c.passed ? 'done' : 'missing'} label={c.passed ? 'Passed' : 'Failed'}>{`${c.name} (${longDate(c.at)})`}</StateLine>)}
        </Section>
      )}
      {fixed.length > 0 && (
        <Section title="Solved problems" count={fixed.length}>
          <ul className={s.solved}>{fixed.map((p) => <li key={p.id}>{plain(p.title)}<small>{p.fixedAt ? `Solved ${longDate(p.fixedAt)}` : 'Solved'}</small></li>)}</ul>
        </Section>
      )}
    </>
  );
}

export function OptionRounds({ item, media }: { item: DimensionItem; media: DeskContext }) {
  const rounds = [...item.rounds].reverse();
  return (
    <>
      {rounds.map((r) => (
        <Section key={r.n} title={item.rounds.length > 1 ? `Options, round ${r.n}` : 'Options it was picked from'} count={r.options.length} dataRole="dimension-round">
          <ul className={s.options}>
            {[...r.options].sort((a, b) => Number(b.picked) - Number(a.picked)).map((o) => (
              <li key={o.label} data-picked={o.picked || undefined}>
                {o.image && (
                  <button type="button" className={s.picture} aria-label={`Enlarge option ${o.label}`} onClick={() => media.dialog(`Option ${o.label}`, <Picture src={o.image ?? ''} alt={o.summary} />, 'loupe')}>
                    <Picture src={o.image} alt="" />
                  </button>
                )}
                <div>
                  <b>{o.label}</b>
                  {o.picked && <em>Picked</em>}
                  {!o.picked && o.recommended && <em>Recommended by the agent</em>}
                  {!o.picked && o.kept && <em>Kept</em>}
                </div>
                <p>{plain(o.summary)}</p>
                {o.note && <p className={s.optNote}>Your note: {plain(o.note)}</p>}
              </li>
            ))}
          </ul>
        </Section>
      ))}
    </>
  );
}

function Picture({ src, alt }: { src: string; alt: string }) {
  // A Studio option served as-is; next/image would re-encode it.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" />;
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
