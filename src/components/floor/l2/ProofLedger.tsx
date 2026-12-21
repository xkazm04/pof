'use client';

/**
 * The Proof Sheet of a record nobody has a picture, clip or recording of (most catalog records): the production
 * line shrinks to one row of states with their reasons (missing and unknown are different words), every stage in its
 * place so the boxes are what the headline counts, and the page belongs
 * to what the record does have: numbers, abilities, written lore and lines, its production steps, its connections.
 */
import type { ReactNode } from 'react';
import { Icon } from '../media/Icon';
import { two } from '../media/format';
import type { DeskContext } from './L2Page';
import { connections } from './connections';
import { checklistOf, doneOf, isGap } from './facets';
import { stageName } from './media';
import { Chips, Fields, LinksRow, Section, StatStrip, StateFlag, arr, asRec, human, obj, plain, sourceWords, str } from './parts';
import { Checklist, Lines, LoreBullets, gapReason } from './StageBits';
import { figure, numbers, statsOf, type Rec } from './stats';
import { inspectStage, type Arms } from './ProofStage';
import ProductionSteps, { stepsOf } from './ProductionSteps';
import s from './ProofLedger.module.css';

/** Named things as words; a list of anything richer stays a field list. */
function names(v: Rec[string] | undefined): string[] | null {
  const out = arr(v).map((x) => (typeof x === 'string' ? x : Object.keys(obj(x) ?? {}).every((k) => k === 'id' || k === 'name') ? str(obj(x)?.name) ?? str(obj(x)?.id) : undefined));
  return out.length && out.every((x): x is string => !!x) ? out.map((x) => (/[_]/.test(x) ? human(x) : x)) : null;
}

const PROSE = ['doc', 'description'];
const FOR_CODE = /->|::|\.(?:h|cpp|py|tsv|json)\b|\b[AFU][A-Z]{2,}\w*[a-z]/;

export default function ProofLedger({ ctx, item }: { ctx: DeskContext; item: Arms }) {
  const r = asRec(item);
  const sheet = obj(r.sheet);
  const lore = item.pipeline.find((t) => t.key === 'lore');
  const stages = item.pipeline;
  const pairs = numbers(r);
  const shown = new Set(pairs.map(([k]) => k));
  const more = Object.fromEntries(Object.entries(statsOf(r)).filter(([k, v]) => !shown.has(k) && !PROSE.includes(k) && v !== null && typeof v !== 'string'));
  const abilities = names(sheet?.abilities);
  const resistances = Object.entries(obj(sheet?.resistances) ?? {});
  // A sentence among the numbers is a remark on them, not a value; one about the code stays under Sources.
  const resist = resistances.filter(([, v]) => String(v).length < 24);
  const remarks = resistances.filter(([, v]) => String(v).length >= 24 && !FOR_CODE.test(String(v))).map(([, v]) => plain(String(v)));
  const source = sourceWords(str(sheet?.statsSource) ?? str(sheet?.source) ?? str(r.statsSource));
  const links = connections(ctx.dir, r, ctx.page.key);
  const facts: Rec = Object.fromEntries(([['Element', r.element], ['Type', r.spellKind ?? r.subtype], ['Tier', r.tier], ['Rarity', r.rarity], ['Archetype', obj(r.header)?.archetype]] as const).filter(([, v]) => !!str(v)).map(([k, v]) => [k, human(str(v) ?? '')]));

  const steps = stepsOf(r.steps);

  const blocks: ReactNode[] = [];
  if (lore && !isGap(lore)) blocks.push(<Section key="lore" title="Lore"><LoreBullets t={lore} /></Section>);
  for (const t of stages) {
    if (t.key === 'lore' || t.key === 'stats') continue;
    const checks = checklistOf(t);
    if (checks.length) blocks.push(<Section key={t.key} title={stageName(t, item.kind)} count={`${doneOf(checks) ?? 0} done`}><Checklist checks={checks} notes /></Section>);
    else if (t.key === 'voice' && t.bullets?.length) blocks.push(<Section key={t.key} title="Written lines" count={t.bullets.length}><Lines t={t} /></Section>);
  }
  if (abilities) blocks.push(<Section key="ab" title="Abilities" count={abilities.length}><Chips items={abilities} /></Section>);
  else if (arr(sheet?.abilities).length) blocks.push(<Section key="ab" title="Abilities"><Fields value={sheet?.abilities} /></Section>);
  if (resistances.length) blocks.push(<Section key="res" title="Resistances"><StatStrip items={resist.map(([k, v]) => ({ label: human(k).replace(/ res$/i, ''), value: plain(String(v)) }))} />{remarks.map((x) => <p key={x} className={s.source}>{x}</p>)}</Section>);
  if (Object.keys(facts).length) blocks.push(<Section key="facts" title="Classification"><StatStrip items={Object.entries(facts).map(([label, v]) => ({ label, value: String(v) }))} /></Section>);
  if (Object.keys(more).length) blocks.push(<Section key="more" title="More values"><Fields value={more} /></Section>);
  if (links.length) blocks.push(<Section key="links" title="Connections"><LinksRow links={links} onOpen={ctx.open} /></Section>);

  return (
    <>
      <section className={s.line} aria-label="Production">
        <ol>
          {stages.map((t, i) => (
            <li key={t.key} data-slot={t.key} data-role="l2-pipeline-stage" data-step={t.key} data-s={t.state}>
              <button type="button" onClick={() => inspectStage(ctx, item, t)} data-role="l2-stage-head">
                <span className={s.head}><i>{two(i + 1)}</i><b>{stageName(t, item.kind)}</b><Icon name="right" size={14} /></span>
                <span className={s.state}><StateFlag state={t.state} />{checklistOf(t).length > 1 ? <i>{doneOf(checklistOf(t))} done</i> : null}</span>
                <span className={s.why}>{t.note ? gapReason(t) : t.key === 'lore' && t.bullets?.length ? 'Written; read it below.' : t.key === 'stats' && pairs.length ? 'Its numbers are set; they are listed below.' : gapReason(t)}</span>
              </button>
            </li>
          ))}
        </ol>
      </section>
      <div className={s.body}>
        {pairs.length ? (
          <Section title={item.kind === 'character' ? 'Combat values' : 'Values'} count={pairs.length} dataRole="l2-ledger-stats">
            <StatStrip items={pairs.map(([k, v]) => figure(k, v))} />
            {source ? <p className={s.source}>{source}</p> : null}
          </Section>
        ) : null}
        {blocks.length ? <div className={s.columns}>{blocks}</div> : null}
        {steps.length ? <ProductionSteps steps={steps} /> : null}
        {!pairs.length && !blocks.length && !steps.length ? <p className={s.source}>Nothing beyond its name is recorded for this record yet.</p> : null}
      </div>
    </>
  );
}
