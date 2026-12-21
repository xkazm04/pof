'use client';

/**
 * The right column of a rules page: the records that use it, where production stands (`Production`, the list every
 * record shares) and its neighbours.
 */
import type { RuleStep, RuleVerdict, Sibling } from '@/lib/floor/model/l2/rules';
import type { Link } from '../../connections';
import { LinksRow, Section } from '../../parts';
import Production from '../../Production';
import s from './Rules.module.css';

const BY = { design: 'Design review', picture: 'Picture review', owner: 'Owner' } as const;

export function Review({ v }: { v: RuleVerdict }) {
  return (
    <div className={s.review} data-pass={v.passed || undefined}>
      <b>{BY[v.by]}: {v.passed ? 'passed' : 'sent back'}{v.score !== undefined ? `, ${v.score}\u00a0of\u00a0100` : ''}</b>
      {v.theme ? <span>{v.theme}</span> : v.quote ? <q>{v.quote}</q> : null}
      {v.older ? <p>The step has changed since this review.</p> : null}
      {v.full ? <details><summary>What the reviewer wrote</summary>{v.theme && v.quote && v.quote !== v.full ? <p><q>{v.quote}</q></p> : null}<p>{v.full}</p></details> : null}
    </div>
  );
}

/** The shared list with the picture this record's icon step made. */
export function StepList({ steps, icon }: { steps: readonly RuleStep[]; icon?: { url: string } }) {
  return (
    <Production steps={steps} slot={(x) => (icon && x.state !== 'missing' && /icon/i.test(x.name) ? (
      // eslint-disable-next-line @next/next/no-img-element -- served as is by the icon route
      <div className={s.iconRow}><img src={icon.url} alt="" /><span>Generated picture. It is not from the running game.</span></div>
    ) : null)} />
  );
}

export function Rail({ steps, icon, links, linksTitle, siblings, siblingsLabel, onOpen }: {
  /** Left out when the main region shows the steps. */
  steps?: readonly RuleStep[]; icon?: { url: string }; links: readonly Link[]; linksTitle: string;
  siblings?: readonly Sibling[]; siblingsLabel?: string; onOpen: (kind: string, key: string) => void;
}) {
  return (
    <div className={s.railInner}>
      {links.length ? <Section title={linksTitle} count={links.length}><div className={s.railLinks}><LinksRow links={links} onOpen={onOpen} /></div></Section> : null}
      {steps ? <StepList steps={steps} icon={icon} /> : null}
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
