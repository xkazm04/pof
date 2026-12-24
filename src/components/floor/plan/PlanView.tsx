'use client';

/**
 * L0, the plan (owner-approved A/1 "Porcelain Maquette"): the drafted building with the Hall in the centre, rooms on
 * growth lots, wing signs, and three zoom levels with hysteresis (Overview folds rooms into their groups, Plan shows
 * each room with its symbol, Detail drops the symbol for content). No minimap at any level (owner).
 *
 * The building is drawn once per resting zoom; `useView` moves it with one transform, `useGestures` feeds it. What a
 * tile says is fitted by measured text, so nothing on it is ever cut.
 */
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Ref } from 'react';
import { preload } from 'react-dom';
import p from './Plan.module.css';
import type { Lot } from './draft';
import { SLAB, cellRect, fitView, overlaps, phoneViews, type Level, type Rect, type Size, type View } from './geometry';
import { SIGN, signRect, signSpots } from './signs';
import { HallCell, type HallFig } from './HallCell';
import { GroupTile } from './GroupTile';
import { PlanTip } from './PlanTip';
import { PlanPlate } from './PlanPlate';
import { RoomTile } from './RoomTile';
import { Site } from './Site';
import { DemoTag } from './bars';
import { firstAttention, type Attention } from './attention';
import { useSeen } from './seen';
import type { TipSite } from './tipPlace';
import { navigate } from '../shell/route';
import { wholeShared } from '@/lib/floor/sharedNote';
import type { HallKind } from '@/lib/floor/url';
import { nextStop, stops } from './nav';
import { SurfaceBoundary } from '../l2/SurfaceBoundary';
import { snapshotFor, type Snapshot } from './snapshot';
import { useGestures } from './useGestures';
import { useMeasure } from './useMeasure';
import { reducedMotion, useView } from './useView';
import type { PlanModel } from './model';
import { variantFor, type ArtResolver } from './symbols';
import type { DemoAgent, HallWaiting, Lens } from './types';
import type { FloorL0 } from '@/lib/floor/types';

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
  toast?: { text: string; n: number } | null;
  handle: Ref<PlanHandle>;
  onOpenRoom: (id: string, rect: DOMRect | null) => void;
  onOpenHall: (fig: HallFig) => void;
  onLot: (lot: Lot, rect: DOMRect) => void;
  onLevel: (l: Level) => void;
  onZoom: (ratio: number) => void;
  onWingFocus: (g: string | null) => void;
  onDemoOff: () => void;
  /** The owner is reaching for a room (hover or focus rests on it): read it ahead. */
  onIntent?: (room: string) => void;
  /** The Hall's queue for the owner; absent until it is read. */
  waiting?: HallWaiting;
  /** The "+" is open: the free lots show. */
  proposing?: boolean;
}

const NAV = '[data-id],[data-fig],[data-group]';
const INTENT_MS = 70, TIP_MS = 520, PEEK_MS = 140;

/**
 * One stage per game: another game's plan opens whole, with its own zoom and its own place for the keyboard. The plan
 * stays mounted behind every room and record, so a fault while drawing it is held here and takes none of them along.
 */
export default function PlanView(props: PlanViewProps) {
  const [attempt, setAttempt] = useState(0);
  return (
    <SurfaceBoundary key={`${props.gameId}:${attempt}`} of={props.model} what="The plan" name={props.l0.meta.title} backTitle="the hall" onBack={() => props.onOpenHall('waiting')} onRetry={() => setAttempt((n) => n + 1)}>
      <Stage {...props} />
    </SurfaceBoundary>
  );
}

function Stage(props: PlanViewProps) {
  const { gameId, l0, model, art, img, demo, lens, wingFocus, handle } = props;
  const { plan, lots, groups, flags, info, sums, asks, hall } = model;
  const stageRef = useRef<HTMLElement>(null), plateRef = useRef<HTMLDivElement>(null), worldRef = useRef<HTMLDivElement>(null), signRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [plate, setPlate] = useState<Rect | null>(null);
  const [plateOff, setPlateOff] = useState(false);
  const [focusId, setFocusId] = useState<string>('fig:waiting');
  const [tip, setTip] = useState<{ id: string; site: TipSite } | null>(null);
  const [ping, setPing] = useState<string | null>(null);
  const [lit, setLit] = useState<string | null>(null);
  /** A wing sign under the pointer or the focus shows which rooms are its own. */
  const [peek, setPeek] = useState<string | null>(null);
  const wing = wingFocus ?? peek;
  const { measure, ready } = useMeasure(stageRef);
  const timers = useRef<{ tip?: number; intent?: number; ping?: number; peek?: number }>({});
  const moving = useRef(false), quiet = useRef(false);
  const live = useRef(props);
  useLayoutEffect(() => { live.current = props; });

  useEffect(() => {
    const st = stageRef.current, pl = plateRef.current;
    // Every browser has ResizeObserver; a test DOM (jsdom) may not: there the stage keeps its first size.
    if (!st || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => {
      const r = { width: st.clientWidth, height: st.clientHeight };
      if (!r.width || !r.height) return;
      setSize((o) => (o && o.width === r.width && o.height === r.height ? o : r));
      if (pl) { const n = { x: pl.offsetLeft, y: pl.offsetTop, w: pl.offsetWidth, h: pl.offsetHeight }; setPlate((o) => (o && o.w === n.w && o.h === n.h && o.x === n.x && o.y === n.y ? o : n)); }
    });
    ro.observe(st);
    if (pl) ro.observe(pl);
    return () => ro.disconnect();
  }, []);

  // The signs hang where they cost the building least: tried on the side walls first, then on roof and floor.
  const layout = useMemo(() => {
    const stage = size ?? { width: 1440, height: 750 }, name = (g: string) => info.get(g)?.label ?? g;
    const tries = [0.7, 0, -0.7].map((side) => { const signs = signSpots(plan, SLAB, side, name); return { signs, fit: fitView(plan, signs, stage, plate) }; });
    const best = tries.reduce((a, b) => (b.fit.k > a.fit.k * 1.03 ? b : a));
    // A lot under a sign, under the plate or cut by the stage's edge is not offered.
    // A phone is judged by the same whole-building fit, though it rests closer.
    const taken = [...best.signs.map((s) => signRect(s, best.fit)), ...(plate ? [plate] : [])];
    const open = lots.filter((l) => {
      const q = cellRect({ x: l.x, y: l.y, w: 1, h: 1 }, best.fit);
      return l.edge && q.x > -q.w * 0.1 && q.y > -q.h * 0.1 && q.x + q.w * 0.9 < stage.width && q.y + q.h * 0.9 < stage.height && !taken.some((t) => overlaps(q, t));
    });
    const phone = phoneViews(plan, best.fit, stage, plate);
    return { ...best, ...(phone ? { fit: phone.home, whole: phone.whole } : {}), stage, lots: open };
  }, [plan, lots, size, plate, info]);

  // The drawn symbols are asked for with the first render, before their tiles are laid out.
  useMemo(() => { for (const s of sums) preload(art(s.symbol, variantFor(s.state)).src, { as: 'image', fetchPriority: 'high' }); }, [sums, art]);
  const peekWing = useCallback((g: string | null) => {
    window.clearTimeout(timers.current.peek);
    if (g) timers.current.peek = window.setTimeout(() => setPeek(g), PEEK_MS); else setPeek(null);
  }, []);

  const hideTip = useCallback(() => { window.clearTimeout(timers.current.tip); setTip(null); }, []);
  const onRest = useCallback((v: View) => {
    const c = live.current.model.plan;
    setPlateOff(!!plate && [...c.rooms, c.hall].some((r) => overlaps(cellRect(r, v), plate, SLAB * v.k + 4)));
  }, [plate]);
  const onMove = useCallback(() => hideTip(), [hideTip]);
  const { drawn, api } = useView({ world: worldRef, signLayer: signRef, plan, signs: layout.signs, fit: layout.fit, whole: 'whole' in layout ? layout.whole : null, stage: layout.stage, onLevel: props.onLevel, onZoom: props.onZoom, onRest, onMove });
  useGestures(stageRef, api, moving);
  const level = drawn.level;
  // The last snapshot lends its unchanged boxes to the next, so only tiles whose box changed render.
  const [snap, setSnap] = useState<{ of: Snapshot; plan: typeof plan; drawn: typeof drawn }>(() => ({ of: snapshotFor(drawn, plan, groups, null), plan, drawn }));
  let cur = snap.of;
  if (snap.drawn !== drawn || snap.plan !== plan) { cur = snapshotFor(drawn, plan, groups, snap.plan === plan ? snap.of : null); setSnap({ of: cur, plan, drawn }); }

  const agents = useMemo(() => {
    const m = new Map<string, DemoAgent>();
    if (demo) for (const a of l0.hall.workingAgents.demo?.agents ?? []) if (!m.has(a.area)) m.set(a.area, a);
    return m;
  }, [demo, l0]);
  const first = useMemo(() => firstAttention(sums, asks), [sums, asks]);
  const { changes, look } = useSeen(gameId, sums, !props.fixture);

  const stageOf = useRef(layout.stage);
  useLayoutEffect(() => { stageOf.current = layout.stage; });
  const showTip = useCallback((id: string | null) => {
    window.clearTimeout(timers.current.tip); window.clearTimeout(timers.current.intent);
    if (!id) { setTip(null); return; }
    timers.current.intent = window.setTimeout(() => live.current.onIntent?.(id), INTENT_MS);
    timers.current.tip = window.setTimeout(() => {
      const r = plan.rooms.find((x) => x.id === id);
      if (!r || moving.current) return;
      const v = api.view(), rooms = plan.rooms.filter((x) => x !== r).map((x) => cellRect(x, v));
      setTip({ id, site: { anchor: cellRect(r, v), hall: cellRect(plan.hall, v), rooms, stage: stageOf.current } });
    }, TIP_MS);
  }, [plan, api]);
  useEffect(() => { const t = timers.current; return () => { window.clearTimeout(t.tip); window.clearTimeout(t.intent); window.clearTimeout(t.ping); window.clearTimeout(t.peek); }; }, []);

  const levelRef = useRef(level);
  useLayoutEffect(() => { levelRef.current = level; });
  const wingRooms = useCallback((g: string) => plan.rooms.filter((r) => r.group === g), [plan]);
  const focusEl = useCallback((id: string) => { quiet.current = true; focusIn(stageRef.current, id); quiet.current = false; }, []);
  const toggleWing = useCallback((g: string) => {
    const on = live.current;
    if (on.wingFocus === g) { on.onWingFocus(null); api.home(); return; }
    on.onWingFocus(g);
    api.frame(wingRooms(g), levelRef.current === 'detail' ? 2.6 : 1.45);
  }, [api, wingRooms]);

  useImperativeHandle(handle, () => ({
    goLevel: (l) => { if (l !== 'detail' && wingFocus) props.onWingFocus(null); api.goLevel(l); },
    zoomIn: () => api.zoomBy(1.35),
    zoomOut: () => api.zoomBy(1 / 1.35),
    fit: () => { if (wingFocus) props.onWingFocus(null); api.fit(); },
    back: () => {
      if (wingFocus) { props.onWingFocus(null); api.home(); return true; }
      if (api.isZoomed()) { api.home(); return true; }
      return false;
    },
    move: (key) => {
      const st = stageRef.current, here = document.activeElement as HTMLElement | null;
      if (!st) return;
      const list = stops(plan, groups, level === 'overview'), inside = !!here && st.contains(here) && here.matches(NAV);
      const to = inside ? nextStop(list, idOf(here), key) : list.find((s) => s.id === focusId) ?? list[0];
      if (!to) return;
      hideTip();
      setFocusId(to.id);
      const [kind, id] = splitId(to.id), room = kind === 'room' ? plan.rooms.find((r) => r.id === id) : null;
      if (room) api.reveal(room); else if (kind === 'fig' && level !== 'overview') api.reveal(plan.hall);
      focusIn(st, to.id);
    },
    openFocused: () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || !stageRef.current?.contains(el) || !el.matches(NAV)) return false;
      el.click();
      return true;
    },
    toggleWing,
    returnTo: ({ room, hall: toHall }) => {
      const r = room ? plan.rooms.find((x) => x.id === room) : null;
      const id = r ? (level === 'overview' ? `grp:${r.group}` : `room:${r.id}`) : toHall ? 'fig:waiting' : null;
      if (!id) return;
      setFocusId(id);
      setPing(r?.id ?? 'hall');
      if (r) look(r.id);
      if (r && level !== 'overview') api.reveal(r, false); else if (!r) api.reveal(plan.hall, false);
      window.setTimeout(() => focusEl(id), 0);
      window.clearTimeout(timers.current.ping);
      timers.current.ping = window.setTimeout(() => setPing(null), 3000);
    },
  }));

  const openGroup = useCallback((g: string) => {
    if (levelRef.current !== 'overview') return;
    live.current.onWingFocus(g);
    api.frame(wingRooms(g), 1.45);
    const start = [...wingRooms(g)].sort((a, b) => a.y - b.y || a.x - b.x)[0];
    if (!start) return;
    setFocusId(`room:${start.id}`);
    window.setTimeout(() => focusEl(`room:${start.id}`), reducedMotion() ? 0 : 80);
  }, [api, wingRooms, focusEl]);
  const openRoom = useCallback((id: string) => {
    setFocusId(`room:${id}`);
    look(id);
    hideTip();
    const r = plan.rooms.find((x) => x.id === id), st = stageRef.current?.getBoundingClientRect();
    if (!r || !st) return;
    const q = cellRect(r, api.view());
    live.current.onOpenRoom(id, levelRef.current === 'overview' ? null : new DOMRect(st.x + q.x, st.y + q.y, q.w, q.h));
  }, [hideTip, plan, api, look]);
  const openItem = useCallback((item: { kind: HallKind; id: string }) => { hideTip(); navigate({ layer: 'hall', item: { kind: item.kind, id: item.id } }); }, [hideTip]);
  const goFirst = useCallback((a: Attention) => { if (a.problem) openItem({ kind: 'operation', id: a.problem }); else if (a.id) openRoom(a.id); }, [openItem, openRoom]);
  const pointAt = useCallback((a: Attention | null) => setLit(a?.id ?? null), []);
  const openHall = useCallback((fig: HallFig) => { hideTip(); live.current.onOpenHall(fig); }, [hideTip]);
  const onLot = useCallback((lot: Lot, rect: DOMRect) => live.current.onLot(lot, rect), []);
  const onFocusFig = useCallback((f: HallFig, visible: boolean) => {
    setFocusId(`fig:${f}`);
    if (visible && !quiet.current) api.reveal(plan.hall);
  }, [api, plan]);
  const onFocusGroup = useCallback((g: string, visible: boolean) => {
    setFocusId(`grp:${g}`);
    const G = groups.find((x) => x.group === g);
    if (G && visible && !quiet.current) api.reveal(G.rect);
  }, [api, groups]);
  const onFocusRoom = useCallback((id: string, visible: boolean) => {
    setFocusId(`room:${id}`);
    if (!visible || quiet.current) return;
    const r = plan.rooms.find((x) => x.id === id);
    if (r) { api.reveal(r); showTip(id); }
  }, [plan, api, showTip]);

  const tipRoom = tip && level !== 'overview' ? sums.find((s) => s.id === tip.id) : undefined;
  const word = (g: string) => info.get(g)?.label ?? g;
  /** The plan's one tab stop. A room a refresh took away, or a stop the other level draws, hands it to the Hall. */
  const stop = focusId.startsWith('fig:') || stops(plan, groups, level === 'overview').some((x) => x.id === focusId) ? focusId : 'fig:waiting';

  return (
    <main ref={stageRef} className={p.stage} data-ready={size && ready ? 'true' : 'false'}>
      <div className={p.ground} aria-hidden="true" />
      <div ref={worldRef} className={p.world} id="floor-map" data-role="l0-plan" data-level={level} data-lensing={lens ? true : undefined} data-winging={wing ? true : undefined}
        style={{ '--k': drawn.k } as CSSProperties} role="group" aria-roledescription="floor plan" aria-label={`Floor plan of ${l0.meta.title}. Arrow keys move between rooms, Enter opens one, plus and minus zoom, 0 fits.`}>
        <Site plan={plan} lots={layout.lots} armed={props.armedLot} quiet={level === 'overview'} show={!!props.proposing} onLot={onLot} />
        {plan.rooms.map((r) => {
          const f = flags.get(r.id), a = agents.get(r.id), box = cur.rooms[r.id];
          if (!box) return null;
          const lensOn = !!lens && (lens === 'needs' ? !!f?.needs : lens === 'held' ? (f?.held ?? 0) > 0 : lens === 'shared' ? wholeShared(r.s.shared) : r.s.state === lens);
          return (
            <RoomTile key={`${gameId}:${r.id}`} room={r} box={box} measure={measure} groupLabel={word(r.group)} art={art} img={img} flags={f} agent={a} change={changes.get(r.id)}
              lensOn={lensOn} wingOn={wing === r.group} lit={lit === r.id} tabbable={stop === `room:${r.id}`}
              ping={ping === r.id} onOpen={openRoom} onHover={showTip} onFocusRoom={onFocusRoom} />
          );
        })}
        {groups.map((G) => (
          <GroupTile key={`${gameId}:${G.group}`} G={G} info={info.get(G.group) ?? { id: G.group, label: G.group, long: G.group }} box={cur.groups[G.group] ?? NO_BOX} measure={measure} art={art}
            flags={flags} tabbable={stop === `grp:${G.group}`} onOpen={openGroup} onFocusGroup={onFocusGroup} />
        ))}
        <HallCell key={`${gameId}:hall`} gameId={gameId} cell={plan.hall} hall={l0.hall} asOf={l0.asOf} demo={demo} waiting={props.waiting} asks={asks} held={hall.held.length} W={cur.hall.W} H={cur.hall.H} measure={measure} art={art}
          focusFig={stop.startsWith('fig:') ? (stop.slice(4) as HallFig) : null} ping={ping === 'hall'}
          onOpen={openHall} onOpenItem={openItem} onFocusFig={onFocusFig} />
      </div>
      <div ref={signRef} className={p.signs} data-level={level} data-lensing={lens ? true : undefined}>
        {layout.signs.map((w) => (
          <div key={`${gameId}:${w.group}`} className={p.sign} data-role="l0-wing-sign" data-wing={w.group} style={{ width: w.w, height: SIGN.h }}>
            <button type="button" aria-pressed={wingFocus === w.group} aria-label={`${info.get(w.group)?.long ?? w.group} wing, ${w.count} areas. Frames the wing.`} onClick={() => toggleWing(w.group)}
              onPointerEnter={() => peekWing(w.group)} onPointerLeave={() => peekWing(null)} onFocus={() => peekWing(w.group)} onBlur={() => peekWing(null)}>
              <span className={p.wsDot} aria-hidden="true">{word(w.group).charAt(0)}</span>{word(w.group)}<span className={p.wsN}>{w.count}</span>
            </button>
          </div>
        ))}
      </div>
      <PlanPlate ref={plateRef} gameId={gameId} title={l0.meta.title} first={first} fixture={props.fixture} away={plateOff || level === 'detail'} onPoint={pointAt} onGo={goFirst} />
      {demo && (
        <div className={p.demoBanner} data-plate-ui>
          <DemoTag />
          <span>Illustrative agents, invented to show the hall at work. Not live: {l0.hall.workingAgents.value} were working at snapshot.</span>
          <button type="button" onClick={props.onDemoOff}>Turn off</button>
        </div>
      )}
      {tipRoom && tip && <PlanTip s={tipRoom} groupLabel={word(tipRoom.group)} flags={flags.get(tipRoom.id)} problems={model.byRoom.get(tipRoom.id)} agent={agents.get(tipRoom.id)} level={level} art={art} site={tip.site} change={changes.get(tipRoom.id)} />}
      <div className={p.toast} data-on={props.toast ? true : undefined} role="status" aria-live="polite">{props.toast?.text}</div>
      <div className={p.sr} aria-live="polite">{level === 'overview' ? `Overview: the rooms fold into their ${groups.length} groups.` : level === 'detail' ? 'Detail: rooms show their content instead of the symbol.' : 'Plan: every room with its symbol.'}</div>
    </main>
  );
}

const NO_BOX = { cw: 200, ch: 120 };
const splitId = (id: string): [string, string] => { const i = id.indexOf(':'); return [id.slice(0, i), id.slice(i + 1)]; };
const idOf = (el: HTMLElement) => (el.dataset.id ? `room:${el.dataset.id}` : el.dataset.group ? `grp:${el.dataset.group}` : `fig:${el.dataset.fig}`);

function focusIn(stage: HTMLElement | null, id: string) {
  const [kind, key] = splitId(id), attr = kind === 'room' ? 'data-id' : kind === 'grp' ? 'data-group' : 'data-fig';
  stage?.querySelector<HTMLElement>(`[${attr}="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
