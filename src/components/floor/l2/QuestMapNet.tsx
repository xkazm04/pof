'use client';

/**
 * The route map of a story map with links: a stop per linked node, a road per sourced edge (proposed ones dashed).
 * Pointing at a stop, or going to it with the arrow keys, lights its roads; Trace path lights everything up- and downstream; dragging pans. Edge geometry
 * is computed from the layout and the board size (one ResizeObserver), never read back from the DOM.
 */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { focusNear, useFloorKeys } from '../keys';
import { two } from '../media/format';
import type { LineStats } from './checklist';
import { nearest, type Way } from './graph/move';
import { count } from '../hall/format';
import { StateFlag, human, stateLook } from './parts';
import { nodeMode, reach, roadPath, stopBox, titleParts, type Layout, type QGraph, type QNode, type QuestMapItem } from './questGraph';
import s from './QuestMap.module.css';
import { Tooltip } from '@/components/ui/Tooltip';

function sub(n: QNode, ext?: { title: string }): string {
  if (ext) return ext.title;
  if (n.kind === 'unlock') return human(n.title.split(':')[0]);
  return titleParts(n).stage ?? (n.kind === 'beat' && n.order ? `Beat ${n.order}` : human(n.kind));
}

export default function QuestMapNet({ item, g, lay, node, trace, zoom, stats, onPick: pick, onZoom }: {
  item: QuestMapItem; g: QGraph; lay: Layout; node: string | null; trace: boolean; zoom: number; stats: (n: QNode) => LineStats | null; onPick: (id: string) => void;
  /** A step in or out, or 0 for the whole map. */
  onZoom: (step: 1 | -1 | 0) => void;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const board = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const stops = useRef(new Map<string, HTMLElement>());
  const drag = useRef<[number, number, number, number] | null>(null);
  const uid = useId().replace(/[^a-zA-Z0-9-]/g, '');
  useEffect(() => {
    const el = board.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // A stop chosen elsewhere (What follows, Find a beat) comes into sight; only this box moves, never the page's frame.
  const last = useRef(node);
  useEffect(() => {
    if (last.current === node) return;
    last.current = node;
    const box = view.current, el = node ? stops.current.get(node) : undefined;
    if (!box || !el) return;
    const a = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    const by = (from: number, to: number, lo: number, hi: number) => (from < lo ? from - lo : Math.max(0, to - hi));
    const left = by(a.left, a.right, b.left, b.right), top = by(a.top, a.bottom, b.top, b.bottom);
    if (left || top) box.scrollTo?.({ left: box.scrollLeft + left, top: box.scrollTop + top });
  }, [node]);
  const focus = hover ?? node;
  const near = useMemo(() => {
    if (!focus) return new Set<string>();
    if (trace) return reach(g, focus);
    const set = new Set([focus]);
    for (const e of g.edges) if (e.from === focus || e.to === focus) { set.add(e.from); set.add(e.to); }
    return set;
  }, [g, focus, trace]);
  const mode = nodeMode(size.w, size.h, lay);
  // One stop takes Tab (the last one visited, else the chosen one); the arrows go from stop to stop, as on a diagram.
  const [visited, setVisited] = useState<string | null>(null);
  const ids = [...lay.pos.keys()].filter((id) => g.at(id));
  const tabStop = [visited, node, ids[0]].find((id) => id && ids.includes(id));
  const boxes = useMemo(() => Object.fromEntries([...lay.pos].map(([id, [x, y]]) => [id, { x: x * 200, y: y * 100, w: 150, h: 70 }])), [lay]);
  const arrow = (way: Way) => (focusNear(view.current) ? () => {
    const from = ids.find((id) => stops.current.get(id) === document.activeElement);
    const to = from ? nearest(boxes[from], boxes, way, from) : tabStop;
    if (to) stops.current.get(to)?.focus();
  } : undefined);
  useFloorKeys({ scopes: ['map', 'room', 'item'], surfaces: { item: 'diagram' } }, {
    'diagram.zoomIn': () => onZoom(1), 'diagram.zoomOut': () => onZoom(-1), 'diagram.fit': () => onZoom(0),
    get 'diagram.up'() { return arrow('up'); }, get 'diagram.down'() { return arrow('down'); }, get 'diagram.left'() { return arrow('left'); }, get 'diagram.right'() { return arrow('right'); },
  });
  return (
    <div
      ref={view}
      className={s.viewport}
      tabIndex={0}
      role="group"
      aria-label="Quest graph. Arrow keys go from stop to stop, drag to pan, plus and minus to zoom."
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
          const st = stats(n), voice = st ? `${count(st.n, 'line')}, ${st.voiced} with a final voice` : '';
          const name = titleParts(n);
          return (
            <Tooltip key={id} content={[name.name, name.rest].filter(Boolean).join(': ')} multiline>
            <button
              ref={(el) => { if (el) stops.current.set(id, el); else stops.current.delete(id); }}
              type="button"
              data-role="l2-quest-station"
              className={[s.station, n.state === 'proposed' ? s.dashed : '', ext ? s.ext : '', n.kind === 'unlock' ? s.prize : '', near.has(id) && id !== node ? s.near : '', trace && !near.has(id) ? s.faint : ''].join(' ')}
              style={{ left: `${((x + 0.5) / lay.cols) * 100}%`, top: `${((y + 0.5) / lay.rows) * 100}%` }}
              tabIndex={id === tabStop ? 0 : -1}
              aria-pressed={id === node}
              aria-label={[name.name, label, g.design ? '' : stateLook(n.state).look.word, voice].filter(Boolean).join(' · ')}
              onClick={() => pick(id)}
              onPointerEnter={() => setHover(id)}
              onFocus={() => { setHover(id); setVisited(id); }}
              onBlur={() => setHover(null)}
            >
              <span className={s.stopId}>{ext ? '↗' : two(index + 1)}</span>
              <span className={s.stopHead}>{label}{g.design ? null : <StateFlag state={n.state} />}</span>
              <b>{name.name}</b>
              {name.rest && mode === 'full' ? <small>{name.rest}</small> : null}
              {voice ? <span className={s.stopLines}><span>{voice}</span></span> : null}
            </button>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}
