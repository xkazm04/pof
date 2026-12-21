'use client';

/**
 * Story L2s in the Proof Sheet manner (owner round B1, prototype `story.js` `economyPage`, `achievementPage`): a title
 * band, a row of stages, the record below. An economy item: Decision, Value, Flow, Built (a decision: Question,
 * Decision, Items in it, Settled). An achievement: one stage per owner facet with its production steps. A value no
 * source states says "Not stated", never 0.
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { FloorL1, FloorL2Item, JsonValue, Row } from '@/lib/floor/types';
import { ECONOMY_KIND, type EconomyKind } from '@/lib/floor/states';
import { Icon } from '../media/Icon';
import { two } from '../media/format';
import type { DeskContext } from './L2Page';
import { Mini, StateFlag, human } from './parts';
import s from './StoryPages.module.css';
import p from './ProofSheet.module.css';
import d from './L2Page.module.css';

type Economy = Extract<FloorL2Item, { kind: 'economy' }>;
type Achievement = Extract<FloorL2Item, { kind: 'achievement' }>;
type R = Record<string, JsonValue>;
const t = (v: JsonValue | undefined): string | undefined => (typeof v === 'string' && v ? v : typeof v === 'number' ? v.toLocaleString('en-US') : undefined);
const short = (src: string) => src.replace(/^(derived|real|unknown): /, '').replace(/^GET \/api\/games\/[\w-]+\/status /, 'status ').replace(/status dimensions\["?([\w.]+)"?\]/, 'status · $1').replace(/^project\/quests\/[\w-]+\/quest\.json /, 'quest.json · ').replace(/ body$/, '');

function useRoom(ctx: DeskContext, room: string): FloorL1 | null {
  const [l1, setL1] = useState<{ room: string; data: FloorL1 | null } | null>(null);
  useEffect(() => {
    let live = true;
    ctx.source.l1(ctx.gameId, room).then((r) => { if (live) setL1({ room, data: r.ok ? r.data : null }); });
    return () => { live = false; };
  }, [ctx.source, ctx.gameId, room]);
  return l1?.room === room ? l1.data : null;
}

function Stage({ i, label, state, flagLabel, children }: { i: number; label: string; state?: string; flagLabel?: string; children: ReactNode }) {
  return (
    <article className={p.stage}>
      <div className={p.bandHead} role="heading" aria-level={2}><span>{two(i)}</span><b>{label}</b></div>
      <div className={p.stageState}>{state ? <StateFlag state={state} label={flagLabel} /> : null}</div>
      <div className={p.stageArt}><div className={s.body}>{children}</div></div>
    </article>
  );
}

const How = ({ children }: { children?: string }) => (children ? <p className={s.how}><b>How it is read</b> {children}</p> : null);
const Quote = ({ text, src }: { text?: string; src?: string }) => (text ? <blockquote className={s.quote}><p>{'\u201C'}{text}{'\u201D'}</p>{src ? <cite>{src}</cite> : null}</blockquote> : null);

function Head({ stamp, eye, name, intro, stats }: { stamp: string; eye: string; name: string; intro: string; stats: ReactNode }) {
  return (
    <header className={p.title} data-role="l2-proof-title">
      <div className={p.identity}>
        <div className={p.eyeline}><span className={p.stamp}>{stamp}</span> {eye}</div>
        <h1 className={name.length > 22 ? p.smalltitle : undefined}>{name}</h1>
      </div>
      <div className={p.intro}>{intro ? <p>{intro}</p> : null}</div>
      <div className={[p.indexStats, s.stats].join(' ')}>{stats}</div>
    </header>
  );
}

function Below({ props, side }: { props: [string, string][]; side: ReactNode }) {
  return (
    <section className={s.below}>
      <div><h3 className={d.sub}>Record</h3><dl className={d.props}>{props.map(([k, v]) => <div key={k}><dt>{human(k)}</dt><dd>{v}</dd></div>)}</dl></div>
      <div>{side}</div>
    </section>
  );
}

export function EconomyPage({ ctx, item }: { ctx: DeskContext; item: Economy }) {
  const room = useRoom(ctx, item.l1.node);
  const items = room?.economy ?? [];
  const rows = new Map<string, Row>((room?.rows ?? []).map((r) => [r.id, r]));
  const r = item.record as R;
  const it = items.find((x) => x.key === ctx.page.key);
  const kind = item.item as EconomyKind;
  const state = t(r.state) ?? it?.state ?? 'unknown';
  const value = t(r.value) ?? it?.value;
  const sim = r.type !== undefined;
  const decisionKey = t(r.decision) ?? it?.decision;
  const dec = kind === 'decision' ? it : items.find((x) => x.kind === 'decision' && x.decision && x.decision === decisionKey);
  const kids = items.filter((x) => x.kind !== 'decision' && x.decision && x.decision === decisionKey && x.key !== ctx.page.key);
  const link = (key: string, name: string) => <button type="button" className={s.link} onClick={() => ctx.open('economy', key)}><b>{name}</b></button>;
  const recOf = (x: { rowId: string }) => rows.get(x.rowId) as R | undefined;
  const stages: ReactNode[] = [];
  if (kind === 'decision') {
    stages.push(<Stage key="1" i={1} label="Question"><p className={s.lead}>{it?.question ?? t(r.question) ?? 'No question recorded.'}</p><How>The design question this decision answers, from the status snapshot.</How></Stage>);
    stages.push(<Stage key="2" i={2} label="Decision" state={state}><p className={s.text}>{value ?? t(r.body)}</p><How>{it?.source ?? t(r.source)}</How></Stage>);
    stages.push(<Stage key="3" i={3} label="Items in it" state={kids.length ? undefined : 'unknown'}>{kids.length ? <><ul className={s.list}>{kids.map((x) => <li key={x.key}>{link(x.key, x.name)}<small>{ECONOMY_KIND[x.kind].word} · {x.value ?? 'value not stated'}</small></li>)}</ul><How>{room?.derivedNote}</How></> : <p className={d.note}>No economy item has been read out of this decision.</p>}</Stage>);
    const settled = state === 'confirmed' ? 'done' : state === 'proposed' ? 'proposed' : 'unknown';
    stages.push(<Stage key="4" i={4} label="Settled" state={settled}><p className={d.note}>{state === 'confirmed' ? 'Confirmed in the Decision Studio.' : state === 'proposed' ? 'Proposed: written down, not yet confirmed by the owner.' : `State: ${state}`}</p><How>status dimensions[].state</How></Stage>);
  } else {
    stages.push(<Stage key="1" i={1} label="Decision" state={dec ? dec.state : sim ? 'n/a' : 'unknown'}>{dec ? <><p>{link(dec.key, dec.name)}</p><Quote text={t(r.quote)} src={t(r.source) ? short(String(r.source)) : undefined} /></> : <p className={d.note}>{sim ? 'This game has no decision snapshot; this flow is a simulator input.' : 'No decision names this item.'}</p>}</Stage>);
    const [head, ...rest] = (value ?? '').split(' ');
    stages.push(<Stage key="2" i={2} label="Value" state={value ? 'done' : 'unknown'} flagLabel={value ? 'Stated' : 'Not stated'}>
      {value ? <><p className={s.figure}>{head}<small>{rest.join(' ')}</small></p>{t(r.valueNote) && r.valueNote !== 'No staged source states a value.' ? <p className={d.note}>{t(r.valueNote)}</p> : null}<How>{t(r.valueSource) ?? (sim ? 'economy-simulator flows[] baseAmount, perHour' : undefined)}</How></>
        : <div className={d.noStage}><StateFlag state="unknown" label="Not stated" /><p className={d.note}>{t(r.valueNote) ?? 'No staged source states a value.'}</p></div>}
      {Array.isArray(r.rungs) ? <><h4 className={s.h}>Rungs named</h4><ol className={s.rungs}>{r.rungs.map((x, i) => <li key={i}>{String(x)}<small>price not stated</small></li>)}</ol></> : null}
    </Stage>);
    const earn = items.filter((x) => recOf(x)?.into === it?.rowId || recOf(x)?.into === ctx.page.key);
    const spend = items.filter((x) => recOf(x)?.from === it?.rowId || recOf(x)?.from === ctx.page.key);
    const into = items.find((x) => x.rowId === t(r.into) || x.key === t(r.into));
    const from = items.find((x) => x.rowId === t(r.from) || x.key === t(r.from));
    const flow: ReactNode = sim ? (
      <><div className={d.metrics}>{([['Type', r.type], ['Category', r.category], ['Per hour', r.perHour], ['Level scaling', r.levelScaling !== undefined ? `×${String(r.levelScaling)}` : undefined], ['From level', r.minLevel]] as [string, JsonValue | undefined][]).map(([k, v]) => <div key={k}><small>{k}</small><b>{t(v) ?? '–'}</b></div>)}</div><How>economy-simulator flows[]</How></>
    ) : (
      <>
        {earn.length ? <><h4 className={s.h}>Earned from</h4><ul className={s.list}>{earn.map((x) => <li key={x.key}>{link(x.key, x.name)}</li>)}</ul></> : kind === 'currency' ? <><h4 className={s.h}>Earned from</h4><p className={d.note}>No source says.</p></> : null}
        {spend.length ? <><h4 className={s.h}>Spent on</h4><ul className={s.list}>{spend.map((x) => <li key={x.key}>{link(x.key, x.name)}</li>)}</ul></> : kind === 'currency' ? <><h4 className={s.h}>Spent on</h4><p className={d.note}>No sink is named.</p></> : null}
        {into ? <><h4 className={s.h}>Pays into</h4><ul className={s.list}><li>{link(into.key, into.name)}</li></ul></> : null}
        {from ? <><h4 className={s.h}>Paid from</h4><ul className={s.list}><li>{link(from.key, from.name)}</li></ul></> : null}
        {t(r.mode) ? <p className={s.how}><b>Mode</b> {t(r.mode)}</p> : null}
      </>
    );
    stages.push(<Stage key="3" i={3} label="Flow" state={sim || into || from || earn.length || spend.length || kind === 'currency' ? undefined : 'unknown'}>{flow}</Stage>);
    const built = sim ? 'unknown' : state === 'proposed' ? 'unknown' : state;
    stages.push(<Stage key="4" i={4} label="Built" state={built}><p className={d.note}>{t(r.stateNote) ?? (sim ? room?.note : 'Proposed with its decision: no staged source shows it in the build.')}</p><How>{sim ? 'no per-flow production coverage exists' : t(r.valueSource) ? `status snapshot; ${short(String(r.valueSource))}` : 'status snapshot: the decision state'}</How></Stage>);
  }
  const props = Object.entries(r).filter(([k, v]) => v !== undefined && typeof v !== 'object' && !['coverage', 'quote', 'stateNote', 'valueNote', 'rungs', 'name', 'title', 'body', 'question', 'into', 'from', 'ecoKind', 'subtitle'].includes(k)).map(([k, v]) => [k, String(v)] as [string, string]);
  const srcs = [...new Set([it?.source ?? t(r.source), t(r.valueSource), room?.source].filter((x): x is string => !!x))];
  const big = kind === 'decision' ? (state.charAt(0).toUpperCase() + state.slice(1)) : value ? value.split(' ')[0] : '\u2014';
  return (
    <div className={[p.spread, s.sheet].join(' ')}>
      <Head
        stamp={ECONOMY_KIND[kind]?.word ?? kind}
        eye={[t(r.mode), t(r.category), ctx.gameId].filter(Boolean).join(' · ')}
        name={item.title}
        intro={kind === 'decision' ? it?.question ?? t(r.question) ?? '' : t(r.quote) ? `Read out of the decision \u201C${dec?.name ?? decisionKey ?? ''}\u201D: ${t(r.quote)}` : sim ? `A flow in the economy simulator\u2019s inputs. ${room?.note ?? ''}` : ''}
        stats={<><Mini value={<StateFlag state={state} />} label="State" />{kind !== 'decision' ? <Mini value={big} label={value ? 'Value' : 'Value · not stated'} /> : <Mini value={String(kids.length)} label="Items read from it" />}</>}
      />
      <div className={p.roll}><div className={[p.sheetRow, s.row].join(' ')} style={{ ['--n' as string]: 4 }}>{stages}</div></div>
      <Below props={props} side={<><h3 className={d.sub}>Where this comes from</h3>{r.basis === 'derived' ? <p className={d.note}>{room?.derivedNote ?? 'Derived from the decision text.'}</p> : null}<ul className={s.srcList}>{srcs.map((x) => <li key={x}><code>{x}</code></li>)}</ul></>} />
    </div>
  );
}

export function AchievementPage({ ctx, item }: { ctx: DeskContext; item: Achievement }) {
  const room = useRoom(ctx, item.l1.node);
  const r = item.record as R;
  const cov = (r.coverage ?? {}) as Record<string, string>;
  const detail = (r.detail ?? {}) as Record<string, string>;
  const fs = (room?.facets ?? []).filter((f) => f.group !== 'step');
  const steps = (room?.facets ?? []).filter((f) => f.group === 'step');
  const name = item.title;
  const Steps = ({ from }: { from?: string[] }) => (from?.length ? <ul className={s.steps}>{from.map((n) => <li key={n} title={detail[`step:${n}`] ?? ''}><StateFlag state={cov[`step:${n}`] ?? 'unknown'} label={n} /></li>)}</ul> : null);
  const body = (key: string): ReactNode => {
    if (key === 'icon') return <>{t(r.image) ? <><div className={s.icon}>
      {/* The game's own icon file, shown as it is; next/image would re-encode it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={ctx.media(String(r.image))} alt={`${name} icon`} />
    </div><p className={s.how}><b>Picture</b> {t(r.imageFrom) ?? 'the game\u2019s bound icon'}</p></> : <div className={s.iconVoid} aria-label="No picture file"><span>No picture file</span></div>}<Quote text={t(r.iconBrief)} src="icon brief · achievements.json" /></>;
    if (key === 'conditions') return <>{t(r.trigger) ? <dl className={s.cond}><div><dt>Unlocks on</dt><dd><code>{t(r.trigger)}</code></dd></div>{t(r.stat) ? <div><dt>Counts</dt><dd><code>{t(r.stat)}</code></dd></div> : null}{r.goal !== undefined ? <div><dt>Goal</dt><dd><b className={s.figure}>{t(r.goal)}</b></dd></div> : null}</dl> : null}{t(r.description) && !t(r.trigger) ? <p className={s.lead}>{t(r.description)}</p> : null}</>;
    if (key === 'difficulty') return cov[key] === 'unknown' ? <div className={d.noStage}><p className={d.note}>No difficulty is recorded for this achievement, so nothing can say whether it is easy or hard.</p></div> : null;
    return null;
  };
  const why = (f: { key: string; source: string }) => { const m = new RegExp(`-> ${cov[f.key]} \\(([^)]+)\\)`).exec(f.source); return m && f.key !== 'difficulty' ? <p className={s.lead}>{m[1].charAt(0).toUpperCase() + m[1].slice(1)}</p> : null; };
  const props = Object.entries(r).filter(([k, v]) => v !== undefined && typeof v !== 'object' && !['name', 'subtitle', 'image', 'iconBrief', 'description'].includes(k)).map(([k, v]) => [k, typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)] as [string, string]);
  const mini = (v: JsonValue | undefined, l: string) => (v === undefined ? null : <Mini value={typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(t(v) ?? v)} label={l} />);
  return (
    <div className={[p.spread, s.sheet].join(' ')}>
      <Head
        stamp="Achievement"
        eye={[t(r.block) ?? t(r.category), t(r.id)].filter(Boolean).join(' · ')}
        name={name}
        intro={t(r.subtitle) && r.subtitle !== r.category ? String(r.subtitle) : t(r.description) ?? ''}
        stats={<>{mini(r.hidden, 'Hidden')}{mini(r.missable, 'Missable')}{mini(r.goal, 'Goal')}{mini(r.lifecycle, 'Lifecycle')}{mini(r.lastTest, 'Last test')}</>}
      />
      <div className={p.roll}>
        <div className={[p.sheetRow, s.row].join(' ')} style={{ ['--n' as string]: Math.max(1, fs.length) }}>
          {fs.map((f, i) => (
            <Stage key={f.key} i={i + 1} label={f.label} state={cov[f.key] ?? 'unknown'}>
              {why(f)}{body(f.key)}<Steps from={f.derivedFrom} />{detail[f.key] ? <p className={d.note}>{detail[f.key]}</p> : null}<How>{f.source.replace(/^(derived|real|unknown): /, '')}</How>
            </Stage>
          ))}
        </div>
      </div>
      <Below props={props} side={(
        <>
          <h3 className={d.sub}>The achievement set</h3>
          {room?.facts?.length ? <dl className={d.props}>{room.facts.map((f) => <div key={f.label}><dt>{f.label.charAt(0).toUpperCase() + f.label.slice(1)}</dt><dd>{f.value === undefined ? 'Not stated' : String(f.value)}<small className={s.factSrc}>{f.source}</small></dd></div>)}</dl> : <p className={d.note}>No set-level facts.</p>}
          {room ? <ul className={s.srcList}><li><code>{room.source}</code></li></ul> : null}
          {steps.length ? <details className={d.fold}><summary>Production steps · {steps.length}<Icon name="more" /></summary><section><ul className={[s.steps, s.wide].join(' ')}>{steps.map((f) => <li key={f.key}><StateFlag state={cov[f.key] ?? 'unknown'} label={f.label.replace(/^step:/, '')} /><small>{detail[f.key] ?? ''}</small></li>)}</ul></section></details> : null}
        </>
      )} />
    </div>
  );
}
