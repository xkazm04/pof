'use client';

/**
 * The Proof Sheet (owner pick `floorplan-l2` B/1; prototype `surface.js` `headline`, `pipeline`, `stageAsset`): a
 * production file read left to right. Characters: Lore, Concept, In game, Motion, Voice. Weapons, abilities, spells:
 * Stats, Concept, In game, Equipped, Attack, Impact. Each stage keeps its place even when the only thing to show is a
 * gap, but a gap takes a narrow column and a wide picture a wide one (`facets.ts` `weightOf`); a stage's heading opens
 * its evidence. Below: the tabs (`ProofTabs`). A record without any media is drawn by `ProofLedger` instead.
 */
import { useMemo, useRef, useState } from 'react';
import type { ClipHandle } from '../media/ClipPlayer';
import type { DeskContext } from './L2Page';
import { recordTitle } from './recordTitle';
import { findEntry } from './directory';
import { weightOf } from './facets';
import { stagesStatus, stepsOf, stepsStatus } from './recordStatus';
import { isGif, pictures } from './media';
import { RecordHead, arr, asRec, human, obj, str, type StatItem } from './parts';
import ProofLedger from './ProofLedger';
import ProofStage, { type Arms } from './ProofStage';
import ProofTabs, { type FrameBus } from './ProofTabs';
import s from './ProofSheet.module.css';
import { OnCombatLab } from '../combat/OnCombatLab';
import d from './L2Page.module.css';

function createBus(): FrameBus {
  const at = new Map<string, number>();
  const subs = new Set<() => void>();
  return {
    get: (path) => at.get(path) ?? -1,
    set: (path, i) => { if (at.get(path) !== i) { at.set(path, i); subs.forEach((f) => f()); } },
    subscribe: (f) => { subs.add(f); return () => { subs.delete(f); }; },
  };
}

function Headline({ ctx, item }: { ctx: DeskContext; item: Arms }) {
  const r = asRec(item);
  const h = obj(r.header);
  const st = obj(r.stats) ?? {};
  const reactions = obj(r.reactions)?.uniqueReactions;
  const sheet = obj(r.sheet);
  const hp = obj(sheet?.stats)?.hp;
  const role = str(h?.role);
  const intro = h ? (role && /^[A-Za-z]+$/.test(role) ? human(role) : role) : str(r.about) ?? str(r.note);
  const meta = (h ? [h.faction, h.area, h.archetype] : [r.subtype, r.tier, r.rarity, r.element, r.spellKind, st.kind, st.damage_type])
    .map((x) => str(x)).filter((x): x is string => !!x).map((x) => human(x));
  const acts = arr(h?.acts).map((a) => str(a)).filter((a): a is string => !!a);
  const steps = stepsOf(r.steps);
  const status = steps.length ? stepsStatus(steps) : stagesStatus(item.pipeline, item.kind);
  const files = item.pipeline.flatMap((t) => pictures(t));
  const clips = files.filter((m) => isGif(m) || m.type === 'video').length, models = files.filter((m) => m.type === 'model').length;
  const takes = files.filter((m) => m.type === 'audio').length;
  const abilities = arr(sheet?.abilities).length;
  const figures: StatItem[] = [];
  if (h?.type === 'boss' && hp !== undefined && hp !== null) figures.push({ label: 'Health', value: String(hp) });
  if (reactions !== undefined && reactions !== null) figures.push({ label: 'Drawn reactions', value: String(reactions) });
  if (clips) figures.push({ label: clips === 1 ? 'Clip' : 'Clips', value: clips });
  if (models) figures.push({ label: models === 1 ? '3D model' : '3D models', value: models });
  if (takes) figures.push({ label: takes === 1 ? 'Voice take' : 'Voice takes', value: takes });
  if (abilities) figures.push({ label: abilities === 1 ? 'Ability' : 'Abilities', value: abilities });
  return (
    <RecordHead stamp={human(str(h?.type) ?? item.kind)} meta={[...new Set(meta)]} title={recordTitle(ctx.page)} intro={intro} status={status} figures={figures} dataRole="l2-proof-title">
      {acts.length ? (
        <div className={s.actrefs}>
          {acts.map((a) => <button key={a} type="button" onClick={() => ctx.open('questmap', `act:${a}`)}>{findEntry(ctx.dir, 'questmap', `act:${a}`)?.name ?? human(a).replace(/^Act(\d)/, 'Act $1')}</button>)}
        </div>
      ) : null}
      {item.kind === 'weapon' || item.kind === 'ability' ? <OnCombatLab source={ctx.source} gameId={ctx.gameId} page={{ kind: item.kind, key: ctx.page.key }} className={d.textBtn} /> : null}
    </RecordHead>
  );
}

/** The open tab, by kind: a habit of the person looking, so it survives a step to the next record (as an asset's ground does). */
const lastTab = new Map<string, string>();

export default function ProofSheet({ ctx, item }: { ctx: DeskContext; item: Arms }) {
  const [shots, setShots] = useState<Record<string, number>>({});
  const [tab, openTab] = useState<string | null>(() => lastTab.get(item.kind) ?? null);
  const setTab = (t: string) => { lastTab.set(item.kind, t); openTab(t); };
  const handles = useRef<Record<string, ClipHandle | null>>({});
  const freeze = useRef<{ stage: string; frame: number } | null>(null);
  const below = useRef<HTMLElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const bus = useMemo(() => createBus(), []);
  const columns = useMemo(() => item.pipeline.map((t) => `minmax(${t.key === 'stats' || pictures(t).some(isGif) ? 176 : 146}px, ${weightOf(t).toFixed(2)}fr)`).join(' '), [item]);

  if (!item.pipeline.some((t) => t.media?.length)) {
    return <div className={s.spread}><Headline ctx={ctx} item={item} /><ProofLedger ctx={ctx} item={item} /></div>;
  }

  /** Frame sheet -> stage: show that clip in its stage and freeze on the frame. */
  function freezeOn(stage: string, clip: number, frame: number) {
    const h = handles.current[stage];
    if ((shots[stage] ?? 0) === clip && h) { h.show(frame); return; }
    freeze.current = { stage, frame };
    setShots((x) => ({ ...x, [stage]: clip }));
  }
  /** Only the sheet itself scrolls: `scrollIntoView` would also push the frame around it out of place under a short tab. */
  function showBelow() {
    const [box, el] = [sheet.current, below.current];
    if (box && el) box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top;
  }
  const handleFor = (key: string) => (h: ClipHandle | null) => {
    handles.current[key] = h;
    if (h && freeze.current?.stage === key) { h.show(freeze.current.frame); freeze.current = null; }
  };

  return (
    <div className={s.spread} ref={sheet}>
      <Headline ctx={ctx} item={item} />
      <div className={s.roll}>
        <div className={[s.sheetRow, s.proofRow].join(' ')} data-short={(item.pipeline.find((t) => t.key === 'lore')?.bullets ?? []).reduce((n, b) => n + b.text.length + 40, 0) < 620 || undefined} style={{ gridTemplateColumns: columns }}>
          {item.pipeline.map((t, i) => (
            <ProofStage
              key={t.key} ctx={ctx} item={item} t={t} i={i} bus={bus}
              shot={Math.min(shots[t.key] ?? 0, Math.max(0, pictures(t).length - 1))}
              setShot={(v) => setShots((x) => ({ ...x, [t.key]: v }))} handle={handleFor(t.key)}
              onStats={() => { setTab('stats'); showBelow(); }}
            />
          ))}
        </div>
      </div>
      <section className={s.below} ref={below}>
        <ProofTabs ctx={ctx} item={item} tab={tab} setTab={setTab} bus={bus} freezeOn={freezeOn} />
      </section>
    </div>
  );
}
