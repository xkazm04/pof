'use client';

/** The frame every rules page shares: headline, a main region and the production column, each scrolling on its own. */
import type { ReactNode } from 'react';
import type { JsonValue } from '@/lib/floor/types';
import type { RuleStep, Sibling } from '@/lib/floor/model/l2/rules';
import type { DeskContext } from '../../L2Page';
import { connections } from '../../connections';
import { asRec, RecordHead, ScrollBox, type StatItem } from '../../parts';
import { stepsStatus } from '../../recordStatus';
import { Rail, StepList } from './Rail';
import s from './Rules.module.css';

interface RulesRecord {
  /** Set by the reader, the way the room's row is graded: work from before today's steps still counts as started. */
  state?: string;
  title: string; steps: readonly RuleStep[]; icon?: { url: string }; siblings?: readonly Sibling[]; siblingsLabel?: string; conflicts?: readonly string[];
}

export function RulesFrame({ ctx, item, stamp, meta, intro, figures, linksTitle, shown = [], openWide, children }: {
  ctx: DeskContext; item: RulesRecord & object; stamp: string; meta: readonly (string | undefined)[]; intro?: string; figures?: readonly StatItem[];
  linksTitle: string; children: ReactNode;
  /** Records the page already links in its main region; the side column leaves them out. */
  shown?: readonly { ref?: { kind: string; key: string } }[];
  /** Lay out the steps of a barely started record in the main region (a short page) instead of the side column. */
  openWide?: boolean;
}) {
  const rec: Record<string, JsonValue> = asRec(item);
  const links = connections(ctx.dir, rec, ctx.page.key).filter((l) => !shown.some((x) => x.ref?.kind === l.entry.kind && x.ref.key === l.entry.key));
  // The side column keeps the steps when it would be empty without them.
  const wide = openWide && item.steps.filter((x) => x.state !== 'missing').length <= 1 && (links.length > 0 || !!item.siblings?.length);
  return (
    <>
      <RecordHead stamp={stamp} meta={meta} title={item.title} intro={intro} status={item.steps.length ? stepsStatus(item.steps, item.state) : undefined} figures={figures} />
      <div className={s.page}>
        <div className={s.main}>
          <ScrollBox name={item.title}>
            <div className={s.mainInner}>
              {item.conflicts?.length ? (
                <div className={s.conflict} role="note"><b>Sources disagree</b><ul>{item.conflicts.map((c) => <li key={c}>{c}</li>)}</ul></div>
              ) : null}
              {children}
              {wide ? <StepList steps={item.steps} icon={item.icon} /> : null}
            </div>
          </ScrollBox>
        </div>
        <div className={s.rail}>
          <ScrollBox name={wide ? 'Links' : 'Production and links'}><Rail steps={wide ? undefined : item.steps} icon={item.icon} links={links} linksTitle={linksTitle} siblings={item.siblings} siblingsLabel={item.siblingsLabel} onOpen={ctx.open} /></ScrollBox>
        </div>
      </div>
    </>
  );
}
