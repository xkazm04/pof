'use client';

/**
 * The tabs below the Proof Sheet (prototype `surface.js` `tabs`, `frameTable`; `detail.js` `combat`, `detailStats`,
 * `reactions`): Combat sheet, Connected, Stats & mechanics, Reactions (with the unique-reactions
 * count), Frame sheet (every frame of every clip, its own timing; a click freezes the stage on that pose), Evidence.
 */
import { useSyncExternalStore, type ReactNode } from 'react';
import type { JsonValue, MediaItem, Stage } from '@/lib/floor/types';
import { Tooltip } from '@/components/ui/Tooltip';
import { Icon } from '../media/Icon';
import { two } from '../media/format';
import type { DeskContext } from './L2Page';
import { connections } from './connections';
import { checklistOf } from './facets';
import { Player, Still, magnify } from './MediaView';
import { basis, cap, clipFacts, compact, isGif, pictures, stageName } from './media';
import { Chips, Disagree, Fields, Fold, Heading, LinksRow, Note, StatStrip, StateFlag, arr, asRec, human, obj, plain, sourceWords, str } from './parts';
import { RATED, classOf, numbers, partNumbers, ratingsOf, type Rec } from './stats';
import { StageText, gapReason } from './StageBits';
import s from './ProofSheet.module.css';
import d from './L2Page.module.css';

export interface FrameBus {
  get(path: string): number;
  set(path: string, i: number): void;
  subscribe(f: () => void): () => void;
}

export function Metrics({ rec }: { rec: Rec }) {
  const rated = ratingsOf(rec);
  return (
    <>
      <StatStrip items={numbers(rec)} />
      {rated.length ? <><Heading>{RATED}</Heading><StatStrip items={rated} /></> : null}
      {partNumbers(rec).map((x) => <div key={x.title}><Heading>{x.title}</Heading><StatStrip items={x.items} /></div>)}
    </>
  );
}

export function detailStats(r: Rec): ReactNode {
  const st = obj(r.stats);
  const classes = classOf(r);
  const given = !!st && Object.keys(st).length > 0;
  const shown = numbers(r).length + ratingsOf(r).length + partNumbers(r).length > 0;
  return (
    <>
      <Disagree items={arr(r.conflicts).flatMap((x) => str(x) ?? [])} />
      {shown ? <Metrics rec={r} /> : <Note>{given ? 'Its values have no name in plain words yet. They are listed under Sources.' : 'No values recorded.'}</Note>}
      <Note>{sourceWords(str(r.statsSource)) ?? null}</Note>
      {classes.length ? <><Heading>Classification</Heading><StatStrip items={classes} /></> : null}
      {str(r.about) && str(r.note) ? <Note>{`Production note: ${str(r.note)}`}</Note> : null}
    </>
  );
}

export function reactionsBody(r: Rec): ReactNode {
  const x = obj(r.reactions);
  if (!x) return null;
  const sig = obj(x.signatureKill);
  const n = x.uniqueReactions;
  return (
    <>
      {n === undefined || n === null ? <Note>{str(x.note) ?? 'Reaction count unknown'}</Note>
        : <><div className={s.reactionCount}><b>{String(n)}</b> unique drawn reactions</div><Note>{str(x.uniqueReactionsRule) ?? null}</Note></>}
      {sig ? <><Heading>{`Signature · ${human(str(sig.id) ?? '')}`}</Heading><Note>{str(sig.doc) ?? null}</Note><Fields value={sig} skip={['id', 'doc']} /></> : null}
      <Fields value={x} skip={['uniqueReactions', 'uniqueReactionsRule', 'signatureKill', 'note', 'drawnDeathGrids', 'drawnHitSheets']} />
      {(['drawnDeathGrids', 'drawnHitSheets'] as const).map((k) => arr(x[k]).length ? <Fold key={k} title={`${human(k)} · ${arr(x[k]).length}`}><Fields value={x[k]} /></Fold> : null)}
    </>
  );
}

/** A value with its unit, or a dash: a unit never stands alone. */
const stated = (v: JsonValue | undefined, unit = ''): string => { const t = str(v); return t === undefined ? '\u2013' : `${t}${unit}`; };

function Unit({ t }: { t: Rec }) {
  const ab = arr(t.abilities).map(obj).filter((a): a is Rec => !!a);
  const timed = ab.some((a) => a.tell_s !== undefined && a.damage !== undefined);
  const phases = arr(t.phases).map(obj).filter((p): p is Rec => !!p);
  const tells = t.tells;
  return (
    <>
      {str(t.id) ? <Heading>{[human(str(t.id) ?? ''), str(t.body), str(t.tier) ? `Tier ${str(t.tier)}` : undefined].filter(Boolean).join(' · ')}</Heading> : null}
      <Metrics rec={{ sheet: t }} />
      <Note>{sourceWords(str(t.statsSource)) ?? null}</Note>
      {phases.length ? <><Heading>Phases</Heading><div className={s.phases}>{phases.map((p, i) => <div key={i}><b>{human(str(p.id) ?? '')}{typeof p.hp_below === 'number' ? ` · below ${Math.round(p.hp_below * 100)}% health` : ''}</b><Note>{str(p.doc) ?? null}</Note></div>)}</div></> : null}
      {ab.length ? <><Heading>{`Abilities · ${ab.length}`}</Heading>{timed ? (
        <div className={s.attackTable}>
          <div><b>Move</b><span>Damage</span><span>Warning</span><span>Can hit</span><span>Range</span><span>Cooldown</span></div>
          {ab.map((x, i) => (
            <details key={i}>
              <summary><b>{human(str(x.id) ?? '')}</b><span>{stated(x.damage)}</span><span>{stated(x.tell_s, 's')}</span><span>{stated(x.active_s, 's')}</span><span>{stated(x.range_m, 'm')}</span><span>{stated(x.cooldown_s, 's')}</span></summary>
              <Note>{str(x.doc) ?? null}</Note>
            </details>
          ))}
        </div>
      ) : ab.every((a) => Object.keys(a).length === 1) ? <Chips items={ab.map((a) => human(str(a.id) ?? str(a.name) ?? ''))} /> : <Fields value={t.abilities} />}</> : null}
      {arr(t.mechanics).length ? <><Heading>Mechanics</Heading><Fields value={t.mechanics} /></> : null}
      {tells !== undefined && (!Array.isArray(tells) || tells.length) ? <><Heading>Warnings</Heading><Fields value={tells} /></> : null}
      <Fields value={t} skip={['id', 'tier', 'body', 'stats', 'statsSource', 'statsNotes', 'ratings', 'ratingsSource', 'resistanceNotes', 'kind', 'phases', 'abilities', 'mechanics', 'tells', 'source', 'register']} />
      {t.register !== undefined ? <Fold title="Production register"><Fields value={t.register} /></Fold> : null}
    </>
  );
}

function combat(r: Rec): ReactNode {
  const sh = obj(r.sheet);
  if (!sh) return <Note>{str(r.sheetNote) ?? null}</Note>;
  const units = arr(sh.units).map(obj).filter((u): u is Rec => !!u);
  return <>{units.length ? units.map((u, i) => <Unit key={i} t={u} />) : <Unit t={sh} />}<Note>{sourceWords(str(sh.source)) ?? null}</Note><Note>{str(r.sheetNote) ?? null}</Note></>;
}

function Cell({ bus, path, i, children, onClick }: { bus: FrameBus; path: string; i: number; children: ReactNode; onClick: () => void }) {
  const here = useSyncExternalStore(bus.subscribe, () => bus.get(path) === i, () => false);
  return <Tooltip content={`Pause on frame ${i + 1}`}><button type="button" className={here ? s.here : undefined} onClick={onClick}>{children}</button></Tooltip>;
}

function FrameSheet({ ctx, item, bus, freezeOn }: { ctx: DeskContext; item: { pipeline: Stage[] }; bus: FrameBus; freezeOn: (stage: string, clip: number, frame: number) => void }) {
  const stages = item.pipeline.filter((t) => t.media?.some(isGif));
  return (
    <div className={s.frameStack}>
      {stages.flatMap((t) => (t.media ?? []).filter(isGif).map((m: MediaItem) => {
        const f = clipFacts(m, ctx.facts);
        const count = f.frameMs?.length ?? (typeof m.frames === 'number' ? m.frames : 0);
        const clip = pictures(t).indexOf(m);
        return (
          <article key={m.path} className={s.frameStrip} data-role="l2-frame-strip">
            <div>
              <b>{plain(cap(compact(m.label)))}</b>
              <button type="button" className={d.textBtn} onClick={() => magnify(ctx, m)}>Inspect clip <Icon name="expand" size={14} /></button>
              <small>{basis(m)}</small>
            </div>
            <div className={s.cells}>
              {count ? Array.from({ length: count }, (_, i) => (
                <Cell key={i} bus={bus} path={m.path} i={i} onClick={() => freezeOn(t.key, Math.max(0, clip), i)}>
                  {f.strip ? <Still ctx={ctx} m={m} frame={i} /> : <span className={s.noFrame} aria-hidden="true" />}
                  <span><b>{two(i + 1)}</b>{f.frameMs ? `${f.frameMs[i]} ms` : ''}</span>
                </Cell>
              )) : <Note>No frame list recorded for this clip at ingest.</Note>}
            </div>
          </article>
        );
      }))}
    </div>
  );
}

/** Every stage with its state, the reason in words and the files it rests on. */
function Evidence({ ctx, stages, kind }: { ctx: DeskContext; stages: Stage[]; kind: string }) {
  return (
    <div className={s.evidence}>
      {stages.map((t) => {
        const ms = pictures(t);
        const checks = checklistOf(t);
        return (
          <div key={t.key}>
            <b>{stageName(t, kind)}</b>
            <StateFlag state={t.state} />
            <div>
              {checks.length ? <StageText t={t} notes ctx={ctx} /> : <p>{t.key === 'lore' && t.bullets?.length ? plain(t.note ?? 'Written, quoted with its sources.') : t.key === 'stats' && t.state === 'done' ? 'Values recorded.' : ms.length ? plain(t.note ?? 'Shown above.') : gapReason(t)}</p>}
            </div>
            <ul>{ms.map((m) => <li key={m.path}>{plain(cap(compact(m.label)))}<small>{basis(m)}</small></li>)}</ul>
          </div>
        );
      })}
    </div>
  );
}

export default function ProofTabs({ ctx, item: arms, tab, setTab, bus, freezeOn }: {
  ctx: DeskContext; item: { kind: string; pipeline: Stage[] }; tab: string | null; setTab: (t: string) => void; bus: FrameBus;
  freezeOn: (stage: string, clip: number, frame: number) => void;
}) {
  const item = Object.assign(asRec(arms), { pipeline: arms.pipeline });
  const header = obj(item.header);
  const links = connections(ctx.dir, item, ctx.page.key);
  const linkLine = links.length ? <LinksRow links={links} onOpen={ctx.open} /> : null;
  const items: [string, string, ReactNode][] = [];
  if (header) {
    if (item.sheet !== undefined || item.sheetNote !== undefined) items.push(['combat', 'Combat sheet', combat(item)]);
  } else {
    items.push(['stats', 'Stats & mechanics', detailStats(item)]);
    const impacts = item.pipeline.find((x) => x.key === 'impact')?.media ?? [];
    const n = obj(item.reactions)?.uniqueReactions;
    const body = reactionsBody(item);
    if (impacts.length || body) items.push(['reactions', `Reactions${n !== undefined && n !== null ? ` · ${n}` : ''}`, (
      <>
        <div className={s.victims}>{impacts.map((m) => <div key={m.path}><Player ctx={ctx} m={m} /><b>{plain(cap(compact(m.label)))}</b><small>{basis(m)}</small></div>)}</div>
        {body}
      </>
    )]);
  }
  const clips = item.pipeline.flatMap((t) => t.media ?? []).filter(isGif);
  if (clips.length) items.splice(header ? items.length : 0, 0, ['frames', `Frame sheet · ${clips.length}`, <FrameSheet key="f" ctx={ctx} item={item} bus={bus} freezeOn={freezeOn} />]);
  items.push(['evidence', 'Evidence', <Evidence ctx={ctx} key="e" stages={item.pipeline} kind={arms.kind} />]);
  // The frames need the whole width; beside anything else the connected records stand in view.
  const beside = items[0][0] !== 'frames' && linkLine;
  if (linkLine && !beside) items.splice(1, 0, ['connected', `Connected · ${links.length}`, linkLine]);
  const n = Math.max(0, items.findIndex((x) => x[0] === tab));
  const aside = n === 0 && beside;
  return (
    <>
      <nav className={s.tabs} aria-label="Details">
        {items.map(([k, label], i) => <button key={k + i} type="button" aria-pressed={i === n} onClick={() => setTab(k)}>{label}</button>)}
      </nav>
      <div className={[s.info, aside ? s.andLinks : ''].join(' ')}>
        <div>{items[n]?.[2]}</div>
        {aside ? <section aria-label="Connected"><Heading>Connected</Heading>{linkLine}</section> : null}
      </div>
    </>
  );
}

