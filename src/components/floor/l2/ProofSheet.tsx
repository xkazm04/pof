'use client';

/**
 * The Proof Sheet (owner pick `floorplan-l2` B/1; prototype `surface.js` `headline`, `pipeline`, `stageAsset`): a
 * production file read left to right. Characters: Lore, Concept, In game, Motion, Voice. Weapons, abilities, spells:
 * Stats, Concept, In game, Equipped, Attack, Impact. Each stage keeps its place even when the only thing to show is a
 * gap; its heading opens its evidence. Below: the tabs (`ProofTabs`).
 */
import { useMemo, useRef, useState } from 'react';
import type { FloorL2Item, MediaItem, Stage } from '@/lib/floor/types';
import { Icon } from '../media/Icon';
import type { ClipHandle } from '../media/ClipPlayer';
import { two } from '../media/format';
import type { DeskContext } from './L2Page';
import { recordTitle } from './L2Page';
import { Asset, MediaNotes, Player, Still, Voice } from './MediaView';
import { basis, cap, compact, isGif, pictures, stageName } from './media';
import { Mini, Note, StateFlag, arr, asRec, human, obj, plain, str } from './parts';
import { LoreBullets, Unavailable } from './StageBits';
import { numbers } from './stats';
import ProofTabs, { detailStats, reactionsBody, type FrameBus } from './ProofTabs';
import s from './ProofSheet.module.css';
import d from './L2Page.module.css';

type Arms = Extract<FloorL2Item, { kind: 'character' | 'weapon' | 'ability' | 'spell' }>;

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
  const n = obj(r.reactions)?.uniqueReactions;
  const name = recordTitle(ctx.page);
  const what = h ? str(h.type) ?? item.kind : item.kind;
  const desc = h ? str(h.role) : str(st.doc) ?? str(st.description) ?? str(arr(r.mechanics)[0]) ?? str(r.note) ?? str(r.statsSource);
  const extra = (h ? [h.faction, h.area] : [r.subtype, r.tier, r.rarity, r.element, r.spellKind, st.kind, st.damage_type]).map((x) => str(x)).filter(Boolean);
  const acts = arr(h?.acts).map((a) => str(a)).filter((a): a is string => !!a);
  const files = item.pipeline.flatMap((t) => t.media ?? []);
  const clips = files.filter(isGif).length;
  const takes = files.filter((m) => m.type === 'audio').length;
  const sheet = obj(r.sheet);
  const hp = obj(sheet?.stats)?.hp;
  const abilities = arr(sheet?.abilities).length;
  return (
    <header className={s.title} data-role="l2-proof-title">
      <div className={s.identity}>
        <div className={s.eyeline}><span className={s.stamp}>{what}</span> {extra.join(' · ')}</div>
        <h1 className={name.length > 27 ? s.smalltitle : undefined}>{name}</h1>
      </div>
      <div className={s.intro}>
        {desc ? <p>{plain(desc)}</p> : null}
        {acts.length ? (
          <div className={s.actrefs}>
            {acts.map((a) => <button key={a} type="button" onClick={() => ctx.open('questmap', `act:${a}`)}>{human(a).replace(/^Act(\d)/, 'Act $1').replace('Clockout', 'Clock-Out')}</button>)}
          </div>
        ) : null}
      </div>
      <div className={s.indexStats}>
        {h ? (acts.length ? <Mini value={acts.length} label={acts.length === 1 ? 'Act' : 'Acts'} /> : h.type === 'boss' && hp !== undefined ? <Mini value={String(hp)} label="HP" /> : null)
          : n !== undefined && n !== null ? <Mini value={String(n)} label="Drawn reactions" /> : null}
        {clips ? <Mini value={clips} label={clips === 1 ? 'Clip' : 'Clips'} /> : null}
        {takes ? <Mini value={takes} label={takes === 1 ? 'Take' : 'Takes'} /> : null}
        {abilities ? <Mini value={abilities} label="Abilities" /> : null}
      </div>
    </header>
  );
}

interface StageProps {
  ctx: DeskContext; item: Arms; t: Stage; i: number; shot: number;
  setShot: (n: number) => void; handle: (h: ClipHandle | null) => void; bus: FrameBus; onStats: () => void;
}

function StageArt({ ctx, item, t, shot, setShot, handle, bus, onStats }: StageProps) {
  const ms = pictures(t);
  const m: MediaItem | undefined = ms[shot];
  if (!m) {
    if (t.key === 'stats') {
      const pairs = numbers(asRec(item), 7);
      if (!pairs.length) return <><Note>No values supplied.</Note><Note>{t.note}</Note></>;
      return (
        <div className={s.statSpine}>
          {pairs.map(([k, v]) => <div key={k}><small>{human(k)}</small><strong>{String(v)}</strong></div>)}
          <button type="button" className={d.textBtn} onClick={onStats}>All stats <Icon name="open" /></button>
        </div>
      );
    }
    if (t.key === 'lore') return <div className={s.loreStack}><LoreBullets t={t} /></div>;
    return <Unavailable t={t} />;
  }
  const pager = ms.length > 1 ? (
    <div className={s.thumbLine}>
      {ms.map((a, j) => (
        <button key={a.path} type="button" aria-pressed={j === shot} onClick={() => setShot(j)} title={plain(a.label)} aria-label={plain(a.label)}>
          {a.type === 'audio' ? (a.temp ? 'TEMP' : 'Cast') : <Still ctx={ctx} m={a} frame={0} />}
        </button>
      ))}
    </div>
  ) : null;
  if (m.type === 'audio') return <>{pager}<Voice key={m.path} ctx={ctx} m={m} /></>;
  const motion = isGif(m);
  return (
    <div className={[s.artStack, motion ? s.animated : ''].join(' ')}>
      {motion
        ? <Player key={m.path} ctx={ctx} m={m} compact handle={handle} onFrame={(f) => bus.set(m.path, f)} dataRole={t.key === 'attack' ? 'l2-motion-player' : undefined} />
        : <Asset ctx={ctx} m={m} credit={false} group={t.scope === 'group'} />}
      {pager}
      <div className={s.legend}><b>{basis(m, { group: t.scope === 'group' })}</b><span>{plain(cap(compact(m.label)))}</span></div>
    </div>
  );
}

function inspect(ctx: DeskContext, item: Arms, t: Stage) {
  const ms = t.media ?? [];
  ctx.dialog(`${recordTitle(ctx.page)} / ${t.label}`, (
    <>
      <StateFlag state={t.state} />
      {t.key === 'lore' ? <LoreBullets t={t} /> : t.key === 'stats' ? detailStats(asRec(item)) : ms.length ? <Note>{t.note}</Note> : <Unavailable t={t} />}
      {ms.map((m) => (
        <section key={m.path} className={s.ePage}>
          {m.type === 'audio' ? <Voice ctx={ctx} m={m} /> : <div className={s.inlineFilm}><Player ctx={ctx} m={m} /></div>}
          <MediaNotes m={m} />
        </section>
      ))}
      {t.key === 'impact' ? reactionsBody(asRec(item)) : null}
      <Note>{t.source}</Note>
    </>
  ));
}

export default function ProofSheet({ ctx, item }: { ctx: DeskContext; item: Arms }) {
  const [shots, setShots] = useState<Record<string, number>>({});
  const [tab, setTab] = useState<string | null>(null);
  const handles = useRef<Record<string, ClipHandle | null>>({});
  const freeze = useRef<{ stage: string; frame: number } | null>(null);
  const below = useRef<HTMLElement>(null);
  const bus = useMemo(() => createBus(), []);
  const isChar = item.kind === 'character';
  const sparse = !item.pipeline.some((t) => t.media?.length);

  /** Frame sheet -> stage: show that clip in its stage and freeze on the frame. */
  function freezeOn(stage: string, clip: number, frame: number) {
    const h = handles.current[stage];
    if ((shots[stage] ?? 0) === clip && h) { h.show(frame); return; }
    freeze.current = { stage, frame };
    setShots((x) => ({ ...x, [stage]: clip }));
  }
  const handleFor = (key: string) => (h: ClipHandle | null) => {
    handles.current[key] = h;
    if (h && freeze.current?.stage === key) { h.show(freeze.current.frame); freeze.current = null; }
  };
  const statsTab = () => { setTab('stats'); below.current?.scrollIntoView({ block: 'start' }); };

  return (
    <div className={s.spread}>
      <Headline ctx={ctx} item={item} />
      <div className={s.roll}>
        <div className={[s.sheetRow, isChar ? s.castRow : s.kitRow, sparse ? s.sparse : ''].join(' ')}>
          {item.pipeline.map((t, i) => {
            const n = pictures(t).length;
            const shot = Math.min(shots[t.key] ?? 0, Math.max(0, n - 1));
            const vacant = !t.media?.length && t.key !== 'lore' && t.key !== 'stats';
            return (
              <article key={t.key} className={[s.stage, vacant ? s.vacancy : ''].join(' ')} data-slot={t.key} data-role={t.key === 'impact' ? 'l2-impact-stage' : 'l2-pipeline-stage'} data-step={t.key}>
                <button type="button" className={s.bandHead} onClick={() => inspect(ctx, item, t)} aria-label={`Inspect ${stageName(t, item.kind)}`} data-role="l2-stage-head">
                  <span>{two(i + 1)}</span><b>{stageName(t, item.kind)}</b><Icon name="right" size={15} />
                </button>
                <div className={s.stageState}>
                  <StateFlag state={t.state} />
                  {t.scope === 'group' ? <span className={s.scope} title={t.stateNote ?? ''}>group sheet</span> : null}
                  {t.media?.length ? <span>{two(shot + 1)}/{two(n)}</span> : null}
                </div>
                <div className={s.stageArt}>
                  <StageArt
                    ctx={ctx} item={item} t={t} i={i} shot={shot} bus={bus} onStats={statsTab}
                    setShot={(v) => setShots((x) => ({ ...x, [t.key]: v }))} handle={handleFor(t.key)}
                  />
                </div>
              </article>
            );
          })}
        </div>
      </div>
      <section className={s.below} ref={below}>
        <ProofTabs ctx={ctx} item={item} tab={tab} setTab={setTab} bus={bus} freezeOn={freezeOn} />
      </section>
    </div>
  );
}

