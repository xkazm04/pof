'use client';

/**
 * The right column of a rules page: where production stands (each step with its reason and the reviewer's verdict in
 * plain words), the records that use it, and its neighbours. A record nobody has worked on lists what is still to be
 * decided instead of eleven "missing" flags.
 */
import type { RuleStep, RuleVerdict, Sibling } from '@/lib/floor/model/l2/rules';
import type { Link } from '../../connections';
import { LinksRow, Section, StateFlag } from '../../parts';
import s from './Rules.module.css';

const BY = { design: 'Design review', picture: 'Picture review', owner: 'Owner' } as const;

export function Review({ v }: { v: RuleVerdict }) {
  return (
    <div className={s.review} data-pass={v.passed || undefined}>
      <b>{BY[v.by]}: {v.passed ? 'passed' : 'sent back'}{v.score !== undefined ? `, ${v.score} of 100` : ''}</b>
      {v.theme ? <span>{v.theme}</span> : v.quote ? <q>{v.quote}</q> : null}
      {v.older ? <p>The step has changed since this review.</p> : null}
      {v.full ? <details><summary>What the reviewer wrote</summary>{v.theme && v.quote && v.quote !== v.full ? <p><q>{v.quote}</q></p> : null}<p>{v.full}</p></details> : null}
    </div>
  );
}

const decides = (x: RuleStep): string => x.reason.replace(/^Not started\. This step decides /, 'Decides ');

/** The open steps of a record nobody has worked on, wide, for the main region. */
/** The step's own reason, joined with a review that sent it back: "but" only where the reason was good news. */
function reasonOf(x: RuleStep): string {
  if (!x.verdict || x.verdict.passed) return x.reason;
  return /^(?:Passed|A picture was generated and chosen)/.test(x.reason) ? x.reason.replace(/\.$/, ', but the review sent it back.') : `${x.reason} The review sent it back.`;
}

export function StillToWrite({ steps }: { steps: readonly RuleStep[] }) {
  const open = steps.filter((x) => x.state === 'missing');
  return (
    <Section title="Still to write" count={open.length === steps.length ? `${steps.length} steps, none started` : `${open.length} ${open.length === 1 ? 'step' : 'steps'}`} dataRole="open">
      <ul className={s.openWide}>{open.map((x) => <li key={x.name}><b>{x.name}</b>{decides(x)}</li>)}</ul>
    </Section>
  );
}

export function StepList({ steps, icon, openElsewhere }: { steps: readonly RuleStep[]; icon?: { url: string }; openElsewhere?: boolean }) {
  const own = steps.filter((x) => !x.extra);
  const made = steps.filter((x) => x.state !== 'missing');
  const open = steps.filter((x) => x.state === 'missing');
  const done = own.filter((x) => x.state === 'done').length;
  return (
    <Section title="Production" dataRole="steps">
      <div className={s.tally}>
        <span>{done} of {own.length} steps done</span>
        <span className={s.meter} aria-hidden="true">{own.map((x) => <i key={x.name} data-s={x.state} />)}</span>
      </div>
      {made.length ? (
        <ol className={s.steps}>
          {made.map((x) => (
            <li key={x.name}>
              <div className={s.stepHead}><b>{x.name}</b><StateFlag state={x.state} /></div>
              <p>{reasonOf(x)}</p>
              {icon && /icon/i.test(x.name) ? (
                // eslint-disable-next-line @next/next/no-img-element -- served as is by the icon route
                <div className={s.iconRow}><img src={icon.url} alt="" /><span>Generated picture. It is not from the running game.</span></div>
              ) : null}
              {x.verdict ? <Review v={x.verdict} /> : null}
            </li>
          ))}
        </ol>
      ) : null}
      {!made.length ? <p className={s.small} style={{ marginTop: 10 }}>Nobody has worked on it yet. The page shows what its catalog row states.</p> : null}
      {!openElsewhere && open.length ? (
        <>
          <p className={s.small} style={{ marginTop: 10 }}>Still to write:</p>
          <ul className={s.open}>
            {open.map((x) => <li key={x.name}><b>{x.name}</b>{decides(x)}</li>)}
          </ul>
        </>
      ) : null}
    </Section>
  );
}

export function Rail({ steps, icon, openElsewhere, links, linksTitle, siblings, siblingsLabel, onOpen }: {
  steps: readonly RuleStep[]; icon?: { url: string }; openElsewhere?: boolean; links: readonly Link[]; linksTitle: string;
  siblings?: readonly Sibling[]; siblingsLabel?: string; onOpen: (kind: string, key: string) => void;
}) {
  return (
    <div className={s.railInner}>
      {links.length ? <Section title={linksTitle} count={links.length}><div className={s.railLinks}><LinksRow links={links} onOpen={onOpen} /></div></Section> : null}
      <StepList steps={steps} icon={icon} openElsewhere={openElsewhere} />
      {siblings?.length ? (
        <Section title={siblingsLabel ?? 'On the same shelf'}>
          <ul className={s.shelf}>
            {siblings.map((x) => <li key={x.key}><button type="button" onClick={() => onOpen(x.kind, x.key)}><span>{x.name}</span>{x.sub ? <small>{x.sub}</small> : null}</button></li>)}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
