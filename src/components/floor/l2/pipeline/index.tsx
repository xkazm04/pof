'use client';

/**
 * A production record: the step rail across the top (the record itself first), the chosen step's result drawn by its
 * shape, and beside it where that step stands and what the reviewer said. The step is part of the address (`useStep`).
 */
import { useEffect, useMemo, useRef } from 'react';
import type { PipelineItem, PipelineStep } from '@/lib/floor/model/l2/pipeline';
import type { DeskContext } from '../L2Page';
import { connections } from '../connections';
import { LinksUnread } from '../LinksUnread';
import { useFloorKeys } from '../../keys';
import { partsOfPage } from '@/lib/floor/parts';
import { stepSlug } from '@/lib/floor/url';
import { PartArea } from '../PartArea';
import { usePart } from '../usePart';
import { Page, Panel, Sheet } from '../encounter/Panel';
import { ProofButton } from '../proof/ProofButton';
import { LinksRow, RecordHead, Section, StateFlag, asRec, plain } from '../parts';
import Production, { Said } from '../Production';
import { stepWhy, stepsStatus } from '../recordStatus';
import { Blocks } from './Blocks';
import { useStep } from './useStep';
import s from './pipeline.module.css';
import { OnCombatLab } from '../../combat/OnCombatLab';
import d from '../L2Page.module.css';

function StepRail({ steps, at, onPick }: { steps: readonly PipelineStep[]; at: number; onPick: (i: number) => void }) {
  return (
    <nav className={s.rail} aria-label="Production steps" data-role="step-rail">
      <ol>
        <li><button type="button" data-s="overview" aria-pressed={at < 0} onClick={() => onPick(-1)}><b>Overview</b><span>The record</span></button></li>
        {steps.map((x, i) => <li key={x.name}><button type="button" data-s={x.state} aria-pressed={at === i} onClick={() => onPick(i)}><b>{x.name}</b><StateFlag state={x.state} /></button></li>)}
      </ol>
    </nav>
  );
}

function StepSide({ ctx, steps, at, onPick }: { ctx: DeskContext; steps: readonly PipelineStep[]; at: number; onPick: (i: number) => void }) {
  const x = steps[at], next = steps[at + 1];
  return (
    <>
      <div><StateFlag state={x.state} /><p className={s.reason}>{plain(stepWhy(x) ?? '')}</p><ProofButton ctx={ctx} open={x.open} /></div>
      {x.purpose && (x.reported || x.state !== 'missing') ? <p className={s.reason}><b>What it is about:</b> {x.purpose.replace(/\.$/, '')}.</p> : null}
      {x.reported ? <p className={s.reason}>{x.reported.words}</p> : x.verdict ? <Said x={x} /> : x.state === 'done' || x.state === 'partial' ? <p className={s.reason}>No reviewer has looked at this step.</p> : null}
      {x.noted ? <p className={s.reason}>{x.noted === 1 ? 'One note of this step is' : `${x.noted} notes of this step are`} written for the engine or the tools: read {x.noted === 1 ? 'it' : 'them'} under Sources.</p> : null}
      {x.left ? <p className={s.reason}>{x.left === 1 ? 'One field kept for the tools is' : `${x.left} fields kept for the tools are`} not drawn, here or under Sources.</p> : null}
      {x.cut ? <p className={s.reason}>{x.cut === 1 ? 'One more part of the result is' : `${x.cut} more parts of the result are`} not drawn on this page.</p> : null}
      <div className={s.walk}>
        <button type="button" data-walk="-1" onClick={() => onPick(at - 1)}><small>Before</small>{at === 0 ? 'Overview' : steps[at - 1].name}</button>
        {next ? <button type="button" data-walk="1" onClick={() => onPick(at + 1)}><small>Then</small>{next.name}</button> : null}
      </div>
    </>
  );
}

/** What an empty step says in the large panel. */
function emptyWords(x: PipelineStep): { title: string; text: string } {
  if (x.state === 'missing') return { title: 'Not started', text: plain(stepWhy(x) ?? '') };
  if (x.state === 'unknown') return { title: 'Not reported', text: 'Nobody has said yet whether this part is made.' };
  if (x.state === 'n/a') return { title: 'Not needed', text: plain(stepWhy(x) ?? '') };
  if (x.noted) return { title: 'Nothing to read here', text: 'What it wrote is for the engine and the tools. It is listed under Sources.' };
  if (x.left) return { title: 'Nothing to read here', text: 'What it wrote is only fields for the tools, which no page draws.' };
  if (x.reported) return { title: 'No data or file yet', text: 'Only how far it is was reported; that stands on the right. An agent adds what this part holds.' };
  return { title: 'Nothing to read here', text: 'This step left no text and no picture, only its result, which stands on the right.' };
}

function Empty({ title, text }: { title: string; text: string }) {
  return <div className={s.empty}><h3>{title}</h3><p>{text}</p></div>;
}

/** The record with nothing written on it: what will make it, or that only its name is known. */
function Unwritten({ ctx, item: { steps, subtitle } }: { ctx: DeskContext; item: PipelineItem }) {
  if (!steps.length) return subtitle ? <Empty title="Nothing more is written" text="An agent adds the rest: its data, its files." /> : <Empty title="Only its name is recorded" text="An agent adds the rest: what it is, its data, its files." />;
  return (
    <>
      <Empty title="Nothing is written yet" text="These steps make it, in this order. Each one opens from the rail above." />
      <Blocks ctx={ctx} blocks={[{ t: 'cards', ordered: true, wide: true, items: steps.map((x) => ({ name: x.name, text: x.state === 'unknown' ? x.purpose : stepWhy(x) })) }]} />
    </>
  );
}

/** Beside the record itself: how far its steps are, or its one state when its collection has no steps. */
function RecordSide({ ctx, item }: { ctx: DeskContext; item: PipelineItem }) {
  if (item.stands) return <div>{item.state ? <StateFlag state={item.state} /> : null}<p className={s.reason}>{item.stands}</p></div>;
  if (!item.steps.length) {
    const said = item.state && item.state !== 'unknown';
    return <div>{said ? <StateFlag state={item.state} /> : null}<p className={s.reason}>{said ? `Its writer\u2019s own word.${item.state === 'reported' ? ' No proof is named.' : ''} This collection has no list of parts.` : 'Nobody has said how far it is.'}</p></div>;
  }
  if (item.steps.every((x) => x.state === 'missing')) return <p className={s.reason}>Nobody has worked on it yet. The page shows what each step will decide.</p>;
  if (item.steps.every((x) => x.state === 'unknown')) return <p className={s.reason}>Nobody has reported on any of its parts yet.</p>;
  return <Production ctx={ctx} steps={item.steps} />;
}

function Record({ ctx, item }: { ctx: DeskContext; item: PipelineItem }) {
  const { steps } = item;
  const [at, pick] = useStep(useMemo(() => steps.map((x) => x.name), [steps]));
  const [chosen, choose] = usePart();
  const parts = useMemo(() => partsOfPage(item), [item]);
  // Esc takes the choice out before it leaves the step.
  useFloorKeys({ scopes: ['map', 'room', 'item'], surfaces: { item: 'steps' } }, at < 0 ? {} : { 'steps.overview': () => (chosen ? choose(null) : pick(-1)) });
  // The panel of a step is drawn new, and the button that was pressed goes with the old one: the keyboard stays on the walk.
  const body = useRef<HTMLDivElement>(null), walked = useRef(0);
  const walk = (i: number) => { walked.current = i - at; pick(i); };
  useEffect(() => {
    const way = walked.current, find = (q: string) => body.current?.querySelector<HTMLElement>(q);
    walked.current = 0;
    if (way) (find(`[data-walk="${way}"]`) ?? find('[data-walk]') ?? find('[data-role="step-rail"] [aria-pressed="true"]'))?.focus({ preventScroll: true });
  }, [at]);
  const step = steps[at], links = connections(ctx.dir, asRec(item), ctx.page.key);
  const main = step ? step.blocks : item.overview, reported = steps.some((x) => x.reported) || !steps.length;
  // What the record says of itself; no count of steps, which a lost list or a removed record can not give.
  const stated = !item.state || item.state === 'unknown' ? undefined : { state: item.state };
  return (
    <Page dataRole="l2-pipeline">
      <RecordHead stamp={item.shelf} meta={item.tags} title={item.title} intro={item.subtitle} figures={item.figures} status={item.stands ? stated : !reported ? stepsStatus(steps) : steps.length ? stepsStatus(steps, item.state) : stated}>
        {item.written ? <p className={s.written}>{item.written}</p> : null}
        <OnCombatLab source={ctx.source} gameId={ctx.gameId} page={{ kind: 'pipeline', key: ctx.page.key }} className={d.textBtn} />
      </RecordHead>
      <div ref={body} className={s.body}>
        {steps.length ? <StepRail steps={steps} at={at} onPick={pick} /> : null}
        <Sheet columns="minmax(0, 1fr) clamp(320px, 25%, 440px)">
          <Panel key={at} title={step?.name ?? 'The record'} meta={step ? `step ${at + 1} of ${steps.length}` : undefined} more={step ? `More: ${step.name}` : 'More of the record'}>
            {item.caveat && !step ? <p className={s.caveat} role="note">{item.caveat}</p> : null}
            <PartArea gameId={ctx.gameId} parts={parts}>
              {main?.length ? <Blocks ctx={ctx} blocks={main} scope={step ? stepSlug(step.name) : 'overview'} /> : step ? <Empty {...emptyWords(step)} /> : <Unwritten ctx={ctx} item={item} />}
            </PartArea>
          </Panel>
          <Panel key={`side${at}`} title="Where it stands" more={step ? 'More on this step' : 'More steps'}>
            {step ? <StepSide ctx={ctx} steps={steps} at={at} onPick={walk} /> : <RecordSide ctx={ctx} item={item} />}
            {!step && links.length ? <Section title="Connected" count={links.length}><div className={s.links}><LinksRow links={links} onOpen={ctx.open} /></div></Section> : null}
            {!step && item.history?.length ? <Section title="History">
              <ol>{item.history.map(({ who, at, reason }, index) => <li key={index}><time dateTime={at}>{new Date(at).toLocaleDateString()}</time>{' \u00b7 '}{who}{' \u00b7 '}{plain(reason)}</li>)}</ol>
            </Section> : null}
            {!step ? <LinksUnread dir={ctx.dir} /> : null}
          </Panel>
        </Sheet>
      </div>
    </Page>
  );
}

export default function PipelinePage({ ctx, item }: { ctx: DeskContext; item: PipelineItem }) {
  return <Record key={ctx.page.key} ctx={ctx} item={item} />;
}
