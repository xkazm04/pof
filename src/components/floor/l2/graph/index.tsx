'use client';

/**
 * L2 surface for the `graph` kind: a state graph, screen flow, dialogue tree, story arc, tutorial or input scheme. The
 * diagram (or the clip, or the drawn pad) is the page; a reading column says what the checks found and shows whatever
 * is chosen; the production steps with their verdicts stand under it. A record nobody has started shows what is known
 * and the list of what is to be written.
 */
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { GraphItem } from '@/lib/floor/model/l2/graph';
import type { DeskContext } from '../L2Page';
import { connections } from '../connections';
import { Icon } from '../../media/Icon';
import { Fold, LinksRow, RecordHead, ScrollBox, Section, StateLine, asRec, plain, type StatItem } from '../parts';
import { ClipStage, ClipStrip, LessonBar } from './Clip';
import { ControlList, ControlStage } from './Controls';
import Diagram, { type Pick } from './Diagram';
import Dock, { ToWrite } from './Dock';
import Player, { standing, type Trail } from './Player';
import { AsText, CheckStrip, Checks, EdgeReading, Facts, NodeReading } from './Reading';
import s from './graph.module.css';
import d from '../L2Page.module.css';

type View = 'diagram' | 'text' | 'clip';
const FIRST: Readonly<Record<GraphItem['form'], string>> = { states: 'States', screens: 'Screens', dialogue: 'Conversation', story: 'Story', tutorial: 'Steps', controls: 'Controls', clip: 'Where it plays' };
const RELATION = { own: '', shared: 'Shared.', exemplar: 'Stand-in.' } as const;

function figuresOf(item: GraphItem): StatItem[] {
  const g = item.graph; const c = item.clip; const k = item.controls;
  if (k) return [{ label: 'Actions', value: new Set(k.layers.flatMap((l) => l.bindings.map((b) => b.action))).size }, { label: 'Situations', value: k.layers.length }, { label: 'Clashes', value: k.conflicts.length }];
  if (g && item.form === 'dialogue') return [{ label: 'Lines', value: g.nodes.filter((n) => n.speaker).length }, { label: 'Answers', value: g.edges.filter((e) => e.kind === 'choice').length }, { label: 'Endings', value: g.nodes.filter((n) => n.role === 'end').length }];
  if (g && g.relation === 'own') return [{ label: g.words.nodes.charAt(0).toUpperCase() + g.words.nodes.slice(1), value: g.nodes.length }, { label: g.words.edges.charAt(0).toUpperCase() + g.words.edges.slice(1), value: g.edges.length }];
  if (c) return [{ label: 'Seconds', value: c.seconds }, { label: 'Frames', value: c.frames }, { label: 'MB in memory', value: c.memoryMB }];
  return [];
}

function Tabs<T extends string>({ label, items, value, onChange }: { label: string; items: readonly { key: T; name: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className={s.tabs} role="group" aria-label={label}>
      {items.map((x) => <button key={x.key} type="button" aria-pressed={x.key === value} onClick={() => onChange(x.key)}>{x.name}</button>)}
    </div>
  );
}

export default function GraphPage({ ctx, item }: { ctx: DeskContext; item: GraphItem }) {
  const g = item.graph;
  const [view, setView] = useState<View>(g ? 'diagram' : 'clip');
  const [pick, setPick] = useState<Pick>(null);
  const [trail, setTrail] = useState<Trail>([]);
  const [playing, setPlaying] = useState(item.form === 'dialogue' && !!g);
  const [layerKey, setLayerKey] = useState(item.controls?.layers[0]?.key ?? '');
  const [action, setAction] = useState<string | null>(null);
  // The reading column gives way when the drawing does not fit beside it; the owner's own choice wins.
  const [wide, setWide] = useState<boolean | null>(null);
  const [cramped, setCramped] = useState(false);
  const onCramped = useCallback(() => setCramped(true), []);
  const roomy = view === 'diagram' && !!g && !pick && !playing && (wide ?? cramped);

  const warn = useMemo(() => new Set(item.checks.filter((c) => c.tone === 'warn' && c.key !== 'ends').flatMap((c) => c.nodes)), [item.checks]);
  const been = useMemo(() => new Set(trail), [trail]);
  const titles = useMemo(() => new Map([[ctx.page.key, item.title], ...item.siblings.map((x) => [x.key, x.name] as const)]), [ctx.page.key, item]);
  const links = connections(ctx.dir, asRec(item), ctx.page.key);
  const untouched = item.steps.every((x) => x.state === 'missing');
  const layer = item.controls?.layers.find((l) => l.key === layerKey) ?? item.controls?.layers[0];

  const views: { key: View; name: string }[] = [
    ...(g ? [{ key: 'diagram' as const, name: FIRST[item.form] }] : []), ...(item.clip ? [{ key: 'clip' as const, name: 'The clip' }] : []), ...(g ? [{ key: 'text' as const, name: 'As text' }] : []),
  ];
  const widen = () => {
    setWide(!roomy);
    if (!roomy) { setPick(null); setPlaying(false); } else if (item.form === 'dialogue') setPlaying(true);
  };
  const bar = (
    <>
      {views.length > 1 ? <Tabs label="View" items={views} value={view} onChange={setView} /> : null}
      {g?.about ? <p className={s.about}>{RELATION[g.relation] ? <b>{RELATION[g.relation]}</b> : null}{g.about}</p> : <span className={s.about} />}
      {view === 'diagram' && g ? <button type="button" className={`${d.action} ${s.wide}`} aria-pressed={roomy} onClick={widen} title={roomy ? 'Bring the reading column back' : 'Give the diagram the whole width'}><Icon name="expand" size={14} /> Wide</button> : null}
    </>
  );

  const choose = (p: Pick) => { setPick(p); if (p) setPlaying(false); };
  let stage: ReactNode;
  if (item.controls && layer) {
    stage = (
      <>
        <div className={s.bar}>
          <Tabs label="Situation" items={item.controls.layers.map((l) => ({ key: l.key, name: l.name }))} value={layer.key} onChange={(k) => { setLayerKey(k); setAction(null); }} />
          <p className={s.about}>{layer.about}</p>
        </div>
        <ControlStage controls={item.controls} layer={layer} on={action} onPick={setAction} />
      </>
    );
  } else if (g && view === 'diagram') {
    stage = <Diagram doc={g} pick={pick} onPick={choose} warn={warn} now={playing ? standing(g, trail) : undefined} been={playing ? been : undefined} bar={bar} onCramped={onCramped} hold={cramped} />;
    if (item.form === 'clip' && item.clip) stage = <>{stage}<div className={s.under}><ClipStrip clip={item.clip} /></div></>;
  } else if (g && view === 'text') {
    stage = <><div className={s.bar}>{bar}</div><div className={s.stage}><AsText doc={g} /></div></>;
  } else if (item.clip) {
    stage = <>{views.length > 1 ? <div className={s.bar}>{bar}</div> : null}<ClipStage clip={item.clip} itemKey={ctx.page.key} titles={titles} onOpen={(k) => ctx.open('graph', k)} /></>;
  } else {
    stage = <div className={s.empty}><p><b>Nothing is drawn yet.</b></p><p>{item.checks[0]?.text}</p></div>;
  }

  const node = g && pick && 'node' in pick ? g.nodes.find((n) => n.id === pick.node) : undefined;
  const edge = g && pick && 'edge' in pick ? g.edges.find((e) => e.id === pick.edge) : undefined;
  const bound = layer?.bindings.filter((b) => b.action === action) ?? [];
  const showNode = g && view !== 'clip' ? (id: string) => { setView('diagram'); choose({ node: id }); } : undefined;

  const rest = (
    <>
      <Checks checks={item.checks} onShow={showNode} />
      {item.lesson?.outcomes?.length ? <Fold title="How each ending is reached, as the source writes it"><Facts facts={[{ label: 'Endings', items: item.lesson.outcomes.map((o) => `${o.name}: ${[o.when, o.effect].filter(Boolean).join('. ')}`) }]} /></Fold> : null}
      {item.lesson?.lines?.length ? <Facts facts={[{ label: 'What the coach says', items: item.lesson.lines.map((l) => `${l.name}: \u201C${l.text}\u201D`) }]} /> : null}
      {item.limits?.length ? <Facts facts={[{ label: 'Known gaps, from the source', items: item.limits }]} /> : null}
      {item.controls?.open?.length ? <Facts facts={[{ label: 'Free buttons', items: item.controls.open }]} /> : null}
      {untouched ? <Section title="Still to write" count={item.steps.length}><ToWrite steps={item.steps} /></Section> : null}
      {links.length ? <Section title="Connected"><LinksRow links={links} onOpen={ctx.open} /></Section> : null}
      {item.siblings.length && !item.clip ? (
        <Section title={`Other ${item.family.toLowerCase()} records`} count={item.siblings.length}>
          <div className={s.ways}>
            {item.siblings.map((x) => <button key={x.key} type="button" className={s.way} onClick={() => ctx.open('graph', x.key)}><b>{x.name}</b><span>{x.written ? `${x.written} ${x.written === 1 ? 'step' : 'steps'} written` : 'Nothing written yet'}</span></button>)}
          </div>
        </Section>
      ) : null}
    </>
  );

  let side: ReactNode;
  if (g && playing && view !== 'clip') side = <Player doc={g} trail={trail} onTrail={setTrail} />;
  else if (g && node && view !== 'clip') side = <><NodeReading doc={g} node={node} onPick={setPick} />{rest}</>;
  else if (g && edge && view !== 'clip') side = <><EdgeReading doc={g} edge={edge} onPick={setPick} />{rest}</>;
  else if (layer) {
    side = (
      <>
        {bound.length ? (
          <div className={s.facts}>
            <div className={s.lead}><div style={{ flex: 1 }}><p>{bound.map((b) => b.shown).join(', or ')}</p><h2>{bound[0].name}</h2></div><button type="button" className={d.action} onClick={() => setAction(null)}>Close</button></div>
            {bound.filter((b) => b.note).map((b, i) => <p key={i}>{plain(b.note ?? '')}.</p>)}
            {bound.some((b) => b.fixed) ? <p>The player cannot move it to another button here.</p> : null}
          </div>
        ) : null}
        <Section title={`${layer.name}: every action`} count={layer.bindings.length}><ControlList layer={layer} on={action} onPick={setAction} /></Section>
        {rest}
      </>
    );
  } else side = rest;

  return (
    <div className={s.page} data-testid="graph-page" data-form={item.form}>
      <RecordHead stamp={item.family} meta={[item.clip?.category, untouched ? 'Not started' : undefined]} title={item.title} intro={item.subtitle ?? item.purpose} figures={figuresOf(item)} dataRole="graph-head" />
      <div className={s.body} data-wide={roomy || undefined}>
        <div className={s.main}>
          {roomy ? <CheckStrip checks={item.checks} /> : null}
          {item.lesson ? <LessonBar lesson={item.lesson} /> : null}
          {stage}
        </div>
        <section className={s.side} aria-label="Reading">
          {item.form === 'dialogue' && g ? (
            <div className={s.bar}><Tabs label="Reading" items={[{ key: 'play', name: 'Play it' }, { key: 'read', name: 'Details' }]} value={playing ? 'play' : 'read'} onChange={(v) => { setPlaying(v === 'play'); if (v === 'play') setPick(null); }} /></div>
          ) : null}
          <ScrollBox label="More below">
            <div className={s.sideIn}>
              {untouched && item.form !== 'clip' ? <StateLine state="missing" label="Not started">{item.purpose}</StateLine> : null}
              {side === rest && g && view === 'diagram' ? <p className={s.hint}>Choose a {g.words.node}{g.edges.some((e) => e.label) ? ' or a rule' : ''} on the diagram to read it in full.</p> : null}
              {side}
            </div>
          </ScrollBox>
        </section>
      </div>
      {untouched ? null : <Dock steps={item.steps} />}
    </div>
  );
}
