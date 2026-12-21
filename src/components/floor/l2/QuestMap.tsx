'use client';

/**
 * The quest map (prototype `surface.js` `quests`, `scene`, `drawLines`, `emphasize`; `atlas.js` `actbar`, `seek`):
 * act tabs, the route map with sourced edges only (proposed edges dashed, the plan named), the unlinked row, node
 * badges "Lines n · voiced m", and below the selected node, its completion checklist and its connected records.
 * Pointing at a stop lights its roads; Trace path lights everything up- and downstream. + - 0 zoom, drag pans.
 * Edge geometry is computed from the layout and the board size (one ResizeObserver), never read back from the DOM.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FloorL1 } from '@/lib/floor/types';
import { useFloorKeys } from '../keys';
import { guestOf } from '../rooms/model/story';
import { Icon } from '../media/Icon';
import { two } from '../media/format';
import type { DeskContext } from './L2Page';
import { Note, StateFlag, human } from './parts';
import QuestDetail, { lineStats, seekDialog, briefDialog } from './QuestDetail';
import { layout, nodeMode, questGraph, reach, roadPath, shortTitle, stopBox, type QNode, type QuestMapItem } from './questGraph';
import s from './QuestMap.module.css';
import d from './L2Page.module.css';

/** The room the dialogue lines are a view of (its merged guest is the line table). */
const QUESTS_ROOM = 'quests';

/** A node chosen in another map by Find node: the map picks it up when it opens. */
export const pendingNode = new Map<string, string>();

function sub(n: QNode, ext?: { title: string }): string {
  if (ext) return ext.title;
  if (n.kind === 'unlock') return human(n.title.split(':')[0]);
  return n.kind === 'beat' && n.order ? `Beat ${n.order}` : human(n.kind);
}

export default function QuestMap({ ctx, item }: { ctx: DeskContext; item: QuestMapItem }) {
  const key = ctx.page.key;
  const [maps, setMaps] = useState<{ key: string; item: QuestMapItem }[]>([]);
  const [l1s, setL1s] = useState<{ dialogue: FloorL1 | null; room: FloorL1 | null }>({ dialogue: null, room: null });
  const [chosen, setChosen] = useState<string | null>(() => { const p = pendingNode.get(key) ?? null; pendingNode.delete(key); return p; });
  const [hover, setHover] = useState<string | null>(null);
  const [trace, setTrace] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const board = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/[^a-zA-Z0-9-]/g, '');

  const mapEntries = useMemo(() => (ctx.dir?.entries ?? []).filter((e) => e.kind === 'questmap'), [ctx.dir]);
  useEffect(() => {
    let live = true;
    const keys = [...new Set(mapEntries.map((e) => e.key))];
    Promise.all(keys.map((k) => (k === key ? Promise.resolve({ key: k, item }) : ctx.source.l2(ctx.gameId, 'questmap', k).then((r) => (r.ok && r.data?.item.kind === 'questmap' ? { key: k, item: r.data.item } : null)))))
      .then((all) => { if (live) setMaps(all.filter((x): x is { key: string; item: QuestMapItem } => !!x)); });
    return () => { live = false; };
  }, [mapEntries, ctx.source, ctx.gameId, key, item]);
  useEffect(() => {
    let live = true;
    // The line table is the Quests room's merged guest (the dialogue collection), asked whenever the plan has Quests:
    // L0 folds dialogue into Quests, and a game with no lines reads `null`, not an error.
    const guest = guestOf(QUESTS_ROOM);
    const lines = ctx.source.l0(ctx.gameId).then((l0) => (guest && l0.ok && l0.data.areas.some((a) => a.id === QUESTS_ROOM) ? ctx.source.l1(ctx.gameId, guest) : null));
    Promise.all([lines, ctx.source.l1(ctx.gameId, item.l1.node)]).then(([a, b]) => {
      if (live) setL1s({ dialogue: a?.ok ? a.data : null, room: b.ok ? b.data : null });
    });
    return () => { live = false; };
  }, [ctx.source, ctx.gameId, item.l1.node]);

  const siblings = useMemo(() => (maps.length ? maps : [{ key, item }]), [maps, key, item]);
  const g = useMemo(() => questGraph(item, siblings), [item, siblings]);
  const lay = useMemo(() => layout(g), [g]);
  const byKey = useMemo(() => new Map(siblings.map((m) => [m.key, m.item])), [siblings]);
  const fallback = (item.nodes.find((n) => !g.unlinked.includes(n.id)) ?? item.nodes[0])?.id ?? null;
  const node = chosen && g.at(chosen) ? chosen : fallback;

  useEffect(() => {
    const el = board.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useFloorKeys({ scopes: ['map', 'room', 'item'], surfaces: { item: 'questmap' } }, {
    'questmap.zoomIn': () => setZoom((z) => Math.min(3, z + 0.35)),
    'questmap.zoomOut': () => setZoom((z) => Math.max(1, z - 0.35)),
    'questmap.fit': () => setZoom(1),
  });

  const focus = hover ?? node;
  const near = useMemo(() => {
    if (!focus) return new Set<string>();
    if (trace) return reach(g, focus);
    const set = new Set([focus]);
    for (const e of g.edges) if (e.from === focus || e.to === focus) { set.add(e.from); set.add(e.to); }
    return set;
  }, [g, focus, trace]);
  const mode = nodeMode(size.w, size.h, lay);
  const lines = useMemo(() => (l1s.dialogue ? { rows: l1s.dialogue.rows } : null), [l1s.dialogue]);
  const proposed = item.edges.filter((e) => e.proposed);
  const plan = proposed.map((e) => /[\w.-]+\.md\b/.exec(e.source)?.[0]).find(Boolean);
  const anyLines = !!lines && item.nodes.some((n) => lineStats(n, item, byKey, lines.rows));

  function pick(id: string) {
    const ext = g.external.get(id);
    if (ext) { pendingNode.set(ext.key, id); ctx.open('questmap', ext.key); return; }
    setChosen(id);
  }

  /* drag to pan */
  const drag = useRef<[number, number, number, number] | null>(null);

  return (
    <div className={[s.mapbook, !item.edges.length ? s.noEdges : ''].join(' ')}>
      <nav className={s.actTabs} aria-label="Story maps">
        {siblings.map((m) => (
          <button key={m.key} type="button" aria-pressed={m.key === key} onClick={() => m.key !== key && ctx.open('questmap', m.key)}>
            {m.item.title} <span>{m.item.nodes.length}</span>
          </button>
        ))}
      </nav>
      <div className={s.storyTop}>
        <div><h1>{item.title}</h1><div className={s.count}>{item.nodes.length} nodes · {item.edges.length} links{g.unlinked.length ? ` · ${g.unlinked.length} unlinked` : ''}</div></div>
        <div className={s.mapKey}>
          {proposed.length ? <span className={s.plannedLine}>{proposed.length} proposed{plan ? ` · ${plan}` : ''}</span> : null}
          {anyLines ? <span className={s.keyLines} title="Lines written on the node, and how many have a recorded take.">Lines · voiced</span> : null}
          {item.edges.length ? (
            <><span>→ Direction</span>{item.edges.some((a) => a.type === 'parallel') ? <span>┄ Parallel</span> : null}{item.edges.some((a) => a.type === 'branch') ? <span>⑂ Branches</span> : null}</>
          ) : <span>No recorded order</span>}
        </div>
        <div className={s.tools}>
          <button type="button" className={d.action} onClick={() => briefDialog(ctx, item)}>Brief</button>
          <button type="button" className={d.action} onClick={() => seekDialog(ctx, siblings, key, (mk, id) => { if (mk === key) setChosen(id); else { pendingNode.set(mk, id); ctx.open('questmap', mk); } })}><Icon name="search" /> Find node</button>
          {item.edges.length ? <button type="button" className={d.action} aria-pressed={trace} onClick={() => setTrace((x) => !x)}>Trace path</button> : null}
          <div className={d.pager}>
            <button type="button" onClick={() => setZoom((z) => Math.max(1, z - 0.35))} aria-label="Zoom out">−</button>
            <button type="button" onClick={() => setZoom(1)}>Fit</button>
            <button type="button" onClick={() => setZoom((z) => Math.min(3, z + 0.35))} aria-label="Zoom in">+</button>
          </div>
        </div>
      </div>
      <div className={s.mapScroll}>
        <div className={s.stage}>
          {!item.edges.length ? <div className={s.unordered}><Note>{item.unlinkedNote ?? null}</Note></div> : null}
          <div
            ref={view}
            className={s.viewport}
            tabIndex={0}
            aria-label="Quest graph. Drag to pan, plus and minus to zoom."
            onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button') || !view.current) return; drag.current = [e.clientX, e.clientY, view.current.scrollLeft, view.current.scrollTop]; e.currentTarget.setPointerCapture(e.pointerId); }}
            onPointerMove={(e) => { const st = drag.current; if (st && view.current) { view.current.scrollLeft = st[2] + st[0] - e.clientX; view.current.scrollTop = st[3] + st[1] - e.clientY; } }}
            onLostPointerCapture={() => { drag.current = null; }}
            onPointerLeave={() => setHover(null)}
          >
            <div
              ref={board}
              className={[s.network, mode === 'tight' ? s.tight : '', mode === 'index' ? s.indexOnly : ''].join(' ')}
              style={{ ['--cols' as string]: lay.cols, ['--rows' as string]: lay.rows, ['--scale' as string]: zoom }}
            >
              <svg className={s.roads} aria-hidden="true">
                <defs>
                  {(['ink', 'hot', 'prop'] as const).map((c) => (
                    <marker key={c} id={`${uid}-${c}`} markerWidth="7" markerHeight="7" refX="5" refY="3" orient="auto" markerUnits="userSpaceOnUse">
                      <path d="M0,0 L6,3 L0,6 Z" className={s[`end-${c}`]} />
                    </marker>
                  ))}
                </defs>
                <g>
                  {size.w > 0 && g.edges.map((a, i) => {
                    const p = stopBox(a.from, size.w, size.h, lay, mode), q = stopBox(a.to, size.w, size.h, lay, mode);
                    if (!p || !q) return null;
                    const hot = !!focus && (a.from === focus || a.to === focus || (trace && near.has(a.from) && near.has(a.to)));
                    return <path key={i} className={[s.road, a.proposed ? s.prop : '', s[`type-${a.type}`] ?? '', hot ? s.hot : ''].join(' ')} d={roadPath(p, q, size.w, size.h, lay)} markerEnd={`url(#${uid}-${a.proposed ? 'prop' : hot ? 'hot' : 'ink'})`} />;
                  })}
                </g>
              </svg>
              {[...lay.pos].map(([id, [x, y]]) => {
                const n = g.at(id);
                if (!n) return null;
                const ext = g.external.get(id);
                const label = sub(n, ext);
                const index = item.nodes.indexOf(n);
                const st = lines ? lineStats(n, item, byKey, lines.rows) : null;
                return (
                  <button
                    key={id}
                    type="button"
                    data-role="l2-quest-station"
                    className={[s.station, n.state === 'proposed' ? s.dashed : '', ext ? s.ext : '', n.kind === 'unlock' ? s.prize : '', near.has(id) && id !== node ? s.near : '', trace && !near.has(id) ? s.faint : ''].join(' ')}
                    style={{ left: `${((x + 0.5) / lay.cols) * 100}%`, top: `${((y + 0.5) / lay.rows) * 100}%` }}
                    aria-pressed={id === node}
                    aria-label={`${n.title} · ${label} · ${n.state}`}
                    title={`${n.title}\n${label} · ${n.state}`}
                    onClick={() => pick(id)}
                    onPointerEnter={() => setHover(id)}
                    onFocus={() => setHover(id)}
                    onBlur={() => setHover(null)}
                  >
                    <span className={s.stopId}>{ext ? '↗' : two(index + 1)}</span>
                    <span className={s.stopHead}>{label}<StateFlag state={n.state} /></span>
                    <b>{shortTitle(n)}</b>
                    {st ? <span className={s.stopLines} title={`${st.n} lines written · ${st.voiced} with a recorded take · speaker voice cast for ${st.cast}. Lines are edited on L3.`}><span>Lines {st.n} · voiced {st.voiced}</span></span> : null}
                  </button>
                );
              })}
            </div>
          </div>
          {g.unlinked.length && item.edges.length ? (
            <div className={s.apart}>
              <small>No links<br />{g.unlinked.length} nodes</small>
              {g.unlinked.map((id) => {
                const n = g.at(id);
                return n ? (
                  <button key={id} type="button" className={s.apartNode} aria-pressed={id === node} title={`${n.title} · ${n.state}`} onClick={() => setChosen(id)}>
                    <StateFlag state={n.state} /><b>{n.title}</b>
                  </button>
                ) : null;
              })}
            </div>
          ) : null}
        </div>
      </div>
      {node && g.at(node) ? (
        <div className={[s.detail, lay.rows <= 2 ? s.tallDetail : ''].join(' ')}>
          <QuestDetail ctx={ctx} item={item} g={g} n={g.at(node) as QNode} maps={byKey} dialogue={l1s.dialogue} room={l1s.room} onPick={pick} />
        </div>
      ) : null}
    </div>
  );
}
