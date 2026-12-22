'use client';

/**
 * A production record: the step rail across the top (the record itself first), the chosen step's result drawn by its
 * shape, and beside it where that step stands and what the reviewer said. The step is part of the address (`useStep`).
 */
import { useEffect, useMemo, useRef } from 'react';
import type { PipelineItem, PipelineStep } from '@/lib/floor/model/l2/pipeline';
import type { DeskContext } from '../L2Page';
import { connections } from '../connections';
import { useFloorKeys } from '../../keys';
import { Page, Panel, Sheet } from '../encounter/Panel';
import { LinksRow, RecordHead, Section, StateFlag, asRec, plain } from '../parts';
import Production, { Said } from '../Production';
import { stepWhy, stepsStatus } from '../recordStatus';
import { Blocks } from './Blocks';
import { useStep } from './useStep';
import s from './pipeline.module.css';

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

function StepSide({ steps, at, onPick }: { steps: readonly PipelineStep[]; at: number; onPick: (i: number) => void }) {
  const x = steps[at], next = steps[at + 1];
  return (
    <>
      <div><StateFlag state={x.state} /><p className={s.reason}>{plain(stepWhy(x) ?? '')}</p></div>
      {x.purpose && x.state !== 'missing' ? <p className={s.reason}><b>What it is about:</b> {x.purpose}.</p> : null}
      {x.verdict ? <Said x={x} /> : x.state !== 'missing' ? <p className={s.reason}>No reviewer has looked at this step.</p> : null}
      {x.left ? <p className={s.reason}>{x.left === 1 ? 'One part of this step is a note' : `${x.left} parts of this step are notes`} for the engine or the tools: read them under Sources.</p> : null}
      <div className={s.walk}>
        <button type="button" data-walk="-1" onClick={() => onPick(at - 1)}><small>Before</small>{at === 0 ? 'Overview' : steps[at - 1].name}</button>
        {next ? <button type="button" data-walk="1" onClick={() => onPick(at + 1)}><small>Then</small>{next.name}</button> : null}
      </div>
    </>
  );
}

function Record({ ctx, item }: { ctx: DeskContext; item: PipelineItem }) {
  const { steps } = item;
  const [at, pick] = useStep(useMemo(() => steps.map((x) => x.name), [steps]));
  useFloorKeys({ scopes: ['map', 'room', 'item'], surfaces: { item: 'steps' } }, at < 0 ? {} : { 'steps.overview': () => pick(-1) });
  // The panel of a step is drawn new, and the button that was pressed goes with the old one: the keyboard stays on the walk.
  const body = useRef<HTMLDivElement>(null), walked = useRef(0);
  const walk = (i: number) => { walked.current = i - at; pick(i); };
  useEffect(() => {
    const way = walked.current, find = (q: string) => body.current?.querySelector<HTMLElement>(q);
    walked.current = 0;
    if (way) (find(`[data-walk="${way}"]`) ?? find('[data-walk]') ?? find('[data-role="step-rail"] [aria-pressed="true"]'))?.focus({ preventScroll: true });
  }, [at]);
  const step = steps[at], links = connections(ctx.dir, asRec(item), ctx.page.key);
  const untouched = steps.every((x) => x.state === 'missing');
  const main = step ? step.blocks : item.overview;
  return (
    <Page dataRole="l2-pipeline">
      <RecordHead stamp={item.shelf} meta={item.tags} title={item.title} intro={item.subtitle} figures={item.figures} status={stepsStatus(steps)} />
      <div ref={body} className={s.body}>
        <StepRail steps={steps} at={at} onPick={pick} />
        <Sheet columns="minmax(0, 1fr) clamp(320px, 25%, 440px)">
          <Panel key={at} title={step?.name ?? 'The record'} meta={step ? `step ${at + 1} of ${steps.length}` : undefined} more={step ? `More: ${step.name}` : 'More of the record'}>
            {item.caveat && !step ? <p className={s.caveat} role="note">{item.caveat}</p> : null}
            {main?.length ? <Blocks blocks={main} />
              : step ? <div className={s.empty}><h3>{step.state === 'missing' ? 'Not started' : 'Nothing to read here'}</h3><p>{step.state === 'missing' ? plain(stepWhy(step) ?? '') : step.left ? 'What it wrote is for the engine and the tools. It is listed under Sources.' : 'This step left no text and no picture, only its result, which stands on the right.'}</p></div>
                : (
                  <>
                    <div className={s.empty}><h3>Nothing is written yet</h3><p>These steps make it, in this order. Each one opens from the rail above.</p></div>
                    <Blocks blocks={[{ t: 'cards', ordered: true, wide: true, items: steps.map((x) => ({ name: x.name, text: stepWhy(x) })) }]} />
                  </>
                )}
          </Panel>
          <Panel key={`side${at}`} title="Where it stands" more={step ? 'More on this step' : 'More steps'}>
            {step ? <StepSide steps={steps} at={at} onPick={walk} /> : untouched ? <p className={s.reason}>Nobody has worked on it yet. The page shows what each step will decide.</p> : <Production steps={steps} />}
            {!step && links.length ? <Section title="Connected" count={links.length}><div className={s.links}><LinksRow links={links} onOpen={ctx.open} /></div></Section> : null}
          </Panel>
        </Sheet>
      </div>
    </Page>
  );
}

export default function PipelinePage({ ctx, item }: { ctx: DeskContext; item: PipelineItem }) {
  return <Record key={ctx.page.key} ctx={ctx} item={item} />;
}
