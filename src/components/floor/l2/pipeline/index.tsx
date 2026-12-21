'use client';

/**
 * A production record: the step rail across the top (the record itself first), the chosen step's result drawn by its
 * shape, and beside it where that step stands and what the reviewer said.
 */
import { useState } from 'react';
import type { PipelineItem, PipelineStep } from '@/lib/floor/model/l2/pipeline';
import type { DeskContext } from '../L2Page';
import { connections } from '../connections';
import { Page, Panel, Sheet } from '../encounter/Panel';
import { LinksRow, RecordHead, Section, StateFlag, asRec, plain } from '../parts';
import { Review } from '../table/common/Rail';
import { Blocks } from './Blocks';
import { glance } from './layout';
import s from './pipeline.module.css';

const sentBack = (x: PipelineStep) => !!x.verdict && !x.verdict.passed && x.state !== 'missing';
const word = (x: PipelineStep) => (sentBack(x) ? 'Sent back' : undefined);
const flagState = (x: PipelineStep) => (sentBack(x) ? 'partial' : x.state === 'missing' ? 'todo' : x.state);
const decides = (x: PipelineStep) => x.reason.replace(/^Not started\. (?:This step decides (.))?/, (_, c?: string) => (c ? `Decides ${c}` : ''));

function StepRail({ steps, at, onPick }: { steps: readonly PipelineStep[]; at: number; onPick: (i: number) => void }) {
  return (
    <nav className={s.rail} aria-label="Production steps" data-role="step-rail">
      <ol>
        <li><button type="button" data-s="overview" aria-pressed={at < 0} onClick={() => onPick(-1)}><b>Overview</b><span>The record</span></button></li>
        {steps.map((x, i) => <li key={x.name}><button type="button" data-s={flagState(x)} aria-pressed={at === i} onClick={() => onPick(i)}><b>{x.name}</b><StateFlag state={flagState(x)} label={word(x)} /></button></li>)}
      </ol>
    </nav>
  );
}

/** Where the whole record stands: the count, then what still holds it back. */
function Standing({ item, onPick }: { item: PipelineItem; onPick: (i: number) => void }) {
  const { steps } = item, done = steps.filter((x) => x.state === 'done' && !sentBack(x)).length, open = steps.filter((x) => x.state === 'missing').length;
  const holds = steps.map((x, i) => ({ x, i })).filter(({ x }) => x.state !== 'done' || sentBack(x));
  const back = holds.filter(({ x }) => sentBack(x)).length;
  if (open === steps.length) return <p className={s.reason}>Nobody has worked on it yet. The page shows what each step will decide.</p>;
  return (
    <>
      <div>
        <p className={s.tally}>{done} of {steps.length} steps done</p>
        <p>{holds.length ? [back ? `${back} sent back by the reviewer` : '', holds.length - back - open ? `${holds.length - back - open} partly done` : '', open ? `${open} not started` : ''].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase()) + '.' : 'Nothing holds it back.'}</p>
      </div>
      {holds.length ? (
        <Section title="What holds it back">
          <ul className={s.holds}>
            {holds.map(({ x, i }) => (
              <li key={x.name}><button type="button" onClick={() => onPick(i)}><b><span>{x.name}</span><StateFlag state={flagState(x)} label={word(x)} /></b>{glance(plain(sentBack(x) ? x.verdict?.theme ?? x.verdict?.quote ?? x.reason : x.reason))}</button></li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}

function StepSide({ steps, at, onPick }: { steps: readonly PipelineStep[]; at: number; onPick: (i: number) => void }) {
  const x = steps[at], next = steps[at + 1];
  return (
    <>
      <div><StateFlag state={flagState(x)} label={word(x)} /><p className={s.reason}>{sentBack(x) && x.state === 'done' ? `${plain(x.reason).replace(/\.$/, '')}, but the review sent it back.` : plain(x.reason)}</p></div>
      {x.purpose && x.state !== 'missing' ? <p className={s.reason}><b>What it is about:</b> {x.purpose}.</p> : null}
      {x.verdict ? <Review v={x.verdict} /> : x.state !== 'missing' ? <p className={s.reason}>No reviewer has looked at this step.</p> : null}
      {x.left ? <p className={s.reason}>{x.left === 1 ? 'One part of this step is a note' : `${x.left} parts of this step are notes`} for the engine or the tools, and not shown here.</p> : null}
      <div className={s.walk}>
        <button type="button" onClick={() => onPick(at - 1)}><small>Before</small>{at === 0 ? 'Overview' : steps[at - 1].name}</button>
        {next ? <button type="button" onClick={() => onPick(at + 1)}><small>Then</small>{next.name}</button> : null}
      </div>
    </>
  );
}

function Record({ ctx, item }: { ctx: DeskContext; item: PipelineItem }) {
  const [at, setAt] = useState(-1);
  const { steps } = item, step = steps[at], links = connections(ctx.dir, asRec(item), ctx.page.key);
  const pick = (i: number) => setAt(Math.max(-1, Math.min(steps.length - 1, i)));
  const main = step ? step.blocks : item.overview;
  return (
    <Page dataRole="l2-pipeline">
      <RecordHead stamp={item.shelf} meta={item.tags} title={item.title} intro={item.subtitle} figures={item.figures} />
      <div className={s.body}>
        <StepRail steps={steps} at={at} onPick={pick} />
        <Sheet columns="minmax(0, 1fr) clamp(320px, 25%, 440px)">
          <Panel key={at} title={step?.name ?? 'The record'} meta={step ? `step ${at + 1} of ${steps.length}` : undefined} more="More of it">
            {item.caveat && !step ? <p className={s.caveat} role="note">{item.caveat}</p> : null}
            {main?.length ? <Blocks blocks={main} />
              : step ? <div className={s.empty}><h3>{step.state === 'missing' ? 'Not started' : 'Nothing to read here'}</h3><p>{step.state === 'missing' ? plain(decides(step)) : 'This step left no text and no picture, only its result, which stands on the right.'}</p></div>
                : (
                  <>
                    <div className={s.empty}><h3>Nothing is written yet</h3><p>These steps make it, in this order. Each one opens from the rail above.</p></div>
                    <Blocks blocks={[{ t: 'cards', ordered: true, wide: true, items: steps.map((x) => ({ name: x.name, text: decides(x) })) }]} />
                  </>
                )}
          </Panel>
          <Panel key={`side${at}`} title="Where it stands" more="More">
            {step ? <StepSide steps={steps} at={at} onPick={pick} /> : <Standing item={item} onPick={pick} />}
            {!step && links.length ? <Section title="Linked to" count={links.length}><div className={s.links}><LinksRow links={links} onOpen={ctx.open} /></div></Section> : null}
          </Panel>
        </Sheet>
      </div>
    </Page>
  );
}

export default function PipelinePage({ ctx, item }: { ctx: DeskContext; item: PipelineItem }) {
  return <Record key={ctx.page.key} ctx={ctx} item={item} />;
}
