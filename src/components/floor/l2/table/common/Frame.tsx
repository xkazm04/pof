'use client';

/** The frame every rules page shares: headline, a main region and the production column, each scrolling on its own. */
import type { ReactNode } from 'react';
import type { JsonValue } from '@/lib/floor/types';
import type { RuleStep } from '@/lib/floor/model/l2/rules';
import type { DeskContext } from '../../L2Page';
import { connections } from '../../connections';
import { LinksUnread } from '../../LinksUnread';
import { asRec, RecordHead, ScrollBox, type StatItem } from '../../parts';
import { stepsStatus } from '../../recordStatus';
import { Links, Rail, StepList } from './Rail';
import s from './Rules.module.css';

interface RulesRecord {
  /** Set by the reader, the way the room's row is graded: work from before today's steps still counts as started. */
  state?: string;
  title: string; steps: readonly RuleStep[]; icon?: { url: string }; conflicts?: readonly string[];
}

export function RulesFrame({ ctx, item, noun, stamp, meta, intro, figures, linksTitle, shown = [], openWide, children }: {
  ctx: DeskContext; item: RulesRecord & object; /** What the page is about, for "More of this recipe". */ noun: string; stamp: string; meta: readonly (string | undefined)[]; intro?: string; figures?: readonly StatItem[];
  linksTitle: string; children: ReactNode;
  /** Records the page already links in its main region; the side column leaves them out. */
  shown?: readonly { ref?: { kind: string; key: string } }[];
  /** A barely started record is a short page: its links and steps follow in one full-width column. */
  openWide?: boolean;
}) {
  const rec: Record<string, JsonValue> = asRec(item);
  const links = connections(ctx.dir, rec, ctx.page.key).filter((l) => !shown.some((x) => x.ref?.kind === l.entry.kind && x.ref.key === l.entry.key));
  const wide = openWide && item.steps.filter((x) => x.state !== 'missing').length <= 1;
  return (
    <>
      <RecordHead stamp={stamp} meta={meta} title={item.title} intro={intro} status={item.steps.length ? stepsStatus(item.steps, item.state) : undefined} figures={figures} />
      <div className={s.page} data-single={wide || undefined}>
        <div className={s.main}>
          <ScrollBox name={item.title} label={`More of this ${noun}`}>
            <div className={s.mainInner}>
              {item.conflicts?.length ? (
                <div className={s.conflict} role="note"><b>Sources disagree</b><ul>{item.conflicts.map((c) => <li key={c}>{c}</li>)}</ul></div>
              ) : null}
              {children}
              {wide ? <><Links links={links} title={linksTitle} onOpen={ctx.open} /><LinksUnread dir={ctx.dir} /><StepList steps={item.steps} icon={item.icon} /></> : null}
            </div>
          </ScrollBox>
        </div>
        {wide ? null : <div className={s.rail}>
          <ScrollBox name={links.length ? 'Production and links' : 'Production'}><Rail steps={item.steps} icon={item.icon} links={links} linksTitle={linksTitle} onOpen={ctx.open} unread={<LinksUnread dir={ctx.dir} />} /></ScrollBox>
        </div>}
      </div>
    </>
  );
}
