'use client';

/**
 * The Floor Plan v2 root (port WP-U1): header, the layer the address names, footer. Routing reads `g` and `at`
 * through `@/lib/floor/url` (one history model, `shell/route.ts`): the plan, a room (`RoomPage`, `LoreBoard` for the
 * lore, `OwnPlaceLayer` for the Story map and the Combat lab), a record (`L2Page`) or the Hall (`HallApp`). Data comes through one `FloorSource` per game
 * (`shell/sources.ts`); the game's own theme applies through `applyTheme` (Studio dark never applies, decision 4), and
 * until it arrives the page wears the look this game had last time (`shell/paint.ts`).
 *
 * Every layer is memoised, behind its own boundary (`shell/parts`) and, but for the plan, loaded apart (`shell/layers`); every callback it gets
 * keeps its identity (`useStable`), so typing in Find, zooming and messages re-render only the part that shows them. The last room stays mounted, hidden, under its records: Back finds
 * its scroll, its filters and the row that was open.
 */
import { STALE_ROOM, STALE_TITLE } from '@/lib/game-net/place';
import { inStudies, STUDIES, STUDIES_ROOM, STUDIES_TITLE, studyOf } from '@/lib/studies/list';
import { PlaceLink } from '@/components/floor/shared/PlaceLink';
import netStyles from '@/components/floor/net/GameNet.module.css';
import { Activity, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import './tokens/tokens.generated.css';
import styles from './FloorApp.module.css';
import { applyTheme } from './tokens/applyTheme';
import { PageNotice } from './shell/PageNotice';
import type { ProposeAt } from './shell/ProposeMenu';
import { DeviceBand } from './shell/devices/DeviceBand';
import { Thoughts, type ThoughtsHandle } from './thoughts/Thoughts';
import { FloorBoot, FloorError, LayerSkeleton } from './shell/Boot';
import { Toast, type ToastHandle } from './shell/Toast';
import { createZoomStore } from './shell/zoomStore';
import { applyPaint, rememberPaint, rememberThemeSwitch, themeSwitchedOff } from './shell/paint';
import { placeTitle, usePageTitle } from './shell/pageTitle';
import { isLoreRecord, useOpenRecord } from './shell/recordName';
import { useStable } from './shell/useStable';
import { hostRoom } from './rooms/model/story';
import { chooseGame, openIn } from './shell/currentGame';
import { useGameTabs } from './shell/games';
import { backsOntoRoom, navigate, navigateBack, navigateUp, parentOf, useFloorAt, useUnreadPlace } from './shell/route';
import { useFloorData } from './shell/sources';
import { useTrouble } from './shell/useTrouble';
import { prefetchRoom } from './data/prefetch';
import { useShellKeys } from './shell/useShellKeys';
import { buildPlanModel } from './plan/model';
import { census } from './plan/summary';
import { artResolver } from './plan/symbols';
import type { PlanHandle } from './plan/PlanView';
import type { HallFig } from './plan/HallCell';
import type { Level } from './plan/geometry';
import type { Lot } from './plan/draft';
import type { Lens } from './plan/types';
import type { FindHandle } from './find/FindDialog';
import type { FindDoc } from './find/findIndex';
import type { LoreSelection } from './lore/LoreBoard';
import { stepOut, useLorePane } from './lore/onePane';
import { RULES_ROOM } from '@/lib/game-status/ruleRoom';
import { loadLayer, RulesLayer, StaleLayer, StudiesLayer, useLayerCode } from './shell/layers';
import { AddMenu, FindDialog, Footer, HallApp, Header, KeysDialog, L2Page, LoreBoard, PlanView, ProposeMenu, RoomPage, ThisPoofDialog } from './shell/parts';
import { isMatter, onePaneNow } from './hall/onePane';
import { OwnPlaceLayer } from './shell/OwnPlaceLayer';
import { useOwnPlace } from './shell/useOwnPlace';
import type { FloorAt, HallKind } from '@/lib/floor/url';
import { wholeShared } from '@/lib/floor/sharedNote';
import { LORE_ROOM, useLoreRoom } from './shell/useLoreRoom';

const RULES_ROOM_AT = { layer: 'room', room: RULES_ROOM } as const;
export interface FloorAppProps {
  /** `null` = not known yet (the server's render, or a link whose game is still being looked up). */
  gameId: string | null;
  title: string;
}
export default function FloorApp({ gameId, title }: FloorAppProps) {
  const [attempt, setAttempt] = useState(0);
  if (!gameId) return <FloorBoot />;
  return <FloorGame key={attempt} gameId={gameId} title={title} onRetry={() => setAttempt((n) => n + 1)} />;
}

function FloorGame({ gameId, title, onRetry }: { gameId: string; title: string; onRetry: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const plan = useRef<PlanHandle>(null);
  const find = useRef<FindHandle>(null);
  const at = useFloorAt();
  const unread = useUnreadPlace();
  const picked = useFloorData(gameId);
  const games = useGameTabs();
  const [themeOn, setThemeOn] = useState(() => !themeSwitchedOff());
  const [demo, setDemo] = useState(false);
  const [lens, setLens] = useState<Lens>(null);
  const [wingFocus, setWingFocus] = useState<string | null>(null);
  const [zoom] = useState(createZoomStore);
  const [keysOpen, setKeysOpen] = useState(false);
  const [thisPoof, setThisPoof] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [propose, setPropose] = useState<ProposeAt | null>(null);
  const [adding, setAdding] = useState<DOMRect | null>(null);
  const thoughts = useRef<ThoughtsHandle>(null);
  const toast = useRef<ToastHandle>(null);
  const [reveal, setReveal] = useState<{ room: string; style: CSSProperties } | null>(null);
  const ok = picked?.ok ? picked : null;
  const trouble = useTrouble(gameId);
  // A theme file that can not be used is named, and the page wears the normal look.
  const themeProblem = trouble.theme ?? ok?.themeError ?? null;
  const theme = themeProblem ? null : ok?.theme ?? null;
  const loaded = !!ok;
  useLayerCode(at, loaded);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    return loaded ? applyTheme(themeOn ? theme : null, el) : applyPaint(gameId, el);
  }, [theme, themeOn, loaded, gameId]);
  useEffect(() => { if (ok?.mode === 'api') rememberPaint(gameId, theme); }, [ok, theme, gameId]);
  // On the plan itself: a refresh that changed only the theme or the source keeps the model, and so the plan's props.
  const l0 = ok?.l0 ?? null;
  const model = useMemo(() => (l0 ? buildPlanModel(l0) : null), [l0]);
  const art = useMemo(() => artResolver(themeOn ? theme : null, (p) => (ok ? ok.source.mediaUrl(gameId, p) : p)), [theme, themeOn, ok, gameId]);
  const img = useCallback((p: string, w: number) => (ok ? ok.source.mediaUrl(gameId, p, { w }) : p), [ok, gameId]);
  const inLore = useLoreRoom(ok?.source ?? null, l0, gameId, at);
  const place = useOwnPlace(at, gameId), { own } = place;
  const inStale = at.layer === 'room' && at.room === STALE_ROOM;
  const study = at.layer === 'room' && inStudies(at.room) ? at.room : undefined;
  // A page that is no room of the plan has its name from here.
  const beside = inStale ? { id: STALE_ROOM, label: STALE_TITLE } : study ? { id: study, label: STUDIES.find((s) => s.id === studyOf(study))?.title ?? STUDIES_TITLE } : undefined;
  const inRules = (at.layer === 'room' || at.layer === 'item') && at.room === RULES_ROOM;
  const roomShown = at.layer === 'room' || inLore || !!own || inRules;
  const loreRecord = inLore && isLoreRecord(at);

  const say = useCallback((text: string) => toast.current?.say(text), []);

  // The plan mounts when it is first needed (a link into a room does not build the plan behind it) and then stays.
  const [planSeen, setPlanSeen] = useState(at.layer === 'plan');
  if (at.layer === 'plan' && !planSeen) setPlanSeen(true);
  const [kept, setKept] = useState<string | null>(null);
  const roomId = at.layer === 'room' && !inLore && !own && !inRules && !beside ? at.room : null;
  if (roomId && kept !== roomId) setKept(roomId);
  // Another game, however it was reached (the switcher, Find, Back): nothing chosen in the last one carries over.
  const [shownGame, setShownGame] = useState(gameId);
  if (shownGame !== gameId) {
    setShownGame(gameId); setLens(null); setWingFocus(null); setDemo(false); setKeysOpen(false); setPropose(null); setAdding(null); setReveal(null); setKept(null);
  }

  // Coming back to the plan from a room or the Hall: focus and ping what was open (Esc and Back alike).
  const lastAt = useRef<FloorAt>(at);
  const [firstAt] = useState(at); // the place the page opened on is there at once; only moving between places fades
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const was = lastAt.current;
    lastAt.current = at;
    if (was === at) return;
    if (at.layer === 'plan') { if (was.layer !== 'plan') plan.current?.returnTo(was.layer === 'hall' ? { hall: true } : { room: was.room }); return; }
    // Focus follows the place: back to the control that opened the record, else into the new layer, never onto the page.
    const from = opener.current;
    if (at.layer === 'room' && was.layer === 'item' && was.room === at.room && from?.isConnected) { from.focus({ preventScroll: true }); return; }
    const el = document.activeElement;
    if (!el || el === document.body || el.closest('[inert]')) root.current?.querySelector<HTMLElement>('[data-current-layer]')?.focus({ preventScroll: true });
  }, [at]);

  const openRoom = useCallback((room: string, rect: DOMRect | null) => {
    const box = root.current?.querySelector(`.${styles.main}`)?.getBoundingClientRect();
    if (rect && box) {
      const style = { '--ct': `${rect.top - box.top}px`, '--cl': `${rect.left - box.left}px`, '--cr': `${box.right - rect.right}px`, '--cb': `${box.bottom - rect.bottom}px` } as CSSProperties;
      setReveal({ room, style });
    } else setReveal(null);
    setKeysOpen(false); setPropose(null);
    navigate({ layer: 'room', room });
  }, []);
  const openHall = useCallback((fig: HallFig) => {
    setKeysOpen(false); setPropose(null);
    navigate(fig === 'agents' ? { layer: 'hall', item: { kind: 'section', id: 'agents' } } : { layer: 'hall' });
  }, []);
  // "Floor Plan" leads to the plan, also from a room that was entered from another room; a record goes one step back.
  const toPlan = useCallback(() => navigateUp({ layer: 'plan' }), []);
  const back = useStable(() => (at.layer === 'item' ? navigateBack(parentOf(at)) : navigateUp({ layer: 'plan' })));
  const upToRoom = useCallback((room: string) => navigateUp({ layer: 'room', room }), []);
  /** Opening pushes one entry; `replace` = stepping between records, which is one place however many steps it takes. */
  const onOpen = useCallback((room: string, kind?: string, key?: string, opts?: { replace?: boolean }) => {
    setReveal(null);
    if (kind && !opts?.replace && document.activeElement instanceof HTMLElement && !document.activeElement.closest('[data-testid="floor-l2"]')) opener.current = document.activeElement;
    navigate(kind && key ? { layer: 'item', room, kind, key } : { layer: 'room', room }, opts?.replace ? 'replace' : 'push');
  }, []);

  const artUrl = useCallback((key: string) => art(key).src, [art]);
  /** A click sideways (side list, mini plan, footer) is a place to come Back to; a step with `[ ]` is not. */
  const onRoom = useCallback((room: string, opts?: { replace?: boolean }) => { setReveal(null); navigate({ layer: 'room', room }, opts?.replace ? 'replace' : 'push'); }, []);
  // A lore selection lives in the address (`at=codex/<kind>:<key>`); selecting replaces, never grows history.
  const onLoreSelect = useStable((sel: LoreSelection | null) => {
    if (at.layer !== 'room' && at.layer !== 'item') return;
    navigate(sel ? { layer: 'item', room: at.room, kind: sel.kind, key: sel.key } : { layer: 'room', room: at.room }, 'replace');
  });
  const switchGame = useStable((id: string) => {
    if (id === gameId) return;
    opener.current = null;
    if (at.layer !== 'hall' && at.layer !== 'plan') navigate({ layer: 'plan' }, 'replace');
    else if (at.layer === 'hall' && at.item) navigate({ layer: 'hall' }, 'replace');
    chooseGame(id);
  });

  const roomNeighbours = useMemo(() => {
    if (!model || !roomShown || (at.layer !== 'room' && at.layer !== 'item')) return null;
    const here = hostRoom(at.room, (id) => model.plan.rooms.some((r) => r.id === id));
    const cur = model.plan.rooms.find((r) => r.id === here);
    if (!cur) return null;
    const list = model.plan.rooms.filter((r) => r.group === cur.group).sort((a, b) => a.y - b.y || a.x - b.x);
    const i = list.indexOf(cur);
    const pick = (r: (typeof list)[number]) => ({ id: r.id, label: r.s.label, symbol: r.s.symbol, state: r.s.state });
    return { group: cur.group, n: list.length, i, prev: pick(list[(i - 1 + list.length) % list.length]), next: pick(list[(i + 1) % list.length]) };
  }, [model, at, roomShown]);
  const roomStep = useCallback((dir: -1 | 1) => {
    const nb = roomNeighbours;
    if (!nb || nb.n < 2 || loreRecord) return;
    setReveal(null);
    navigate({ layer: 'room', room: (dir < 0 ? nb.prev : nb.next).id }, 'replace');
  }, [roomNeighbours, loreRecord]);

  const toggleTheme = useStable(() => {
    if (!theme) return;
    say(themeOn ? 'Showing Poof\u2019s own look. Switch back for the game\u2019s.' : `Showing the game\u2019s own look${theme.label ? `: ${theme.label}` : ''}.`);
    rememberThemeSwitch(!themeOn);
    setThemeOn(!themeOn);
  });
  const toggleDemo = useCallback(() => setDemo((d) => (ok?.l0.hall.workingAgents.demo ? !d : false)), [ok]);
  const onLens = useCallback((l: Lens) => { setLens(l); if (l && zoom.get().level === 'overview') plan.current?.goLevel('plan'); }, [zoom]);
  const openFind = useCallback(() => {
    setKeysOpen(false); setPropose(null); setFindOpen(true);
    void loadLayer('find').then((came) => { if (!came) { setFindOpen(false); say('Find did not load. Reload the page.'); } });
  }, [say]);
  const onFound = useStable((d: FindDoc) => {
    setFindOpen(false);
    setReveal(null);
    openIn(d.g, d.at);
  });
  const sendThought = useCallback(() => { setKeysOpen(false); setPropose(null); setAdding(null); thoughts.current?.open(); }, []);
  const onAdd = useCallback((rect: DOMRect) => {
    setKeysOpen(false); setPropose(null);
    setAdding((a) => (a ? null : rect));
  }, []);
  const onPropose = useCallback((rect: DOMRect, lot?: Lot) => {
    setKeysOpen(false); setAdding(null);
    setPropose((p) => (p && !lot ? null : {
      left: Math.max(10, Math.min(window.innerWidth - 350, lot ? rect.right + 8 : rect.right - 340)),
      top: Math.max(10, Math.min(window.innerHeight - 330, lot ? rect.top : rect.bottom + 8)),
      ...(lot ? { lot: { x: lot.x, y: lot.y } } : {}),
    }));
  }, []);

  const openThisPoof = useCallback(() => { setKeysOpen(false); setPropose(null); setAdding(null); setThisPoof(true); }, []);

  useShellKeys(at, findOpen, inLore, {
    openFind,
    sendThought,
    help: () => toggleKeys(),
    mapBack: () => {
      if (keysOpen) { setKeysOpen(false); return; }
      if (propose) { setPropose(null); return; }
      if (lens) { setLens(null); return; }
      plan.current?.back();
    },
    switchGame: (n) => { const g = games[n - 1]; if (g) switchGame(g.id); },
    demo: toggleDemo,
    zoom: (dir) => zoomBy(dir),
    move: (key) => plan.current?.move(key),
    open: () => { if (!plan.current?.openFocused()) (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('button')?.click(); },
    roomStep,
    roomBack: () => {
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) { el.blur(); return; }
      back();
    },
    findClose: () => setFindOpen(false),
    findMove: (d) => find.current?.move(d),
    findGo: () => find.current?.go(),
  }, own?.surface);

  const sums = model?.sums;
  // A room shown inside another (the dialogue lines in Quests) carries the name its page and the side list carry.
  const inRoom = at.layer === 'room' || at.layer === 'item' ? hostRoom(at.room, (id) => !!sums?.some((s) => s.id === id)) : null;
  const crumbRoom = inRoom ? sums?.find((s) => s.id === inRoom) : undefined;
  const wingInfo = crumbRoom ? model?.info.get(crumbRoom.group) : undefined;
  const wings = useMemo(() => (model ? model.order.map((g) => ({ id: g, label: model.info.get(g)?.label ?? g, long: model.info.get(g)?.long ?? g, count: model.sums.filter((s) => s.group === g && s.state !== 'proposed').length })) : []), [model]);
  const attention = useMemo(() => ({
    needs: [...(model?.flags.values() ?? [])].filter((f) => f.needs).length,
    held: [...(model?.flags.values() ?? [])].filter((f) => f.held > 0).length,
    shared: model?.sums.filter((s) => wholeShared(s.shared)).length ?? 0,
  }), [model]);
  const recordNav = useMemo(() => ({ onBack: back, onRoom: () => { if (at.layer === 'item') upToRoom(at.room); } }), [back, upToRoom, at]);
  const { name: itemName, steps } = useOpenRecord(ok?.source ?? null, gameId, inRules ? RULES_ROOM_AT : place.recordAt, inLore);
  // A lore row that is only selected is a state of the board: the place is still the room, and Esc clears the selection.
  const loreSelected = inLore && at.layer === 'item' && !isLoreRecord(at);
  // A lore record opened from elsewhere goes back there, so the key does not promise the board.
  // On a phone the lore board and a chosen entry are panes: the key steps out of them as the room's own Esc does.
  const lorePane = useLorePane(loreSelected);
  const lorePanes = inLore && !loreRecord && lorePane.one && lorePane.pane !== 'holes';
  const esc = own ? own.esc : inRules && at.layer === 'item' ? 'Back' : lorePanes ? 'Back' : loreSelected ? 'Clear selection' : inLore && at.layer === 'item' ? (backsOntoRoom(LORE_ROOM) ? 'Lore' : 'Back') : 'Floor Plan';
  const onEsc = useStable(() => { if (own) own.stepBack(back); else if (lorePanes) stepOut(loreSelected, at, () => onLoreSelect(null)); else if (loreSelected) onLoreSelect(null); else back(); });
  usePageTitle(placeTitle(loreSelected ? { layer: 'room', room: LORE_ROOM } : at, ok?.l0.meta.title ?? title, own?.title ?? (beside ?? crumbRoom)?.label, own ? undefined : itemName));
  const selection = useMemo(() => (at.layer === 'item' ? { kind: at.kind as LoreSelection['kind'], key: at.key } : null), [at]);
  const onLoreStep = useStable((key: string) => { if (at.layer === 'item') onLoreSelect({ kind: at.kind as LoreSelection['kind'], key }); });
  // On a full lore record `[ ]` step through the records of its kind, so the footer names those and no rooms.
  const foot = useMemo(() => {
    if (loreRecord) return { onStep: onLoreStep, wing: steps ? { label: steps.label, place: `${steps.at} of ${steps.n}` } : null, ...(steps?.prev ? { prev: { id: steps.prev.key, label: steps.prev.name } } : {}), ...(steps?.next ? { next: { id: steps.next.key, label: steps.next.name } } : {}) };
    const nb = roomNeighbours;
    return {
      onStep: onRoom, wing: wingInfo ? { id: wingInfo.id, label: wingInfo.label, ...(nb ? { place: `${nb.i + 1} of ${nb.n}` } : {}) } : null,
      ...(nb && nb.n > 1 ? { next: nb.next, ...(nb.n > 2 ? { prev: nb.prev } : {}) } : {}),
    };
  }, [loreRecord, steps, onLoreStep, onRoom, wingInfo, roomNeighbours]);
  const planCensus = useMemo(() => (model ? census(model.sums) : null), [model]);
  const toggleKeys = useCallback(() => { setPropose(null); setKeysOpen((k) => !k); }, []);
  const onLot = useCallback((lot: Lot, rect: DOMRect) => onPropose(rect, lot), [onPropose]);
  const onIntent = useCallback((room: string) => { if (ok) prefetchRoom(ok.source, gameId, room); }, [ok, gameId]);
  const onLevel = useCallback((level: Level) => zoom.set({ level }), [zoom]);
  const onRatio = useCallback((ratio: number) => zoom.set({ ratio }), [zoom]);
  const demoOff = useCallback(() => setDemo(false), []);
  const toWing = useCallback((g: string) => plan.current?.toggleWing(g), []);
  const goLevel = useCallback((l: Level) => plan.current?.goLevel(l), []);
  const zoomBy = useCallback((d: 'in' | 'out' | 'fit') => { if (d === 'fit') plan.current?.fit(); else if (d === 'in') plan.current?.zoomIn(); else plan.current?.zoomOut(); }, []);
  const findMedia = useCallback((g: string, p: string, w?: number) => (ok ? ok.source.mediaUrl(g, p, w ? { w } : undefined) : p), [ok]);
  const toDecisions = useCallback(() => openHall('decisions'), [openHall]);
  // Choosing in the Hall replaces. On a phone its list and an open matter are two places: opening one pushes, so Back finds the list.
  const onHallItem = useStable((item: { kind: HallKind; id: string } | null) => {
    const open = at.layer === 'hall' && isMatter(at.item), phone = onePaneNow();
    if (phone && open && !item) navigateUp({ layer: 'hall' });
    else navigate(item ? { layer: 'hall', item } : { layer: 'hall' }, phone && !open && isMatter(item) ? 'push' : 'replace');
  });

  const surfaceProps = ok ? { source: ok.source, gameId } : null;
  const hallItem = at.layer === 'hall' ? at.item : undefined;
  return (
    <div ref={root} data-floor-theme="universal" data-testid="floor-app" data-layer={at.layer} data-first={at === firstAt || undefined} data-foot={at.layer === 'plan' || roomShown || undefined} className={styles.root}>
      <Header at={at} gameId={gameId} games={games} addOpen={!!adding || !!propose}
        crumb={{ ...(wingInfo ? { wing: { id: wingInfo.id, label: wingInfo.label } } : {}), ...(beside ? { room: beside } : crumbRoom ? { room: { id: crumbRoom.id, label: crumbRoom.label } } : {}), ...(own ? { room: { id: own.id, label: own.title }, selection: true } : loreSelected ? { selection: true } : itemName ? { item: itemName } : {}) }}
        theme={{ available: !!theme, on: themeOn, hidden: loaded && !theme, label: theme?.label ?? '', reason: !theme ? 'Reading the game\u2026' : themeOn ? `Showing the game\u2019s own look${theme.label ? ` (${theme.label})` : ''}. Switch off to compare with Poof\u2019s.` : 'Showing Poof\u2019s own look. Switch on for the game\u2019s.' }}
        onPlan={toPlan} onRoom={upToRoom} onGame={switchGame} onFind={openFind} onTheme={toggleTheme} onAdd={onAdd} onThisPoof={openThisPoof} />
      <div className={styles.body}>
        <Thoughts key={gameId} handle={thoughts} gameId={gameId} title={ok?.l0.meta.title ?? title} demo={ok?.mode === 'fixture'}
          room={at.layer === 'room' || at.layer === 'item' ? at.room : undefined} />
        <PageNotice unread={unread} sample={ok?.mode === 'fixture'} stale={ok ? trouble.stale : null} theme={ok ? themeProblem : null} onRetry={trouble.retry} />
        <DeviceBand gameId={gameId} />
        <div className={styles.main}>
          {!picked && <LayerSkeleton layer={at.layer} word={title ? `Opening ${title}\u2026` : 'Opening the game\u2026'} />}
          {picked && !picked.ok && <FloorError title={title} error={picked.error} onRetry={onRetry} />}
          {ok && model && planSeen && (
            <div className={styles.plan} data-away={at.layer !== 'plan' || undefined} inert={at.layer !== 'plan'}>
              <PlanView handle={plan} gameId={gameId} l0={ok.l0} model={model} art={art} img={img} demo={demo} lens={lens} wingFocus={wingFocus}
                fixture={ok.mode === 'fixture'} armedLot={propose?.lot ? `${propose.lot.x},${propose.lot.y}` : null}
                waiting={games.find((g) => g.id === gameId)?.waiting} proposing={!!propose}
                onOpenRoom={openRoom} onOpenHall={openHall} onLot={onLot} onIntent={onIntent} onLevel={onLevel} onZoom={onRatio} onWingFocus={setWingFocus} onDemoOff={demoOff} />
              {ok.mode !== 'fixture' && <div className={netStyles.planLinks}>
                <PlaceLink className={netStyles.planLink} at={{ layer: 'room', room: STALE_ROOM }}>{STALE_TITLE}</PlaceLink>
                <PlaceLink className={netStyles.planLink} at={{ layer: 'room', room: STUDIES_ROOM }}>{STUDIES_TITLE}</PlaceLink></div>}
            </div>
          )}
          {study && <div className={styles.layer} tabIndex={-1} data-current-layer><StudiesLayer key={gameId} gameId={gameId} room={study} onBack={toPlan} /></div>}
          {inStale && <div className={styles.layer} tabIndex={-1} data-current-layer><StaleLayer key={gameId} gameId={gameId} onBack={toPlan} /></div>}
          {/* one stable parent for the board and its selections: a selection never remounts it (scroll and filters stay) */}
          {surfaceProps && inLore && (
            <div key={`${gameId}:${LORE_ROOM}`} className={styles.layer} tabIndex={-1} data-current-layer data-reveal={reveal?.room === LORE_ROOM || undefined} style={reveal?.room === LORE_ROOM ? reveal.style : undefined}>
              <LoreBoard {...surfaceProps} room={LORE_ROOM} onOpen={onOpen} onBack={back} onSelect={onLoreSelect} artUrl={artUrl} selection={selection} />
            </div>
          )}
          {surfaceProps && inRules &&
            <div className={styles.layer} tabIndex={-1} data-current-layer>
              <RulesLayer {...surfaceProps} ruleId={at.layer === 'item' ? at.key : undefined} onOpen={onOpen} onBack={back} />
            </div>}
          {surfaceProps && own && <OwnPlaceLayer {...surfaceProps} place={place} className={styles.layer} onBack={back} />}
          {surfaceProps && kept && (
            <Activity key={`${gameId}:${kept}`} mode={roomId === kept ? 'visible' : 'hidden'}>
              <div className={styles.layer} tabIndex={-1} data-current-layer={roomId === kept || undefined} data-reveal={reveal?.room === kept || undefined} style={reveal?.room === kept ? reveal.style : undefined}>
                <RoomPage {...surfaceProps} room={kept} onOpen={onOpen} onBack={back} onRoom={onRoom} onHall={toDecisions} onFind={openFind}
                  theme={themeOn ? theme : null} gameTitle={ok?.l0.meta.title ?? title} />
              </div>
            </Activity>
          )}
          {surfaceProps && at.layer === 'item' && !inLore && !own && !inRules && (
            <div className={styles.layer} tabIndex={-1} data-current-layer>
              <L2Page {...surfaceProps} room={at.room} kind={at.kind} itemKey={at.key} {...recordNav} onOpen={onOpen} />
            </div>
          )}
          {surfaceProps && at.layer === 'hall' && (
            <div className={styles.layer} tabIndex={-1} data-current-layer>
              <HallApp {...surfaceProps} item={hallItem} artUrl={artUrl} onSelect={onHallItem} onExit={back} onOpen={onOpen} />
            </div>
          )}
        </div>
      </div>
      {at.layer === 'plan' && planCensus && (
        <Footer mode="plan" keysOpen={keysOpen} onKeys={toggleKeys} wings={wings} census={planCensus} attention={attention}
          lens={lens} wingFocus={wingFocus} demo={demo} demoAvailable={!!ok?.l0.hall.workingAgents.demo} zoom={zoom}
          onLens={onLens} onWing={toWing} onDemo={toggleDemo} onLevel={goLevel} onZoom={zoomBy} />
      )}
      {roomShown && model && (
        <Footer mode="room" keysOpen={keysOpen} onKeys={toggleKeys} art={art} esc={esc} onBack={onEsc} ownKey={inLore || !!own || inRules} {...foot} {...place.foot} />
      )}
      {!model && (at.layer === 'plan' || roomShown) && <div className={styles.footless} />}
      <Toast handle={toast} />
      {keysOpen && at.layer !== 'hall' && <KeysDialog onClose={() => setKeysOpen(false)} />}
      {thisPoof && <ThisPoofDialog gameId={gameId} onClose={() => setThisPoof(false)} />}
      {adding && (
        <AddMenu anchor={adding} onClose={() => setAdding(null)} onThought={sendThought} onPropose={() => onPropose(adding)} />
      )}
      {propose && (
        <ProposeMenu at={propose} game={{ id: gameId, title: ok?.l0.meta.title ?? title }} onClose={() => setPropose(null)}
          onCopied={() => { setPropose(null); say('Copied. Paste it to the agent that works on this game.'); }} />
      )}
      {findOpen && (
        <FindDialog handle={find} gameId={gameId} room={crumbRoom?.label} games={games.map((g) => ({ id: g.id, title: g.title }))} art={art} media={findMedia}
          onOpen={onFound} onClose={() => setFindOpen(false)} />
      )}
    </div>
  );
}
