'use client';

/**
 * The map stage: a `Scene` under one view (centre + pixels per unit). Drag pans and coasts, the wheel or two
 * fingers zoom at the pointer, double click steps in, + - 0 and the arrow keys (Shift: further) work from the keyboard, and a marker or place reached with Tab is brought into
 * view. The scale bar follows the zoom; the locator shows which part of the whole is on screen and moves there when
 * clicked. Names and markers keep their size; only geometry scales. Reduced motion: no coasting, no glide.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { focusNear, useFloorKeys } from '../keys';
import type { DeskContext } from './L2Page';
import { metres, scaleLength, type Pt } from './mapGeometry';
import { clampView, fitView, homeView, showsAll, zoomAt, type Bounds, type Scene, type Shot, type View } from './MapPieceScene';
import { human } from './parts';
import s from './MapPieceStage.module.css';
import { Tooltip } from '@/components/ui/Tooltip';

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const LOCATOR = 132;
/** How much of the view one arrow key moves, and with Shift. */
const STEP = 0.15, FAR = 0.45;
/** Before the stage is measured (and where nothing measures it): a usual stage. */
const START = { w: 900, h: 540 };

interface Drag { id: number; x: number; y: number; from: View; moved: boolean; vx: number; vy: number; at: number }

/** The view with its physics. `view` is null until someone moves it, so the opening view follows the stage's size. */
function useView(scene: Scene) {
  const el = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(START);
  const [moved, setMoved] = useState<View | null>(null);
  const [dragging, setDragging] = useState(false);
  const view = useMemo(() => moved ?? homeView(scene, size), [moved, scene, size]);
  const live = useRef({ view, size, scene });
  useEffect(() => { live.current = { view, size, scene }; });
  const frame = useRef(0);
  const drag = useRef<Drag | null>(null);
  const suppress = useRef(false);
  /** Where each finger is: two of them zoom at the point between them. The stage takes every touch, so the browser does not. */
  const fingers = useRef(new Map<number, Pt>());
  /** Where a glide is heading: the next arrow press goes on from there, so quick presses add up. */
  const goal = useRef<View | null>(null);
  const stop = useCallback(() => { cancelAnimationFrame(frame.current); goal.current = null; }, []);
  const set = useCallback((v: View) => { const l = live.current; const c = clampView(v, l.scene, l.size); l.view = c; setMoved(c); }, []);

  /** Ease to a view (a jump with reduced motion). */
  const glide = useCallback((to: View) => {
    stop();
    const l = live.current, a = l.view, b = clampView(to, l.scene, l.size);
    if (reduced()) { set(b); return; }
    goal.current = b;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 240), e = 1 - (1 - p) ** 3;
      set({ x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, k: a.k * (b.k / a.k) ** e });
      if (p < 1) frame.current = requestAnimationFrame(step);
      else goal.current = null;
    };
    frame.current = requestAnimationFrame(step);
  }, [set, stop]);
  const pan = (dx: number, dy: number) => { const l = live.current, v = goal.current ?? l.view; glide({ ...v, x: v.x + (dx * l.size.w) / v.k, y: v.y + (dy * l.size.h) / v.k }); };

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(([e]) => { if (e.contentRect.width > 0) setSize({ w: e.contentRect.width, h: e.contentRect.height }); });
    ro?.observe(node);
    // The wheel zooms the map instead of scrolling: React's wheel listener is passive, so this one is added by hand.
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      stop();
      const r = node.getBoundingClientRect(), l = live.current;
      set(zoomAt(l.view, Math.exp(-e.deltaY * (e.deltaMode ? 0.04 : 0.0016)), e.clientX - r.left, e.clientY - r.top, l.scene, l.size));
    };
    node.addEventListener('wheel', wheel, { passive: false });
    const frames = frame;
    return () => { ro?.disconnect(); node.removeEventListener('wheel', wheel); cancelAnimationFrame(frames.current); };
  }, [set, stop]);

  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest('[data-still]')) return;
      stop();
      suppress.current = false;
      // The first finger starts afresh: a press that ended outside the stage leaves nothing behind.
      if (e.isPrimary) fingers.current.clear();
      fingers.current.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.current.size > 1) { drag.current = null; suppress.current = true; setDragging(false); return; }
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: live.current.view, moved: false, vx: 0, vy: 0, at: e.timeStamp };
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const f = fingers.current;
      if (f.size === 2 && f.has(e.pointerId)) {
        const span = () => { const [a, b] = [...f.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
        const was = span();
        f.set(e.pointerId, [e.clientX, e.clientY]);
        const now = span(), r = e.currentTarget.getBoundingClientRect(), l = live.current;
        const v = { ...l.view, x: l.view.x - (now.x - was.x) / l.view.k, y: l.view.y - (now.y - was.y) / l.view.k };
        set(zoomAt(v, now.d / Math.max(1, was.d), now.x - r.left, now.y - r.top, l.scene, l.size));
        return;
      }
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.moved) {
        if (Math.hypot(dx, dy) < 5) return;
        stop(); d.moved = true; suppress.current = true; setDragging(true);
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      const dt = Math.max(1, e.timeStamp - d.at), prev = live.current.view;
      const to = { ...d.from, x: d.from.x - dx / d.from.k, y: d.from.y - dy / d.from.k };
      d.vx = 0.7 * ((to.x - prev.x) / dt) + 0.3 * d.vx; d.vy = 0.7 * ((to.y - prev.y) / dt) + 0.3 * d.vy; d.at = e.timeStamp;
      set(to);
    },
    onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
      fingers.current.delete(e.pointerId);
      const d = drag.current;
      drag.current = null;
      setDragging(false);
      if (!d?.moved || e.timeStamp - d.at > 60 || reduced()) return;
      const v0 = Math.hypot(d.vx, d.vy) * live.current.view.k, cap = v0 > 2.5 ? 2.5 / v0 : 1;
      let vx = d.vx * cap, vy = d.vy * cap, last = performance.now();
      const coast = (t: number) => {
        const dt = Math.min(32, Math.max(0, t - last)); last = Math.max(last, t);
        const v = live.current.view;
        set({ ...v, x: v.x + vx * dt, y: v.y + vy * dt });
        const f = 0.994 ** dt; vx *= f; vy *= f;
        if (Math.hypot(vx, vy) * v.k > 0.03) frame.current = requestAnimationFrame(coast);
      };
      frame.current = requestAnimationFrame(coast);
    },
    onPointerCancel: (e: PointerEvent<HTMLDivElement>) => { fingers.current.delete(e.pointerId); drag.current = null; setDragging(false); },
    /** A drag that ended over a place is not a click on it. */
    onClickCapture: (e: MouseEvent) => { if (suppress.current) { suppress.current = false; e.preventDefault(); e.stopPropagation(); } },
    onDoubleClick: (e: MouseEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('button')) return;
      const r = e.currentTarget.getBoundingClientRect(), l = live.current;
      glide(zoomAt(l.view, 1.8, e.clientX - r.left, e.clientY - r.top, l.scene, l.size));
    },
  };
  const zoom = (f: number) => { const l = live.current; glide(zoomAt(l.view, f, l.size.w / 2, l.size.h / 2, l.scene, l.size)); };
  return { el, size, view, dragging, handlers, glide, zoom, pan, fit: () => glide(homeView(scene, size)), whole: () => glide(fitView(scene.all, size)) };
}

/** Focus that came from the keyboard; a press on a place must not move the map away under the pointer. */
const tabbed = (e: FocusEvent<HTMLElement>) => e.currentTarget.matches(':focus-visible');

export interface StageProps {
  ctx: DeskContext;
  scene: Scene;
  name: string;
  showShots: boolean;
  chip: ReactNode;
  /** The plan's markers, drawn by the caller in stage pixels; `reach` brings one into view when Tab lands on it. */
  marks?: (at: (p: Pt) => { left: number; top: number }, k: number, reach: (p: Pt) => (e: FocusEvent<HTMLElement>) => void) => ReactNode;
}

export default function MapPieceStage({ ctx, scene, name, showShots, chip, marks }: StageProps) {
  const { el, size, view, dragging, handlers, glide, zoom, pan, fit, whole } = useView(scene);
  const arrow = (dx: number, dy: number) => (focusNear(el.current) ? () => pan(dx, dy) : undefined);
  useFloorKeys({ scopes: ['map', 'room', 'item'], surfaces: { item: 'questmap' } }, {
    'questmap.zoomIn': () => zoom(1.5), 'questmap.zoomOut': () => zoom(1 / 1.5), 'questmap.fit': fit,
    // While focus is on the map or nowhere: elsewhere (the notes beside it) the arrows keep scrolling.
    get 'questmap.up'() { return arrow(0, -STEP); }, get 'questmap.down'() { return arrow(0, STEP); }, get 'questmap.left'() { return arrow(-STEP, 0); }, get 'questmap.right'() { return arrow(STEP, 0); },
    get 'questmap.upFar'() { return arrow(0, -FAR); }, get 'questmap.downFar'() { return arrow(0, FAR); }, get 'questmap.leftFar'() { return arrow(-FAR, 0); }, get 'questmap.rightFar'() { return arrow(FAR, 0); },
  });
  const [seen, setSeen] = useState<Readonly<Record<string, boolean>>>({});
  /** How often a failed picture was asked for again: a new number mounts a new image, which loads anew. */
  const [asked, setAsked] = useState(0);
  const again = () => { setSeen((v) => Object.fromEntries(Object.entries(v).filter(([, ok]) => ok))); setAsked((n) => n + 1); };
  const waiting = showShots && scene.shots.some((x) => seen[x.file] === undefined), broken = scene.shots.some((x) => seen[x.file] === false);
  const { k } = view;
  /** Another step this way still changes something. */
  const can = (f: number) => Math.abs(zoomAt(view, f, size.w / 2, size.h / 2, scene, size).k / k - 1) > 0.001;
  const at = ([x, y]: Pt) => ({ left: (x - view.x) * k + size.w / 2, top: (y - view.y) * k + size.h / 2 });
  const box = (b: Bounds): CSSProperties => ({ ...at([b[0], b[1]]), width: (b[2] - b[0]) * k, height: (b[3] - b[1]) * k });
  const world = `translate(${size.w / 2 - view.x * k} ${size.h / 2 - view.y * k}) scale(${k})`;
  const inside = (p: { left: number; top: number }, m = 30) => p.left > m && p.top > 14 && p.left < size.w - m && p.top < size.h - 14;
  const len = scaleLength((size.w / k) * 0.75);
  const step = scene.kind === 'plan' ? scaleLength(size.w / k / 1.6) : 0;
  const lines = useMemo(() => {
    if (!step || !scene.play) return '';
    const [x0, y0, x1, y1] = scene.play;
    let d = '';
    for (let x = x0 + step; x < x1; x += step) d += `M${x} ${y0}V${y1}`;
    for (let y = y0 + step; y < y1; y += step) d += `M${x0} ${y}H${x1}`;
    return d;
  }, [step, scene.play]);
  /** A place reached with the keyboard comes into view. */
  const reveal = (p: Pt) => { if (!inside(at(p), 60)) glide({ ...view, x: p[0], y: p[1] }); };
  const some = scene.areas.some((a) => a.on);
  const [aw, ah] = [scene.all[2] - scene.all[0], scene.all[3] - scene.all[1]];
  /** The capture of the whole city lies under everything; the captures of this place on top of it. */
  const full = (x: Shot) => scene.kind === 'city' && (!!x.base || x.box[2] - x.box[0] >= aw * 0.98);
  const base = showShots ? scene.shots.find(full) : undefined;
  const shot = (x: Shot) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img key={`${x.file}${seen[x.file] ? '' : asked}`} className={s.shot} data-own={(scene.kind === 'city' && !full(x)) || undefined} style={box(x.box)} src={ctx.media(x.file)} alt={x.base ? 'The whole city from above, rendered by the game' : `${name} from above, rendered by the game, no combat`} draggable={false} onLoad={() => setSeen((v) => ({ ...v, [x.file]: true }))} onError={() => setSeen((v) => ({ ...v, [x.file]: false }))} />
  );
  const part = scene.kind === 'city' && scene.home[2] - scene.home[0] < aw * 0.98;
  const lw = aw >= ah ? LOCATOR : (LOCATOR * aw) / ah, lh = (lw * ah) / aw;

  return (
    <div ref={el} className={s.stage} data-role="l2-map-stage" data-drag={dragging || undefined} role="group" tabIndex={0} aria-label={`Map of ${name}. Drag or use the arrow keys to move, scroll or press plus and minus to zoom, zero to fit.`} {...handlers}>
      <svg className={s.layer} aria-hidden="true">
        <g transform={world}>
          {scene.disc && scene.play ? <ellipse className={s.ground} cx={(scene.play[0] + scene.play[2]) / 2} cy={(scene.play[1] + scene.play[3]) / 2} rx={(scene.play[2] - scene.play[0]) / 2} ry={(scene.play[3] - scene.play[1]) / 2} />
            : scene.play ? <><rect className={s.ground} x={scene.play[0]} y={scene.play[1]} width={scene.play[2] - scene.play[0]} height={scene.play[3] - scene.play[1]} /><path className={s.grid} d={lines} /></> : null}
          {base ? null : scene.areas.map((a, i) => <path key={a.id} className={[s.area, s[`a${i % 5}`] ?? ''].join(' ')} d={a.path} />)}
          {scene.edges.map((e, i) => <line key={i} className={s.road} data-here={e.here || undefined} x1={e.a[0]} y1={e.a[1]} x2={e.b[0]} y2={e.b[1]} />)}
        </g>
      </svg>
      {/* Survey captures are game renders served as-is; next/image would re-encode them. */}
      {showShots ? scene.shots.filter(full).map(shot) : null}
      {base && some ? <svg className={s.layer} aria-hidden="true"><g transform={world}>{scene.areas.filter((a) => !a.on).map((a) => <path key={a.id} className={s.veil} d={a.path} />)}</g></svg> : null}
      {showShots ? scene.shots.filter((x) => !full(x)).map(shot) : null}
      <svg className={s.layer} aria-hidden="true">
        <g transform={world}>
          {scene.areas.map((a) => <path key={a.id} className={s.edge} data-on={a.on || undefined} d={a.edge} />)}
          {scene.play && showShots && scene.shots.length ? <rect className={s.play} x={scene.play[0]} y={scene.play[1]} width={scene.play[2] - scene.play[0]} height={scene.play[3] - scene.play[1]} /> : null}
          {scene.gap ? <line className={s.gap} x1={scene.gap.a[0]} y1={scene.gap.a[1]} x2={scene.gap.b[0]} y2={scene.gap.b[1]} /> : null}
        </g>
      </svg>
      {scene.pieces.map((p, i) => {
        const wide = (p.box[2] - p.box[0]) * k;
        // A place that fills the view is the ground one stands on: a stray click on it must not leave the page.
        const under = wide > size.w * 0.7 || (p.box[3] - p.box[1]) * k > size.h * 0.9 && wide > size.w * 0.3;
        return <button key={`${p.key}${i}`} type="button" className={s.place} data-dense={wide < 130 || scene.pieces.findIndex((x) => x.key === p.key) !== i || undefined} data-under={under || undefined} style={box(p.box)} aria-label={`Open ${p.name}`} onClick={() => ctx.open('zone', p.key)} onFocus={(e) => tabbed(e) && reveal([(p.box[0] + p.box[2]) / 2, (p.box[1] + p.box[3]) / 2])}><span>{p.name}</span></button>;
      })}
      {scene.areas.map((a) => { const p = at(a.at); return inside(p, 44) ? <span key={a.id} className={s.tag} data-on={a.on || undefined} style={p}>{`${a.name} zone`}</span> : null; })}
      {marks?.(at, k, (p) => (e) => { if (tabbed(e)) reveal(p); })}
      {scene.nodes.map((n) => (
        <button key={n.id} type="button" className={s.node} style={at(n.at)} aria-current={n.here ? 'true' : undefined} onClick={() => { if (!n.here) ctx.open('zone', n.id); }} onFocus={(e) => tabbed(e) && reveal(n.at)}>
          <b>{n.name}</b>{n.here ? <small>This zone</small> : n.type ? <small>{human(n.type)}</small> : null}
        </button>
      ))}
      <div className={s.chip} data-still="">{chip}{broken ? <span role="status">A picture could not be loaded. <button type="button" onClick={again}>Try again</button></span> : waiting ? <span role="status">{'Loading the pictures\u2026'}</span> : null}</div>
      <div className={s.zoom} data-still="">
        <button type="button" disabled={!can(1 / 1.5)} onClick={() => zoom(1 / 1.5)} aria-label="Zoom out">{'\u2212'}</button>
        <button type="button" onClick={fit}>{part ? 'This place' : 'Fit'}</button>
        {part ? <button type="button" onClick={whole}>Whole city</button> : null}
        <button type="button" disabled={!can(1.5)} onClick={() => zoom(1.5)} aria-label="Zoom in">+</button>
      </div>
      {scene.unit ? <div className={s.scale} data-still="" style={{ ['--len' as string]: `${len * k}px` }} role="img" aria-label={`Scale bar ${metres(len)}`}><i /><span>{metres(len)}</span></div> : null}
      {showsAll(view, scene, size) ? null : (
        <Tooltip content="Where you are on the whole map. Click to move there." multiline>
        <button
          type="button" className={s.locator} data-still="" data-role="l2-map-locator" style={{ width: lw, height: lh }}
          aria-label="Locator: the part on screen within the whole map. Press Enter to show everything."
          onClick={(e) => {
            if (!e.detail) { whole(); return; }
            const r = e.currentTarget.getBoundingClientRect();
            glide({ ...view, x: scene.all[0] + ((e.clientX - r.left) / r.width) * aw, y: scene.all[1] + ((e.clientY - r.top) / r.height) * ah });
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {base ? <img src={ctx.media(base.file, { w: LOCATOR })} alt="" draggable={false} /> : null}
          <svg viewBox={`${scene.all[0]} ${scene.all[1]} ${aw} ${ah}`} preserveAspectRatio="none" aria-hidden="true">
            {base ? null : scene.areas.map((a, i) => <path key={a.id} className={[s.area, s[`a${i % 5}`] ?? ''].join(' ')} d={a.path} />)}
            {scene.nodes.map((n) => <circle key={n.id} cx={n.at[0]} cy={n.at[1]} r={aw / 40} />)}
            <rect className={s.here} x={view.x - size.w / 2 / k} y={view.y - size.h / 2 / k} width={size.w / k} height={size.h / k} />
          </svg>
        </button>
        </Tooltip>
      )}
    </div>
  );
}
