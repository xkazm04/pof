'use client';

/**
 * Below the quest map: the selected node (state, kind, place, summary, Full record), its completion checklist with the
 * source of each line on hover, and its connected records as bullets grouped Cast / Places / Items / Systems /
 * Economy / Story (prototype `surface.js` `qBody`, `story.js` `checklist`, `connected`, `nodeLines`; `atlas.js`
 * `nodeInfo`, `questInfo`, `seek`, `edgeRow`).
 */
import { useState, useSyncExternalStore } from 'react';
import type { FloorL1, JsonValue, L2Kind, Row } from '@/lib/floor/types';
import { Noted } from '@/components/ui/Noted';
import { Icon } from '../media/Icon';
import type { DeskContext } from './L2Page';
import { connections } from './connections';
import { findEntry } from './directory';
import { checks, type LineStats } from './checklist';
import Production from './Production';
import { ProofButton } from './proof/ProofButton';
import { stepsOf } from './recordStatus';
import { Fields, Fold, Heading, Note, StateFlag, XLink, asRec, human, stateLook } from './parts';
import { relation, shortTitle, titleParts, type QGraph, type QNode, type QuestMapItem } from './questGraph';
import s from './QuestMap.module.css';
import d from './L2Page.module.css';

type R = Record<string, JsonValue>;
const idsOf = (n: QNode): string[] | number | null => {
  const l = (n as R).lines;
  return Array.isArray(l) ? l.map(String) : typeof l === 'number' ? l : null;
};

/** The lines of a node (its own `lines`, or for a quest the lines of its beats), read against the line table. */
export function lineStats(n: QNode, d: QuestMapItem, maps: ReadonlyMap<string, QuestMapItem>, rows: readonly Row[]): LineStats | null {
  if (!rows.length) return null;
  const all = [...maps.values()].flatMap((m) => m.nodes);
  const own = (x: QNode): string[] | null => {
    const v = idsOf(x);
    if (Array.isArray(v)) return v;
    if (v !== null) { const twin = all.find((y) => y.id === x.id && Array.isArray(idsOf(y))); return (twin && (idsOf(twin) as string[])) || null; }
    return null;
  };
  let ids = own(n);
  if (!ids && n.kind === 'quest') {
    const kids = maps.get(n.id)?.nodes ?? (d.l1.id === n.id ? d.nodes : d.nodes.filter((x) => x.parent === n.id));
    const flat = kids.flatMap((x) => own(x) ?? []);
    ids = flat.length ? flat : null;
  }
  if (!ids) return null;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const hit = ids.map((id) => byId.get(id)).filter((r): r is Row => !!r);
  if (!hit.length) return null;
  const speakers = new Map<string, number>();
  for (const r of hit) { const k = String(r.speaker ?? ''); if (k) speakers.set(k, (speakers.get(k) ?? 0) + 1); }
  return {
    n: hit.length,
    voiced: hit.filter((r) => r.coverage.voiced === 'done').length,
    unknown: hit.filter((r) => r.coverage.voiced === 'unknown').length,
    cast: hit.filter((r) => r.coverage.speakerCast === 'done').length,
    speakers,
  };
}

/** The goal of a beat in words, the same in every view of it: "Drive to: the pier". */
export const goalWords = (o: R): string => [human(String(o.verb ?? '')), String(o.target ?? '')].filter(Boolean).join(': ');

/** Every kind of record has its group: a new kind does not compile until it is given one. */
const GROUPS: Readonly<Record<L2Kind, string>> = {
  character: 'Cast', enemy: 'Cast', zone: 'Places', encounter: 'Places', weapon: 'Items', ability: 'Items', spell: 'Items', item: 'Items',
  economy: 'Economy', table: 'Economy', questmap: 'Story', quest: 'Story', beat: 'Story', achievement: 'Achievements', asset: 'Pictures and sound', audio: 'Pictures and sound',
  graphics: 'Pictures and sound', graph: 'Systems', pipeline: 'Systems', dimension: 'Systems',
};
/** The group a connected record of `kind` is listed under. */
export const groupOf = (kind: string): string => GROUPS[kind as L2Kind] ?? 'Other';
const ORDER = ['Cast', 'Places', 'Items', 'Systems', 'Economy', 'Story', 'Achievements', 'Pictures and sound', 'Other'];

function Connected({ ctx, item, n, lines }: { ctx: DeskContext; item: QuestMapItem; n: QNode; lines: LineStats | null }) {
  const groups = new Map<string, { k: string; name: string; desc: string; go?: () => void }[]>();
  const add = (type: string, x: { k: string; name: string; desc: string; go?: () => void }) => groups.set(type, [...(groups.get(type) ?? []), x]);
  for (const l of connections(ctx.dir, asRec(item), ctx.page.key, asRec(n))) {
    const said = l.entry.kind === 'character' ? lines?.speakers.get(l.entry.key) : undefined;
    add(groupOf(l.entry.kind), { k: `${l.entry.kind}:${l.entry.key}`, name: l.entry.name, desc: l.desc + (said ? ` · ${said} line${said > 1 ? 's' : ''}` : ''), go: () => ctx.open(l.entry.kind, l.entry.key) });
  }
  const reward = asRec(item).reward;
  const unlocks = n.id === item.l1.id && reward && typeof reward === 'object' && !Array.isArray(reward) && Array.isArray(reward.unlocks) ? reward.unlocks.map(String) : [];
  for (const u of unlocks) {
    const word = u.split(':')[0];
    const ref = item.nodes.find((x) => x.id === `unlock:${u}`) as R | undefined;
    const l1 = ref?.l1Ref && typeof ref.l1Ref === 'object' && !Array.isArray(ref.l1Ref) ? ref.l1Ref : null;
    const hit = l1 ? ctx.dir?.entries.find((e) => e.room === String(l1.node) && e.rowId === String(l1.id)) : undefined;
    add(word === 'weapon' ? 'Items' : word === 'safehouse' ? 'Places' : 'Systems', { k: `u:${u}`, name: human(u.split(':').pop() ?? u), desc: hit ? 'Reward unlock' : 'Reward unlock, no page of its own', go: hit ? () => ctx.open(hit.kind, hit.key) : undefined });
  }
  const list = [...groups].sort((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]));
  if (!list.length) return n.giver ? <Note>{`Given by ${human(String(n.giver))}.`}</Note> : null;
  return (
    <><Heading>Connected</Heading><div className={s.bulGroups}>
      {list.map(([t, items]) => (
        <div key={t} className={s.bulGroup}>
          <h4 aria-level={3}>{t} <span>{items.length}</span></h4>
          <ul>{items.map((x) => <li key={x.k}>{x.go ? <button type="button" className={s.bulLink} onClick={x.go}><b>{x.name}</b></button> : <span className={s.bulPlain}>{x.name}</span>}<small>{x.desc}</small></li>)}</ul>
        </div>
      ))}
    </div></>
  );
}

function Checklist({ items: all, onPick }: { items: ReturnType<typeof checks>; onPick: (id: string) => void }) {
  const items = all.filter((c) => stateLook(c.state).key !== 'unknown');
  const silent = all.filter((c) => !items.includes(c));
  const tally = new Map<string, number>();
  for (const c of items) { const k = stateLook(c.state).key; tally.set(k, (tally.get(k) ?? 0) + 1); }
  const order = ['done', 'reported', 'partial', 'missing', 'na'];
  return (
    <>
      <div className={s.chkHead}>
        <Heading>How far it is</Heading>
        <span className={s.chkTally}>{order.filter((k) => tally.get(k)).map((k) => { const l = stateLook(k === 'na' ? 'n/a' : k).look; return <span key={k} data-s={k}><i aria-hidden="true">{l.glyph}</i>{tally.get(k)} {l.word.toLowerCase()}</span>; })}</span>
      </div>
      <div className={s.chkBar} aria-hidden="true">{order.map((k) => tally.get(k) ? <i key={k} data-s={k} style={{ flex: tally.get(k) }} /> : null)}</div>
      <ul className={s.checklist}>
        {items.map((c) => {
          const { key, look } = stateLook(c.state);
          return (
            <Noted key={c.key} note={c.source ? `Source: ${c.source}` : undefined}>
            <li className={s.chk} data-s={key}>
              <span className={s.chkG} aria-hidden="true">{look.glyph}</span>
              <span className={s.chkL}>{c.label}</span>
              <span className={s.chkV}>{c.value.map((v, i) => typeof v === 'string' ? v : 'pick' in v ? <button key={i} type="button" className={d.textBtn} onClick={() => onPick(v.pick)}>{v.label}</button> : <b key={i}>{v.strong}</b>)}</span>
              <span className={s.sr}> · {look.word}</span>
            </li>
            </Noted>
          );
        })}
      </ul>
      {silent.length ? <p className={s.chkNote}>{`Nothing measures: ${silent.map((c) => c.label).join(', ')}. That is not the same as missing.`}</p> : null}
    </>
  );
}

function EdgeRow({ g, a, out, onPick }: { g: QGraph; a: QGraph['edges'][number]; out: boolean; onPick: (id: string) => void }) {
  const x = g.at(out ? a.to : a.from);
  const back = g.back.has(a);
  const ext = x ? g.external.get(x.id) : undefined;
  if (!x) return null;
  return (
    <button type="button" className={[s.qEdge, a.proposed ? s.proposal : ''].join(' ')} onClick={() => onPick(x.id)}>
      <small>{relation(a, out, back)}{ext ? ` · ${ext.title}` : ''}</small><b>{shortTitle(x)}</b>{a.condition ? <span>{a.condition}</span> : null}
    </button>
  );
}

export default function QuestDetail({ ctx, item, g, n, maps, dialogue, room, onPick }: {
  ctx: DeskContext; item: QuestMapItem; g: QGraph; n: QNode; maps: ReadonlyMap<string, QuestMapItem>; dialogue: FloorL1 | null; room: FloorL1 | null; onPick: (id: string) => void;
}) {
  const lines = dialogue ? lineStats(n, item, maps, dialogue.rows) : null;
  const giver = typeof n.giver === 'string' ? n.giver : undefined;
  const row = n.kind === 'quest' && room ? room.rows.find((r) => r.id === item.l1.id) : undefined;
  const items = checks({
    d: item, n, g, maps, lines, lineTable: !!dialogue?.rows.length, giverName: giver ? findEntry(ctx.dir, 'character', giver)?.name : undefined,
    questRow: row && room ? { facets: room.facets, coverage: row.coverage } : undefined,
  });
  const nr = asRec(n);
  const objective = nr.objective && typeof nr.objective === 'object' && !Array.isArray(nr.objective) ? nr.objective : null;
  const prev = g.incoming(n.id), next = g.outgoing(n.id);
  const steps = stepsOf(asRec(item).steps);
  const name = titleParts(n);
  const zone = typeof nr.zone === 'string' ? nr.zone : '';
  return (
    <>
      <section>
        <div className={s.eyeline}>
          {g.design ? null : <StateFlag state={n.state} />} {name.stage ?? human(n.kind)}{zone ? ` \u00B7 ${zone}` : ''}
          <button type="button" className={d.textBtn} onClick={() => nodeInfo(ctx, item, g, n, onPick)}>Full record <Icon name="open" size={14} /></button>
        </div>
        <h2>{name.name}</h2>
        {name.rest ? <Note>{name.rest.charAt(0).toUpperCase() + name.rest.slice(1)}</Note> : null}
        {objective ? <Note>{goalWords(objective)}</Note> : null}
        <Note>{n.summary ?? (!prev.length && !next.length ? item.unlinkedNote : null) ?? null}</Note>
        {typeof n.why === 'string' ? <Note>{n.why}</Note> : null}
        <ProofButton ctx={ctx} open={n.open} />
      </section>
      {g.design ? <section><Note>{'This is the quest\u2019s design. Nothing records which of its beats are built in the game.'}</Note></section> : <section className={s.qChecks}><Checklist items={items} onPick={onPick} /></section>}
      <section>
        {prev.length ? <><Heading>What leads here</Heading>{prev.map((a, i) => <EdgeRow key={i} g={g} a={a} out={false} onPick={onPick} />)}</> : null}
        {next.length ? <><Heading>What follows</Heading>{next.map((a, i) => <EdgeRow key={i} g={g} a={a} out onPick={onPick} />)}</> : null}
        <Connected ctx={ctx} item={item} n={n} lines={lines} />
      </section>
      {steps.length ? <section><Production steps={steps} /></section> : null}
    </>
  );
}

function nodeInfo(ctx: DeskContext, item: QuestMapItem, g: QGraph, n: QNode, onPick: (id: string) => void) {
  const rel = [...g.incoming(n.id), ...g.outgoing(n.id)];
  const pick = (id: string) => { ctx.close(); onPick(id); };
  ctx.dialog(n.title, (
    <>
      {g.design ? null : <StateFlag state={n.state} />}
      <Note>{n.summary ?? null}</Note>
      {typeof n.why === 'string' ? <Note>{n.why}</Note> : null}
      <Fields value={asRec(n)} skip={['id', 'title', 'summary', 'why', 'open', 'kind', 'state', 'source', 'l1Id', 'alsoL1Id', 'syn', 'order', 'parent', 'characters', 'act', 'zone']} />
      <Heading>Relationships</Heading>
      {g.unlinked.includes(n.id) ? <Note>{item.unlinkedNote ?? 'No recorded link'}</Note> : null}
      {rel.map((a, i) => <div key={i}><EdgeRow g={g} a={a} out={a.from === n.id} onPick={pick} /><Note>{a.source}</Note></div>)}
      {n.source ? <><Heading>Source</Heading><Note>{n.source}</Note></> : null}
    </>
  ));
}

/** What the record says beyond its summary, beats and links, which stand elsewhere. */
const TOLD = ['steps', 'graphState', 'actNote', 'unlinkedNote', 'nodes', 'kind', 'edges', 'l1', 'summary', 'sources', 'questLinks', 'title', 'act', 'acts', 'links', 'unlinked', 'prevAct', 'nextAct'];

export function briefDialog(ctx: DeskContext, item: QuestMapItem) {
  const more = Object.entries(asRec(item)).some(([k, v]) => v !== null && v !== undefined && !TOLD.includes(k));
  const links = connections(ctx.dir, asRec(item), ctx.page.key);
  ctx.dialog(item.title, (
    <>
      <Note>{item.summary ?? (more || links.length ? null : 'Nothing more is written about it yet.')}</Note>
      <div className={d.btnLine}>{links.map((l) => <XLink key={`${l.entry.kind}:${l.entry.key}`} name={l.entry.name} sub={l.desc} image={l.entry.image} onClick={() => ctx.open(l.entry.kind, l.entry.key)} />)}</div>
      {more ? <><Heading>Story record</Heading><Fields value={asRec(item)} skip={TOLD} /></> : null}
      <Fold title="Sources"><Fields value={asRec(item).sources ?? 'Not recorded'} /></Fold>
    </>
  ));
}

/** The story maps read so far: how many could not be, whether the rest is still on its way, or no list of them came. */
export interface MapsRead { maps: { key: string; item: QuestMapItem }[]; failed: number; reading?: boolean; unlisted?: boolean }

/** What the page has read, for a dialog to watch: its body is drawn with what it was opened with. */
export function mapsFeed(first: MapsRead) {
  let now = first;
  const watching = new Set<() => void>();
  return {
    get: () => now,
    set: (x: MapsRead) => { now = x; watching.forEach((f) => f()); },
    watch: (f: () => void) => { watching.add(f); return () => { watching.delete(f); }; },
  };
}
type MapsFeed = ReturnType<typeof mapsFeed>;

function Seek({ feed, onJump }: { feed: MapsFeed; onJump: (map: string, id: string) => void }) {
  const [q, setQ] = useState('');
  const { maps, failed, reading, unlisted } = useSyncExternalStore(feed.watch, feed.get, feed.get);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = maps.flatMap((m) => m.item.nodes.map((n) => ({ m, n }))).filter(({ m, n }) => { const text = [n.title, String(n.giver ?? ''), String((n as R).zone ?? ''), n.kind, stateLook(n.state).look.word, n.summary ?? '', m.item.title, n.id].join(' ').toLowerCase(); return words.every((w) => text.includes(w)); });
  return (
    <>
      <form role="search" className={s.seekBar} onSubmit={(e) => { e.preventDefault(); if (hits[0]) onJump(hits[0].m.key, hits[0].n.id); }}>
        <label><Icon name="search" />
          <input data-first="" type="search" autoFocus value={q} onChange={(e) => setQ(e.currentTarget.value)} aria-label="Search beats" placeholder="Quest, giver, place, status or act" />
        </label>
      </form>
      <div className={s.seekList}>
        {hits.length ? hits.map(({ m, n }) => (
          <button key={`${m.key}|${n.id}`} type="button" onClick={() => onJump(m.key, n.id)}>
            <span><small>{[m.item.title, titleParts(n).stage ?? human(n.kind), ...(n.state === 'unknown' ? [] : [stateLook(n.state).look.word])].join(' \u00B7 ')}</small><b>{[titleParts(n).name, titleParts(n).rest].filter(Boolean).join(': ')}</b></span><Icon name="open" />
          </button>
        )) : !reading ? <Note>{q.trim() ? 'No beat matches.' : 'No beats are written yet.'}</Note> : null}
        <div role="status">
          {reading ? <Note>{'Reading the other story maps\u2026'}</Note> : null}
          {unlisted ? <Note>The other story maps could not be listed just now, so only this one is searched.</Note> : null}
          {failed ? <Note>{`${failed} story ${failed === 1 ? 'map' : 'maps'} could not be read, so ${failed === 1 ? 'its' : 'their'} beats are not searched.`}</Note> : null}
        </div>
      </div>
    </>
  );
}

export function seekDialog(ctx: DeskContext, feed: MapsFeed, onJump: (map: string, id: string) => void) {
  ctx.dialog('Find in story maps', <Seek feed={feed} onJump={(m, id) => { ctx.close(); onJump(m, id); }} />, 'browse');
}
