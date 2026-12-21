'use client';

/**
 * L0, the plan (owner-approved A/1 "Porcelain Maquette"): the drafted building with the Hall in the centre, rooms on
 * growth lots, wing signs, and three zoom levels with hysteresis (Overview folds rooms into their groups, Plan shows
 * each room with its symbol, Detail drops the symbol for content). No minimap at any level (owner).
 *
 * Pan (drag), zoom (wheel, footer, keys) and level changes run through `useView`: a frame never re-renders React.
 */
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Ref, type RefObject } from 'react';
import p from './Plan.module.css';
import { CW, type Lot } from './draft';
import { cellRect, fitView, signCenter, type Level, type Rect, type Size } from './geometry';
import { HallCell, type HallFig } from './HallCell';
import { GroupTile } from './GroupTile';
import { PlanTip } from './PlanTip';
import { RoomTile } from './RoomTile';
import { Site } from './Site';
import { useView } from './useView';
import type { PlanModel } from './model';
import type { ArtResolver } from './symbols';
import type { DemoAgent, Lens } from './types';
import type { FloorL0 } from '@/lib/floor/types';
import { PlanPlate } from './PlanPlate';
import { DemoTag } from './bars';

export interface PlanHandle {
  goLevel: (l: Level) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
  /** Esc on the plan: the wing, then the zoom. False when there was nothing to undo. */
  back: () => boolean;
  move: (key: string) => void;
  openFocused: () => boolean;
  toggleWing: (g: string) => void;
  /** Back from a room or the Hall: focus and ping what was open. */
  returnTo: (target: { room?: string; hall?: boolean }) => void;
}

export interface PlanViewProps {
  gameId: string;
  l0: FloorL0;
  model: PlanModel;
  art: ArtResolver;
  img: (path: string) => string;
  demo: boolean;
  lens: Lens;
  wingFocus: string | null;
  fixture: boolean;
  armedLot: string | null;
  toast: { text: string; n: number } | null;
  handle: Ref<PlanHandle>;
  onOpenRoom: (id: string, rect: DOMRect | null) => void;
  onOpenHall: (fig: HallFig) => void;
  onLot: (lot: Lot, rect: DOMRect) => void;
  onLevel: (l: Level) => void;
  onZoom: (ratio: number) => void;
  onWingFocus: (g: string | null) => void;
  onDemoOff: () => void;
}

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
const NAV = '[data-id],[data-fig],[data-group]';

export default function PlanView(props: PlanViewProps) {
  const { gameId, l0, model, art, img, demo, lens, wingFocus, handle } = props;
  const { plan, lots, groups, flags, info, sums } = model;
  const stageRef = useRef<HTMLElement>(null);
  const plateRef = useRef<HTMLDivElement>(null);
  const siteG = useRef<SVGGElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [plate, setPlate] = useState<Rect | null>(null);
  const [fonts, setFonts] = useState('');
  const [focusId, setFocusId] = useState<string>('fig:decisions');
  const [tip, setTip] = useState<{ id: string; anchor: Rect } | null>(null);
  const [ping, setPing] = useState<string | null>(null);
  const tipTimer = useRef<number | null>(null);
  const drag = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean; id: number } | null>(null);
  const suppress = useRef(false);
  const [dragging, setDragging] = useState(false);
  const live = useRef(props);
  useLayoutEffect(() => { live.current = props; });

  useEffect(() => {
    const st = stageRef.current, pl = plateRef.current;
    // Every browser has ResizeObserver; a test DOM (jsdom) may not: there the stage keeps its first size.
    if (!st || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => {
      const r = st.getBoundingClientRect();
      setSize((o) => (o && o.width === r.width && o.height === r.height ? o : { width: r.width, height: r.height }));
      if (pl) {
        const q = pl.getBoundingClientRect();
        const next = { x: q.left - r.left, y: q.top - r.top, w: q.width, h: q.height };
        setPlate((o) => (o && Math.abs(o.w - next.w) < 1 && Math.abs(o.h - next.h) < 1 && o.x === next.x && o.y === next.y ? o : next));
      }
    });
    ro.observe(st);
    if (pl) ro.observe(pl);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    let live = true;
    void document.fonts?.ready.then(() => { if (live) setFonts('f'); });
    return () => { live = false; };
  }, []);

  const layout = useMemo(() => {
    const stage = size ?? { width: 1440, height: 750 };
    let wings = plan.wings(lots);
    let v = fitView(plan, wings, stage, plate);
    if (plate) {
      const pb = { x: plate.x - 8, y: plate.y - 8, w: plate.w + 16, h: plate.h + 16 };
      const hit = (w: { x: number; y: number }) => {
        const c = signCenter(plan, w), x = v.tx + c.x * v.k, y = v.ty + c.y * v.k;
        return x - 80 < pb.x + pb.w && x + 80 > pb.x && y - 18 < pb.y + pb.h && y + 18 > pb.y;
      };
      if (wings.some(hit)) { wings = plan.wings(lots, (l) => hit(l)); v = fitView(plan, wings, stage, plate); }
    }
    return { wings, fit: v, stage };
  }, [plan, lots, size, plate]);

  const { snap, api } = useView(stageRef, siteG, {
    plan, groups, wings: layout.wings, fit: layout.fit, stage: layout.stage, fontsKey: fonts, onLevel: props.onLevel, onZoom: props.onZoom,
  });
  const level = snap.level;
  const agents = useMemo(() => {
    const m = new Map<string, DemoAgent>();
    if (demo) for (const a of l0.hall.workingAgents.demo?.agents ?? []) if (!m.has(a.area)) m.set(a.area, a);
    return m;
  }, [demo, l0]);

  const hideTip = useCallback(() => { if (tipTimer.current !== null) window.clearTimeout(tipTimer.current); tipTimer.current = null; setTip(null); }, []);
  const showTip = useCallback((id: string | null, delay = 260) => {
    if (tipTimer.current !== null) window.clearTimeout(tipTimer.current);
    if (!id) { setTip(null); return; }
    tipTimer.current = window.setTimeout(() => {
      const r = plan.rooms.find((x) => x.id === id);
      if (!r || drag.current?.moved) return;
      setTip({ id, anchor: cellRect(r, api.view()) });
    }, delay);
  }, [plan, api]);
  useEffect(() => () => { if (tipTimer.current !== null) window.clearTimeout(tipTimer.current); }, []);

  const levelRef = useRef(level);
  useLayoutEffect(() => { levelRef.current = level; });
  const toggleWing = useCallback((g: string) => {
    const on = live.current;
    if (on.wingFocus === g) { on.onWingFocus(null); api.fit(true); return; }
    on.onWingFocus(g);
    api.frame(plan.rooms.filter((r) => r.group === g), levelRef.current === 'overview' ? 1.45 : 2.6);
  }, [api, plan]);
  const focusEl = useCallback((id: string) => focusIn(stageRef.current, id), []);

  useImperativeHandle(handle, () => ({
    goLevel: (l) => { if (l !== 'detail' && wingFocus) props.onWingFocus(null); hideTip(); api.goLevel(l); },
    zoomIn: () => api.zoomBy(1.35),
    zoomOut: () => api.zoomBy(1 / 1.35),
    fit: () => { if (wingFocus) props.onWingFocus(null); api.fit(true); },
    back: () => {
      if (wingFocus) { props.onWingFocus(null); api.fit(true); return true; }
      if (api.isZoomed()) { api.fit(true); return true; }
      return false;
    },
    move: (key) => {
      const st = stageRef.current;
      if (!st) return;
      const items = [...st.querySelectorAll<HTMLElement>(NAV)].filter((el) => (level === 'overview' ? !el.dataset.id : !el.dataset.group));
      const from = st.contains(document.activeElement) && (document.activeElement as HTMLElement).matches(NAV) ? (document.activeElement as HTMLElement) : items.find((el) => idOf(el) === focusId);
      if (!from) { items[0]?.focus(); return; }
      const c = centre(from);
      let best: { score: number; el: HTMLElement } | null = null;
      for (const el of items) {
        if (el === from) continue;
        const o = centre(el), dx = o.x - c.x, dy = o.y - c.y;
        const along = key === 'ArrowRight' ? dx : key === 'ArrowLeft' ? -dx : key === 'ArrowDown' ? dy : -dy;
        const across = key === 'ArrowRight' || key === 'ArrowLeft' ? Math.abs(dy) : Math.abs(dx);
        if (along <= 4) continue;
        const score = along + across * 2.2;
        if (!best || score < best.score) best = { score, el };
      }
      if (!best) return;
      hideTip();
      const id = idOf(best.el);
      setFocusId(id);
      const room = best.el.dataset.id ? plan.rooms.find((r) => r.id === best.el.dataset.id) : null;
      if (room) api.reveal(room); else if (best.el.dataset.fig) api.reveal(plan.hall);
      best.el.focus({ preventScroll: true });
    },
    openFocused: () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || !stageRef.current?.contains(el) || !el.matches(NAV)) return false;
      el.click();
      return true;
    },
    toggleWing,
    returnTo: ({ room, hall }) => {
      const id = room ? `room:${room}` : hall ? 'fig:decisions' : null;
      if (!id) return;
      setFocusId(id);
      setPing(room ?? 'hall');
      const r = room ? plan.rooms.find((x) => x.id === room) : null;
      if (r && level !== 'overview') api.reveal(r, false);
      window.setTimeout(() => focusEl(room && level === 'overview' ? `grp:${r?.group ?? ''}` : id), 0);
      window.setTimeout(() => setPing(null), 3000);
    },
  }));

  const openGroup = useCallback((g: string) => {
    live.current.onWingFocus(g);
    api.frame(plan.rooms.filter((r) => r.group === g), 1.45);
    window.setTimeout(() => {
      const first = plan.rooms.filter((r) => r.group === g).sort((a, b) => a.y - b.y || a.x - b.x)[0];
      if (first) { setFocusId(`room:${first.id}`); focusEl(`room:${first.id}`); }
    }, reduced() ? 0 : 560);
  }, [api, plan, focusEl]);

  const openRoom = useCallback((id: string) => {
    if (suppress.current || levelRef.current === 'overview') return;
    setFocusId(`room:${id}`);
    hideTip();
    const el = stageRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    live.current.onOpenRoom(id, el?.getBoundingClientRect() ?? null);
  }, [hideTip]);
  const openHall = useCallback((fig: HallFig) => { hideTip(); live.current.onOpenHall(fig); }, [hideTip]);
  const onLot = useCallback((lot: Lot, rect: DOMRect) => live.current.onLot(lot, rect), []);
  const onFocusFig = useCallback((f: HallFig) => setFocusId(`fig:${f}`), []);
  const onFocusGroup = useCallback((g: string) => setFocusId(`grp:${g}`), []);

  const onFocusRoom = useCallback((id: string, visible: boolean) => {
    setFocusId(`room:${id}`);
    if (!visible) return;
    const r = plan.rooms.find((x) => x.id === id);
    if (r) { api.reveal(r); showTip(id, 120); }
  }, [plan, api, showTip]);

  const hc = { x: (plan.hall.x + plan.hall.w / 2) * CW, y: plan.hall.y + plan.hall.h / 2 };
  const stageStyle = { '--k': layout.fit.k, '--tx': layout.fit.tx, '--ty': layout.fit.ty } as CSSProperties;
  const tipRoom = tip && level !== 'overview' ? sums.find((s) => s.id === tip.id) : undefined;

  return (
    <main ref={stageRef} className={p.stage} style={stageStyle} data-ready={size ? 'true' : 'false'} data-zoomed={snap.zoomed || undefined} data-dragging={dragging || undefined}
      onPointerDown={(e) => {
        if (e.button !== 0 || (e.target as Element).closest('[role="tooltip"],[data-plate-ui]')) return;
        const v = api.view();
        drag.current = { x: e.clientX, y: e.clientY, tx: v.tx, ty: v.ty, moved: false, id: e.pointerId };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < 5) return;
        if (!d.moved) { d.moved = true; setDragging(true); hideTip(); try { e.currentTarget.setPointerCapture(d.id); } catch { /* capture is optional */ } }
        api.pan({ k: api.view().k, tx: d.tx + dx, ty: d.ty + dy });
      }}
      onPointerUp={() => {
        if (drag.current?.moved) { suppress.current = true; window.setTimeout(() => { suppress.current = false; }, 0); }
        drag.current = null;
        setDragging(false);
      }}
      onClickCapture={(e) => { if (suppress.current) { e.stopPropagation(); e.preventDefault(); } }}
      onDoubleClick={(e) => {
        if ((e.target as Element).closest('button,[data-lot]')) return;
        const r = e.currentTarget.getBoundingClientRect();
        api.zoomBy(1.6, e.clientX - r.left, e.clientY - r.top);
      }}
      onWheelCapture={hideTip}>
      <WheelZoom target={stageRef} zoom={(f, x, y) => api.zoomBy(f, x, y, false)} />
      <div className={p.ground} aria-hidden="true" />
      <Site plan={plan} lots={lots} armed={props.armedLot} level={level} gRef={siteG} onLot={onLot} />
      <div className={p.world} id="floor-map" data-role="l0-plan" data-level={level} data-lensing={lens ? true : undefined} data-winging={wingFocus ? true : undefined}
        role="group" aria-roledescription="floor plan" aria-label="Floor plan. Arrow keys move between rooms, Enter opens one, plus and minus zoom, 0 fits.">
        {plan.rooms.map((r) => {
          const f = flags.get(r.id), a = agents.get(r.id);
          const cx = (r.x + r.w / 2) * CW, cy = r.y + r.h / 2, dx = hc.x - cx, dy = hc.y - cy, l = Math.hypot(dx, dy) || 1;
          const lensOn = !!lens && (lens === 'blocked' ? r.s.blocked > 0 : lens === 'needs' ? !!f?.needs : lens === 'held' ? (f?.held ?? 0) > 0 : r.s.state === lens);
          return (
            <RoomTile key={`${gameId}:${r.id}`} room={r} box={snap.rooms[r.id]} groupLabel={info.get(r.group)?.label ?? r.group} art={art} img={img}
              flags={f} agent={a} lensOn={lensOn} wingOn={wingFocus === r.group} tabbable={focusId === `room:${r.id}`}
              draft={{ dx: Math.round((dx / l) * 22), dy: Math.round((dy / l) * 22), delay: 70 + Math.min(r.order * 15, 640) }}
              levelIn={level === 'detail'} ping={ping === r.id} onOpen={openRoom} onHover={showTip} onFocusRoom={onFocusRoom} />
          );
        })}
        {groups.map((G) => (
          <GroupTile key={`${gameId}:${G.group}`} G={G} info={info.get(G.group) ?? { id: G.group, label: G.group, long: G.group }} box={snap.groups[G.group]} art={art}
            flags={flags} tabbable={focusId === `grp:${G.group}`} onOpen={openGroup} onFocusGroup={onFocusGroup} />
        ))}
        <HallCell key={`${gameId}:hall`} cell={plan.hall} hall={l0.hall} asOf={l0.asOf} demo={demo} tier={snap.hall.t} narrow={snap.hall.narrow} art={art}
          focusFig={focusId === 'fig:decisions' ? 'decisions' : focusId === 'fig:agents' ? 'agents' : null} ping={ping === 'hall'}
          onOpen={openHall} onFocusFig={onFocusFig} />
        {layout.wings.map((w) => {
          const c = signCenter(plan, w), g = info.get(w.group);
          return (
            <div key={`${gameId}:${w.group}`} className={p.sign} data-role="l0-wing-sign" data-wing={w.group} style={{ '--sx': c.x, '--sy': c.y } as CSSProperties}>
              <button type="button" aria-pressed={wingFocus === w.group} title={`Frame the ${g?.long ?? w.group} wing`} onClick={() => toggleWing(w.group)}>
                <span className={p.wsDot} aria-hidden="true">{(g?.label ?? w.group).charAt(0)}</span>{g?.label ?? w.group} <span className={p.wsN}>{w.count}</span>
              </button>
            </div>
          );
        })}
      </div>
      <PlanPlate ref={plateRef} l0={l0} sums={sums} fixture={props.fixture} />
      {demo && (
        <div className={p.demoBanner} data-plate-ui>
          <DemoTag />
          <span>Illustrative agents, invented to show the hall at work. Not live: {l0.hall.workingAgents.value} were working at snapshot.</span>
          <button type="button" onClick={props.onDemoOff}>Turn off</button>
        </div>
      )}
      {tipRoom && tip && <PlanTip s={tipRoom} groupLabel={info.get(tipRoom.group)?.label ?? tipRoom.group} flags={flags.get(tipRoom.id)} agent={agents.get(tipRoom.id)} level={level} art={art} anchor={tip.anchor} stage={layout.stage} />}
      <div className={p.toast} data-on={props.toast ? true : undefined} role="status" aria-live="polite">{props.toast?.text}</div>
      <div className={p.sr} aria-live="polite">{level === 'overview' ? `Overview: the rooms fold into their ${groups.length} groups.` : level === 'detail' ? 'Detail: rooms show their content instead of the symbol.' : 'Plan: every room with its symbol.'}</div>
    </main>
  );
}

const idOf = (el: HTMLElement) => (el.dataset.id ? `room:${el.dataset.id}` : el.dataset.group ? `grp:${el.dataset.group}` : `fig:${el.dataset.fig}`);
const centre = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };

function focusIn(stage: HTMLElement | null, id: string) {
  const [kind, key] = id.split(':');
  const sel = kind === 'room' ? `[data-id="${CSS.escape(key)}"]` : kind === 'grp' ? `[data-group="${CSS.escape(key)}"]` : `[data-fig="${CSS.escape(key)}"]`;
  stage?.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
}

/** Wheel zoom needs a non-passive listener (React's onWheel is passive and cannot stop the page from scrolling). */
function WheelZoom({ target, zoom }: { target: RefObject<HTMLElement | null>; zoom: (f: number, x: number, y: number) => void }) {
  const live = useRef(zoom);
  useEffect(() => { live.current = zoom; });
  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const on = (e: WheelEvent) => {
      if ((e.target as Element).closest('[role="tooltip"]')) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      live.current(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, [target]);
  return null;
}
