'use client';

/**
 * The tabs below the Proof Sheet (prototype `surface.js` `tabs`, `frameTable`; `detail.js` `combat`, `detailStats`,
 * `reactions`): Combat sheet, Connections, Character notes, Stats & mechanics, Reactions (with the unique-reactions
 * count), Frame sheet (every frame of every clip, its own timing; a click freezes the stage on that pose), Evidence.
 */
import { useSyncExternalStore, type ReactNode } from 'react';
import type { MediaItem, Stage } from '@/lib/floor/types';
import { Icon } from '../media/Icon';
import { two } from '../media/format';
import type { DeskContext } from './L2Page';
import { connections } from './connections';
import { checklistOf } from './facets';
import { Player, Still, magnify } from './MediaView';
import { basis, cap, clipFacts, compact, isGif, pictures, stageName } from './media';
import { Chips, Fields, Fold, Heading, LinksRow, Note, StatStrip, StateFlag, arr, asRec, human, obj, plain, sourceWords, str } from './parts';
import { figure, numbers, type Rec } from './stats';
import { Checklist, LoreBullets, StageText, gapReason } from './StageBits';
import s from './ProofSheet.module.css';
import d from './L2Page.module.css';

export interface FrameBus {
  get(path: string): number;
  set(path: string, i: number): void;
  subscribe(f: () => void): () => void;
}

export function Metrics({ rec }: { rec: Rec }) {
  const pairs = numbers(rec);
  return <StatStrip items={pairs.map(([k, v]) => figure(k, v))} />;
}

/** Fields that name a record or a source rather than describe it: the Sources dialog has them. */
const RAW = ['kind', 'stats', 'statsSource', 'l1', 'pipeline', 'reactions', 'sources', 'header', 'sheet', 'coverageL1', 'weaponId', 'abilityId', 'state', 'links'];

export function detailStats(r: Rec): ReactNode {
  const st = obj(r.stats);
  const nums = numbers(r).map((x) => x[0]);
  return (
    <>
      {!st || !Object.keys(st).length ? <Note>No numeric values supplied.</Note> : <Metrics rec={r} />}
      <Note>{str(st?.doc) ?? str(st?.description) ?? null}</Note>
      <Fields value={st} skip={[...nums, ...Object.keys(st ?? {}).filter((k) => typeof st?.[k] === 'string'), 'doc', 'description']} />
      <Note>{sourceWords(str(r.statsSource)) ?? null}</Note>
      <Fields value={r} skip={RAW} />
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

function Unit({ t }: { t: Rec }) {
  const ab = arr(t.abilities).map(obj).filter((a): a is Rec => !!a);
  const timed = ab.some((a) => a.tell_s !== undefined && a.damage !== undefined);
  const phases = arr(t.phases).map(obj).filter((p): p is Rec => !!p);
  const tells = t.tells;
  return (
    <>
      {str(t.id) ? <Heading>{`${human(str(t.id) ?? '')} · ${str(t.body) ?? ''} · Tier ${str(t.tier) ?? ''}`}</Heading> : null}
      <Metrics rec={{ sheet: t }} />
      <Note>{sourceWords(str(t.statsSource)) ?? null}</Note>
      {phases.length ? <><Heading>Phases</Heading><div className={s.phases}>{phases.map((p, i) => <div key={i}><b>{human(str(p.id) ?? '')} · &lt;{Math.round(Number(p.hp_below) * 100)}% HP</b><Note>{str(p.doc) ?? null}</Note></div>)}</div></> : null}
      {ab.length ? <><Heading>{`Abilities · ${ab.length}`}</Heading>{timed ? (
        <div className={s.attackTable}>
          <div><b>Move</b><span>Damage</span><span>Tell</span><span>Active</span><span>Range</span><span>Cooldown</span></div>
          {ab.map((x, i) => (
            <details key={i}>
              <summary><b>{human(str(x.id) ?? '')}</b><span>{str(x.damage)}</span><span>{str(x.tell_s)}s</span><span>{str(x.active_s)}s</span><span>{str(x.range_m)}m</span><span>{str(x.cooldown_s)}s</span></summary>
              <Note>{str(x.doc) ?? null}</Note>
            </details>
          ))}
        </div>
      ) : ab.every((a) => Object.keys(a).length === 1) ? <Chips items={ab.map((a) => human(str(a.id) ?? str(a.name) ?? ''))} /> : <Fields value={t.abilities} />}</> : null}
      {arr(t.mechanics).length ? <><Heading>Mechanics</Heading><Fields value={t.mechanics} /></> : null}
      {tells !== undefined && (!Array.isArray(tells) || tells.length) ? <><Heading>Telegraphs</Heading><Fields value={tells} /></> : null}
      <Fields value={t} skip={['id', 'tier', 'body', 'stats', 'statsSource', 'kind', 'phases', 'abilities', 'mechanics', 'tells', 'source', 'register']} />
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
  return <button type="button" className={here ? s.here : undefined} onClick={onClick} title={`Pause on frame ${i + 1}`}>{children}</button>;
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

/** Everything written about a character when its column could not hold it, beside the checklists the pictures displaced. */
function CharacterNotes({ stages, links }: { stages: Stage[]; links: ReactNode }) {
  const lists = stages.filter((t) => t.key !== 'lore' && t.media?.length && checklistOf(t).length);
  const long = (stages[0].bullets?.length ?? 0) > 2;
  if (!long && !lists.length) return <Evidence stages={stages} kind="character" />;
  return (
    <div className={long && lists.length ? s.twoCol : undefined}>
      {long ? <div className={s.loreGrid}><LoreBullets t={stages[0]} /></div> : null}
      {lists.length ? <div className={s.lists}>{lists.map((t) => <div key={t.key}><Heading>{stageName(t, 'character')}</Heading><Checklist checks={checklistOf(t)} /></div>)}
        {!long && links ? <div className={s.wideList}><Heading>Connections</Heading>{links}</div> : null}
      </div> : null}
    </div>
  );
}

/** Every stage with its state, the reason in words and the files it rests on. */
function Evidence({ stages, kind }: { stages: Stage[]; kind: string }) {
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
              {checks.length ? <StageText t={t} notes /> : <p>{t.key === 'lore' && t.bullets?.length ? plain(t.note ?? 'Written, quoted with its sources.') : t.key === 'stats' && t.state === 'done' ? 'Values recorded.' : ms.length ? plain(t.note ?? 'Shown above.') : gapReason(t)}</p>}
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
  const sheet = item.sheet !== undefined;
  const links = connections(ctx.dir, item, ctx.page.key);
  const linkLine = links.length ? <LinksRow links={links} onOpen={ctx.open} /> : null;
  const items: [string, string, ReactNode][] = [];
  if (header) {
    if (sheet || item.sheetNote !== undefined) items.push(['combat', 'Combat sheet', combat(item)]);
    if (!sheet) items.push(['notes', 'Character notes', <CharacterNotes key="n" stages={item.pipeline} links={linkLine} />]);
    if (!sheet && linkLine) items.push(['connections', 'Connections', linkLine]);
  } else {
    items.push(['stats', 'Stats & mechanics', detailStats(item)]);
    const impacts = item.pipeline.find((x) => x.key === 'impact')?.media ?? [];
    const n = obj(item.reactions)?.uniqueReactions;
    items.push(['reactions', `Reactions${n !== undefined && n !== null ? ` · ${n}` : ''}`, (
      <>
        <div className={s.victims}>{impacts.map((m) => <div key={m.path}><Player ctx={ctx} m={m} /><b>{plain(cap(compact(m.label)))}</b><small>{basis(m)}</small></div>)}</div>
        {reactionsBody(item)}
      </>
    )]);
  }
  const clips = item.pipeline.flatMap((t) => t.media ?? []).filter(isGif);
  if (clips.length) items.splice(header ? 1 : 0, 0, ['frames', `Frame sheet · ${clips.length}`, <FrameSheet key="f" ctx={ctx} item={item} bus={bus} freezeOn={freezeOn} />]);
  const joined = item.kind === 'character' && !sheet ? null : linkLine;
  if (joined) items.push(['connections', 'Connections', joined]);
  items.push(['evidence', 'Evidence', <Evidence key="e" stages={item.pipeline} kind={arms.kind} />]);
  const n = Math.max(0, items.findIndex((x) => x[0] === tab));
  const aside = n === 0 && joined;
  return (
    <>
      <nav className={s.tabs} aria-label="Details">
        {items.map(([k, label], i) => <button key={k + i} type="button" aria-pressed={i === n} onClick={() => setTab(k)}>{label}</button>)}
        <div className={d.spacer} />
        <button type="button" onClick={() => ctx.sources()}><Icon name="file" /> Sources</button>
      </nav>
      <div className={[s.info, aside ? s.andLinks : ''].join(' ')}>
        <div>{items[n]?.[2]}</div>
        {aside ? <section aria-label="Connections"><Heading>Connections</Heading>{joined}</section> : null}
      </div>
    </>
  );
}

