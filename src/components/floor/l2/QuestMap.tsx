'use client';

/**
 * The story map (prototype `surface.js` `quests`; `atlas.js` `actbar`, `seek`): act tabs with their progress, then one
 * of two readings. A map whose record links its nodes is a route map (`QuestMapNet`: sourced edges only, proposed ones
 * dashed and the plan named) with the chosen node's completion checklist and connected records. An act whose beats
 * nothing links is a board in recorded order (`QuestMapBoard`), led by what is done, partial and missing.
 * + - 0 zoom the route map.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FloorL1 } from '@/lib/floor/types';
import { reportedCount } from '@/lib/floor/states';
import { Tooltip } from '@/components/ui/Tooltip';
import { guestOf } from '../rooms/model/story';
import { OnStoryMap } from '../story/OnStoryMap';
import { count } from '../hall/format';
import { Icon } from '../media/Icon';
import type { DeskContext } from './L2Page';
import { ScrollBox, StateFlag, StatusLine, arr, asRec, obj, stateLook, str } from './parts';
import { stepsOf, stepsStatus, type HeadStatus } from './recordStatus';
import QuestDetail, { lineStats, seekDialog, briefDialog, mapsFeed } from './QuestDetail';
import { layout, questGraph, shortTitle, type QNode, type QuestMapItem } from './questGraph';
import QuestMapBoard, { BeatPanel, Progress, Unwritten } from './QuestMapBoard';
import QuestMapNet from './QuestMapNet';
import b from './QuestMapBoard.module.css';
import s from './QuestMap.module.css';
import d from './L2Page.module.css';

/** The room the dialogue lines are a view of (its merged guest is the line table). */
const QUESTS_ROOM = 'quests';

/** A node chosen in another map by Find node: the map picks it up when it opens. */
export const pendingNode = new Map<string, string>();

/** Where the whole map stands: an act by its beats (the strip beside the name counts them), a quest by its steps. */
function mapStatus(item: QuestMapItem): HeadStatus | null {
  const steps = stepsOf(asRec(item).steps);
  if (steps.length) return stepsStatus(steps);
  if (item.edges.length || !item.nodes.length) return null;
  const { state, next, why } = stepsStatus(item.nodes.map((n) => ({ name: n.title, state: n.state, reason: n.summary })));
  return { state, next, why };
}

export default function QuestMap({ ctx, item }: { ctx: DeskContext; item: QuestMapItem }) {
  const key = ctx.page.key;
  const [maps, setMaps] = useState<{ key: string; item: QuestMapItem }[]>([]);
  /** The same maps for the search: a dialog keeps what it was opened with, so it watches this. */
  const [feed] = useState(() => mapsFeed({ maps: [{ key, item }], failed: 0, reading: true }));
  const [l1s, setL1s] = useState<{ dialogue: FloorL1 | null; room: FloorL1 | null; unread?: boolean }>({ dialogue: null, room: null });
  const [chosen, setChosen] = useState<string | null>(() => { const p = pendingNode.get(key) ?? null; pendingNode.delete(key); return p; });
  const [trace, setTrace] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [only, setOnly] = useState<string | null>(null);

  const mapEntries = useMemo(() => (ctx.dir?.entries ?? []).filter((e) => e.kind === 'questmap'), [ctx.dir]);
  useEffect(() => {
    if (!ctx.dir) return; // the list of maps is still on its way
    if (ctx.dir.failed) { feed.set({ maps: [{ key, item }], failed: 0, unlisted: true }); return; }
    let live = true;
    const keys = [...new Set([...mapEntries.map((e) => e.key), key])];
    void Promise.all(keys.map((k) => (k === key ? Promise.resolve({ key: k, item }) : ctx.source.l2(ctx.gameId, 'questmap', k).then((r) => (r.ok && r.data?.item.kind === 'questmap' ? { key: k, item: r.data.item } : null)))))
      .then((all) => {
        if (!live) return;
        const got = all.filter((x) => !!x);
        setMaps(got);
        feed.set({ maps: got, failed: all.length - got.length });
      });
    return () => { live = false; };
  }, [ctx.dir, mapEntries, feed, ctx.source, ctx.gameId, key, item]);
  useEffect(() => {
    let live = true;
    // The line table is the Quests room's merged guest (the dialogue collection), asked whenever the plan has Quests:
    // L0 folds dialogue into Quests, and a game with no lines reads `null`, not an error.
    const guest = guestOf(QUESTS_ROOM);
    const lines = ctx.source.l0(ctx.gameId).then((l0) => (!l0.ok ? l0 : guest && l0.data.areas.some((a) => a.id === QUESTS_ROOM) ? ctx.source.l1(ctx.gameId, guest) : null));
    Promise.all([lines, ctx.source.l1(ctx.gameId, item.l1.node)]).then(([a, b]) => {
      if (live) setL1s({ dialogue: a?.ok ? a.data : null, room: b.ok ? b.data : null, unread: a?.ok === false });
    });
    return () => { live = false; };
  }, [ctx.source, ctx.gameId, item.l1.node]);

  const siblings = useMemo(() => (maps.length ? maps : [{ key, item }]), [maps, key, item]);
  const g = useMemo(() => questGraph(item, siblings), [item, siblings]);
  const lay = useMemo(() => layout(g), [g]);
  const byKey = useMemo(() => new Map(siblings.map((m) => [m.key, m.item])), [siblings]);
  const board = !item.edges.length;
  const empty = !item.nodes.length, noun = item.l1.node === 'acts' ? 'act' : 'quest';
  // A board opens on the first beat that is not done: where the work is.
  const fallback = (item.nodes.find((n) => (board ? !['done', 'reported'].includes(stateLook(n.state).key) : !g.unlinked.includes(n.id))) ?? item.nodes[0])?.id ?? null;
  const node = chosen && g.at(chosen) ? chosen : fallback;

  const step = useCallback((d: 1 | -1 | 0) => setZoom((z) => (d ? Math.min(3, Math.max(1, z + d * 0.35)) : 1)), []);

  const rows = l1s.dialogue?.rows;
  const stats = useCallback((n: QNode) => (rows ? lineStats(n, item, byKey, rows) : null), [rows, item, byKey]);
  const proposed = item.edges.filter((e) => e.proposed);
  const plan = proposed.map((e) => /[\w.-]+\.md\b/.exec(e.source)?.[0]).find(Boolean);
  const at = node ? g.at(node) : undefined;
  const status = mapStatus(item);
  // The record names every act, so the tabs stand before the other maps are read.
  const named = arr(asRec(item).acts).flatMap((x) => { const a = obj(x); return a ? [{ key: str(a.key) ?? '', title: str(a.title) ?? '', n: Number(a.beats ?? 0), done: Number(a.done ?? 0), reported: Number(a.reported ?? 0) }] : []; });
  const tabs = named.length ? named : siblings.map((m) => ({ key: m.key, title: m.item.title, n: m.item.nodes.length, done: undefined, reported: 0 }));

  function pick(id: string) {
    const ext = g.external.get(id);
    if (ext) { pendingNode.set(ext.key, id); ctx.open('questmap', ext.key); return; }
    setChosen(id);
  }

  return (
    <div className={s.mapbook}>
      {tabs.length > 1 ? (
        <nav className={s.actTabs} aria-label="Story maps">
          {tabs.map((m) => (
            <button key={m.key} type="button" aria-current={m.key === key ? 'page' : undefined} onClick={() => m.key !== key && ctx.open('questmap', m.key)}>
              {m.title} <span>{m.done === undefined ? m.n : [`${m.done} of ${m.n} done`, reportedCount(m.reported)].filter(Boolean).join(', ')}</span>
            </button>
          ))}
        </nav>
      ) : null}
      <div className={s.storyTop}>
        <h1>{item.title}</h1>
        {empty ? null : board ? <Progress nodes={item.nodes} only={only} onOnly={setOnly} /> : (
          <div className={s.mapKey}>
            <span>{`${g.nodes.length} beats and outcomes, ${count(item.edges.length, 'link')}${g.unlinked.length ? `, ${g.unlinked.length} not linked` : ''}`}</span>
            {proposed.length ? <span className={s.plannedLine}>{`${proposed.length} proposed${plan ? ` in ${plan.replace(/\.md$/, '')}` : ''}`}</span> : null}
          </div>
        )}
        <div className={s.tools}>
          <button type="button" className={d.action} onClick={() => briefDialog(ctx, item)}>{`About this ${noun}`}</button>
          <button type="button" className={d.action} onClick={() => seekDialog(ctx, feed, (mk, id) => { if (mk === key) setChosen(id); else { pendingNode.set(mk, id); ctx.open('questmap', mk); } })}><Icon name="search" /> Find a beat</button>
          <OnStoryMap source={ctx.source} gameId={ctx.gameId} pages={[{ kind: 'questmap', key }]} orMap className={d.action} />
          {board ? null : (
            <>
              <button type="button" className={d.action} aria-pressed={trace} onClick={() => setTrace((x) => !x)}>Trace path</button>
              <div className={d.pager}>
                <button type="button" disabled={zoom <= 1} onClick={() => step(-1)} aria-label="Zoom out">−</button>
                <button type="button" onClick={() => step(0)}>Fit</button>
                <button type="button" disabled={zoom >= 3} onClick={() => step(1)} aria-label="Zoom in">+</button>
              </div>
            </>
          )}
        </div>
        {status ? <div className={s.standing}><StatusLine x={status} /></div> : null}
        {ctx.dir?.failed ? <p className={s.standing} role="status">The connected records could not be listed just now. Browse reads the list again.</p> : null}
        {l1s.unread ? <p className={s.standing} role="status">The voice lines could not be read just now, so none are counted here.</p> : null}
      </div>
      {empty ? <div className={b.split}><Unwritten item={item} noun={noun} /></div> : board ? (
        <div className={b.split}>
          <QuestMapBoard ctx={ctx} item={item} node={node} only={only} stats={stats} onPick={pick} />
          {at ? <div className={b.panel}><ScrollBox key={at.id} name="This beat"><BeatPanel ctx={ctx} item={item} n={at} lines={stats(at)} /></ScrollBox></div> : null}
        </div>
      ) : (
        <div className={[s.route, lay.cols <= 5 ? s.beside : ''].join(' ')}>
          <div className={s.mapScroll}>
            <div className={s.stage}>
              <QuestMapNet item={item} g={g} lay={lay} node={node} trace={trace} zoom={zoom} stats={stats} onPick={pick} onZoom={step} />
              {g.unlinked.length ? (
                <div className={s.apart}>
                  <small>Not linked<br />{count(g.unlinked.length, 'node')}</small>
                  {g.unlinked.map((id) => {
                    const n = g.at(id);
                    return n ? (
                      <Tooltip key={id} content={n.title}>
                      <button type="button" className={s.apartNode} aria-pressed={id === node} onClick={() => setChosen(id)}>
                        {g.design ? null : <StateFlag state={n.state} />}<b>{shortTitle(n)}</b>
                      </button>
                      </Tooltip>
                    ) : null;
                  })}
                </div>
              ) : null}
            </div>
          </div>
          {at ? (
            <div className={[s.detail, lay.rows <= 2 ? s.tallDetail : ''].join(' ')}>
              <QuestDetail ctx={ctx} item={item} g={g} n={at} maps={byKey} dialogue={l1s.dialogue} room={l1s.room} onPick={pick} />
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
