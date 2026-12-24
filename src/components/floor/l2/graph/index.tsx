'use client';

/**
 * L2 surface for the `graph` kind: a state graph, screen flow, dialogue tree, story arc, tutorial or input scheme. The
 * diagram (or the clip, or the drawn pad) is the page; a reading column says what the checks found and shows whatever
 * is chosen, with the production steps under it. The heading says the state and the next step first. What is chosen (a
 * box, a rule, a check) is in the address, so it survives a reload and goes along with a thought.
 */
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { GraphItem } from '@/lib/floor/model/l2/graph';
import { Tooltip } from '@/components/ui/Tooltip';
import { partIn, partsOfPage, partValue } from '@/lib/floor/parts';
import { thoughtMemory, useCanHand } from '../../thoughts/thoughtMemory';
import type { DeskContext } from '../L2Page';
import { connections } from '../connections';
import { LinksUnread } from '../LinksUnread';
import { Icon } from '../../media/Icon';
import { Fold, LinksRow, RecordHead, ScrollBox, Section, asRec, plain, type StatItem } from '../parts';
import Production from '../Production';
import { stepsStatus } from '../recordStatus';
import { usePart } from '../usePart';
import { ClipStage, ClipStrip, LessonBar } from './Clip';
import { ControlList, ControlStage } from './Controls';
import Diagram, { type Marks, type Pick } from './Diagram';
import Player, { standing, type Trail } from './Player';
import { AsText, CheckStrip, Checks, EdgeReading, Facts, MarkKey, NodeReading, type Marking } from './Reading';
import s from './graph.module.css';
import d from '../L2Page.module.css';

type View = 'diagram' | 'text' | 'clip';
const FIRST: Readonly<Record<GraphItem['form'], string>> = { states: 'States', screens: 'Screens', dialogue: 'Conversation', story: 'Story', tutorial: 'Steps', controls: 'Controls', clip: 'Where it plays' };
const RELATION = { own: '', shared: 'Shared.', exemplar: 'Stand-in.' } as const;

function figuresOf(item: GraphItem): StatItem[] {
  const g = item.graph; const c = item.clip; const k = item.controls;
  if (k) return [{ label: 'Actions', value: new Set(k.layers.flatMap((l) => l.bindings.map((b) => b.action))).size }, { label: 'Situations', value: k.layers.length }, { label: 'Clashes', value: k.conflicts.length }];
  // A talk written without its speakers or choices marked is counted as it is drawn, never as 0 lines.
  const lines = g?.nodes.filter((n) => n.speaker).length; const answers = g?.edges.filter((e) => e.kind === 'choice').length;
  if (g && item.form === 'dialogue') return [lines ? { label: 'Lines', value: lines } : { label: 'Lines and outcomes', value: g.nodes.length }, answers ? { label: 'Answers', value: answers } : { label: 'Branches', value: g.edges.length }, { label: 'Endings', value: g.nodes.filter((n) => n.role === 'end').length }];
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
  const parts = useMemo(() => partsOfPage(item), [item]);
  const [chosen, setChosen] = usePart();
  const part = partIn(parts, chosen);
  const pick = useMemo<Pick>(() => (part?.type === 'node' ? { node: part.id } : part?.edge ? { edge: part.edge } : null), [part]);
  const setPick = useCallback((p: Pick) => {
    const to = p && parts.find((x) => ('node' in p ? x.type === 'node' && x.id === p.node : x.edge === p.edge));
    setChosen(to ? partValue(to) : null);
  }, [parts, setChosen]);
  const check = part?.type === 'check' ? part.id : undefined;
  const [trail, setTrail] = useState<Trail>([]);
  // A link that names a part opens on it, not on the play-through.
  const [playing, setPlaying] = useState(item.form === 'dialogue' && !!g && !chosen);
  const [layerKey, setLayerKey] = useState(item.controls?.layers[0]?.key ?? '');
  const [action, setAction] = useState<string | null>(null);
  // The reading column gives way when the drawing does not fit beside it; the owner's own choice wins.
  const [wide, setWide] = useState<boolean | null>(null);
  const [cramped, setCramped] = useState(false);
  const onCramped = useCallback(() => setCramped(true), []);
  // A conversation is read line by line, so there only the owner widens it: "Details" must never close the column.
  const roomy = view === 'diagram' && !!g && !pick && !playing && (wide ?? (cramped && item.form !== 'dialogue'));
  const [marked, setMarked] = useState<string | null>(null);
  const marks: Marks | undefined = useMemo(() => { const c = item.checks.find((x) => x.key === marked); return c?.marks && new Map(c.marks.map((m) => [m.edge, m])); }, [item.checks, marked]);
  const marking: Marking | undefined = g ? { on: marked, toggle: (key) => { setMarked(marked === key ? null : key); if (view === 'clip') setView('diagram'); } } : undefined;
  const canHand = useCanHand(ctx.gameId);
  const tell = canHand ? (key: string) => { setChosen(partValue({ type: 'check', id: key })); thoughtMemory.tell(ctx.gameId); } : undefined;

  const warn = useMemo(() => new Set(item.checks.filter((c) => c.tone === 'warn' && c.key !== 'ends').flatMap((c) => c.nodes)), [item.checks]);
  const been = useMemo(() => new Set(trail), [trail]);
  const links = connections(ctx.dir, asRec(item), ctx.page.key);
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
      {marks && view !== 'clip' ? <MarkKey marks={marks} /> : g?.about ? <p className={s.about}>{RELATION[g.relation] ? <b>{RELATION[g.relation]}</b> : null}{g.about}</p> : <span className={s.about} />}
      {view === 'diagram' && g ? <Tooltip content={roomy ? 'Bring back the column with the checks and the production steps' : 'Give the diagram the whole width'} multiline><button type="button" className={`${d.action} ${s.wide}`} aria-pressed={roomy} onClick={widen}><Icon name="expand" size={14} /> Wide</button></Tooltip> : null}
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
    stage = <Diagram doc={g} pick={pick} onPick={choose} chosenElsewhere={!!check} warn={warn} marks={marks} now={playing ? standing(g, trail) : undefined} been={playing ? been : undefined} bar={bar} onCramped={onCramped} hold={cramped} />;
    if (item.form === 'clip' && item.clip) stage = <>{stage}<div className={s.under}><ClipStrip clip={item.clip} /></div></>;
  } else if (g && view === 'text') {
    stage = <><div className={s.bar}>{bar}</div><div className={s.stage}><AsText doc={g} marks={marks} /></div></>;
  } else if (item.clip) {
    stage = <>{views.length > 1 ? <div className={s.bar}>{bar}</div> : null}<ClipStage clip={item.clip} itemKey={ctx.page.key} onOpen={(k) => ctx.open('graph', k)} /></>;
  } else {
    stage = <div className={s.empty}><p><b>Nothing is drawn yet.</b></p><p>{item.checks[0]?.text}</p></div>;
  }

  /** A node or a rule whose text was put in plainer words says so and opens the original. */
  const own = pick ? (item.asWritten ?? []).filter((x) => x.at === ('node' in pick ? pick.node : pick.edge)) : [];
  const original = own.length ? <p><button type="button" className={s.more} onClick={() => ctx.dialog('Sources \u00b7 word for word', <dl className={s.words}>{own.map((x, i) => <div key={i}><dt>{x.of}</dt><dd>{x.text}</dd></div>)}</dl>)}>Read it as the source writes it</button></p> : null;
  const node = g && pick && 'node' in pick ? g.nodes.find((n) => n.id === pick.node) : undefined;
  const edge = g && pick && 'edge' in pick ? g.edges.find((e) => e.id === pick.edge) : undefined;
  // The address names a part the record does not have now.
  const lost = chosen && !part ? chosen.split(':')[0] : null;
  const bound = layer?.bindings.filter((b) => b.action === action) ?? [];
  const showNode = g && view !== 'clip' ? (id: string) => { setView('diagram'); choose({ node: id }); } : undefined;

  const rest = (
    <>
      <Checks checks={item.checks} onShow={showNode} marking={marking} at={pick && 'node' in pick ? pick.node : undefined} chosen={check} onTell={tell} />
      {item.lesson?.outcomes?.length ? <Fold title="How each ending is reached"><Facts facts={[{ label: 'Endings', items: item.lesson.outcomes.map((o) => `${o.name}: ${[o.when, o.effect].filter(Boolean).join('. ')}`) }]} /></Fold> : null}
      {item.lesson?.lines?.length ? <Facts facts={[{ label: 'What the coach says', items: item.lesson.lines.map((l) => `${l.name}: \u201C${l.text}\u201D`) }]} /> : null}
      {item.limits?.length ? <Facts facts={[{ label: 'Known gaps, from the source', items: item.limits }]} /> : null}
      {item.controls?.open?.length ? <Facts facts={[{ label: 'Free buttons', items: item.controls.open }]} /> : null}
      <Production steps={item.steps} />
      {links.length ? <Section title="Connected"><LinksRow links={links} onOpen={ctx.open} /></Section> : null}
      <LinksUnread dir={ctx.dir} />
    </>
  );

  // `rest` keeps its place whatever is read above it, so a button pressed in it keeps the keyboard.
  const read = !g || view === 'clip' ? null : node ? <NodeReading doc={g} node={node} onPick={setPick} /> : edge ? <EdgeReading doc={g} edge={edge} onPick={setPick} /> : null;
  let side: ReactNode;
  if (g && playing && view !== 'clip') side = <Player doc={g} trail={trail} onTrail={setTrail} />;
  else if (g) side = <>{read}{read ? original : null}{rest}</>;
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
  const gone = lost ? <p className={s.hint} role="status">The {lost === 'node' && g ? g.words.node : lost} this link names is not in this record now.</p> : null;
  const hint = !!g && !playing && !read && view === 'diagram';

  return (
    <div className={s.page} data-testid="graph-page" data-form={item.form}>
      <RecordHead stamp={item.family} meta={[item.clip?.category]} title={item.title} intro={item.subtitle ?? item.purpose} status={stepsStatus(item.steps)} figures={figuresOf(item)} dataRole="graph-head" />
      <div className={s.body} data-wide={roomy || undefined}>
        <div className={s.main}>
          {roomy ? gone : null}
          {roomy ? <CheckStrip checks={item.checks} marking={marking} chosen={check} onTell={tell} /> : null}
          {item.lesson ? <LessonBar lesson={item.lesson} /> : null}
          {stage}
        </div>
        <section className={s.side} aria-label="Reading">
          {item.form === 'dialogue' && g ? (
            <div className={s.bar}><Tabs label="Reading" items={[{ key: 'play', name: 'Play it' }, { key: 'read', name: 'Details' }]} value={playing ? 'play' : 'read'} onChange={(v) => { setPlaying(v === 'play'); setWide(false); if (v === 'play') setPick(null); }} /></div>
          ) : null}
          <ScrollBox name={playing ? 'the conversation' : 'checks and production'}>
            <div className={s.sideIn}>
              {roomy ? null : gone}
              {hint && g ? <p className={s.hint}>Choose a {g.words.node}{g.edges.some((e) => e.label) ? ' or a rule' : ''} on the diagram to read it in full.</p> : null}
              {side}
            </div>
          </ScrollBox>
        </section>
      </div>
    </div>
  );
}
