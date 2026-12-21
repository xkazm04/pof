'use client';

/**
 * The Floor Plan v2 root (port WP-U1): header, the layer the address names, footer. Routing reads `g` and `at`
 * through `@/lib/floor/url` (one history model, `shell/route.ts`): the plan, a room (`RoomPage`, or `LoreBoard` for
 * the lore room), a record (`L2Page`) or the Hall (`HallApp`). Data comes through one `FloorSource` per game
 * (`shell/sources.ts`); the game's own theme applies through `applyTheme` (Studio dark never applies, decision 4).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import './tokens/tokens.generated.css';
import styles from './FloorApp.module.css';
import { applyTheme } from './tokens/applyTheme';
import { Header } from './shell/Header';
import { Footer } from './shell/Footer';
import { KeysDialog } from './shell/KeysDialog';
import { ProposeMenu, type ProposeAt } from './shell/ProposeMenu';
import { useGameTabs } from './shell/games';
import { navigate, navigateBack, parentOf, useFloorAt } from './shell/route';
import { useFloorData } from './shell/sources';
import { useShellKeys } from './shell/useShellKeys';
import { BarDefs } from './plan/bars';
import { buildPlanModel } from './plan/model';
import { census } from './plan/summary';
import { artResolver } from './plan/symbols';
import PlanView, { type PlanHandle } from './plan/PlanView';
import type { HallFig } from './plan/HallCell';
import type { Level } from './plan/geometry';
import type { Lot } from './plan/draft';
import type { Lens } from './plan/types';
import { FindDialog, type FindHandle } from './find/FindDialog';
import type { FindDoc } from './find/findIndex';
import RoomPage from './rooms/RoomPage';
import LoreBoard, { type LoreSelection } from './lore/LoreBoard';
import L2Page from './l2/L2Page';
import HallApp from './hall/HallApp';
import { LORE_SELECTION_KINDS, type FloorAt, type HallKind } from '@/lib/floor/url';
import { useActiveGameStore } from '@/stores/activeGameStore';

export interface FloorAppProps {
  gameId: string;
  title: string;
}

const LORE_ROOM = 'codex';
const loreKinds: readonly string[] = LORE_SELECTION_KINDS;

export default function FloorApp({ gameId, title }: FloorAppProps) {
  const root = useRef<HTMLDivElement>(null);
  const plan = useRef<PlanHandle>(null);
  const find = useRef<FindHandle>(null);
  const at = useFloorAt();
  const picked = useFloorData(gameId);
  const games = useGameTabs();
  const [themeOn, setThemeOn] = useState(true);
  const [demo, setDemo] = useState(false);
  const [lens, setLens] = useState<Lens>(null);
  const [wingFocus, setWingFocus] = useState<string | null>(null);
  const [level, setLevel] = useState<Level>('plan');
  const [zoomRatio, setZoomRatio] = useState(1);
  const [keysOpen, setKeysOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [propose, setPropose] = useState<ProposeAt | null>(null);
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null);
  const [reveal, setReveal] = useState<{ room: string; style: CSSProperties } | null>(null);
  const [lore, setLore] = useState<{ gameId: string; has: boolean } | null>(null);
  const toastTimer = useRef<number | null>(null);

  const ok = picked?.ok ? picked : null;
  const theme = ok?.theme ?? null;
  useEffect(() => {
    const el = root.current;
    return el ? applyTheme(themeOn ? theme : null, el) : undefined;
  }, [theme, themeOn]);
  const model = useMemo(() => (ok ? buildPlanModel(ok.l0) : null), [ok]);
  const art = useMemo(() => artResolver(themeOn ? theme : null, (p) => (ok ? ok.source.mediaUrl(gameId, p) : p)), [theme, themeOn, ok, gameId]);
  const img = useCallback((p: string) => (ok ? ok.source.mediaUrl(gameId, p) : p), [ok, gameId]);

  // The lore room shows the Stripboard when the game has lore (read once per game).
  useEffect(() => {
    if (!ok) return;
    let live = true;
    void ok.source.lore(gameId).then((r) => { if (live) setLore({ gameId, has: r.ok && !!r.data }); });
    return () => { live = false; };
  }, [ok, gameId]);
  const hasLore = lore?.gameId === gameId && lore.has;
  // The Stripboard draws its own loading, error and "no lore yet"; only a catalog-backed codex (it has `health`) keeps the room page.
  const loreAt = (at.layer === 'room' || (at.layer === 'item' && loreKinds.includes(at.kind))) && at.room === LORE_ROOM;
  const inLore = loreAt && (hasLore || !ok?.l0.areas.find((a) => a.id === LORE_ROOM)?.health);
  const roomShown = at.layer === 'room' || inLore;

  const say = useCallback((text: string) => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    setToast((t) => ({ text, n: (t?.n ?? 0) + 1 }));
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }, []);
  useEffect(() => () => { if (toastTimer.current !== null) window.clearTimeout(toastTimer.current); }, []);

  // Coming back to the plan from a room or the Hall: focus and ping what was open (Esc and Back alike).
  const lastAt = useRef<FloorAt>(at);
  useEffect(() => {
    const was = lastAt.current;
    lastAt.current = at;
    if (at.layer === 'plan' && was.layer !== 'plan') plan.current?.returnTo(was.layer === 'hall' ? { hall: true } : { room: was.room });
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
  const toPlan = useCallback(() => (at.layer === 'item' ? navigate({ layer: 'plan' }, 'replace') : navigateBack(parentOf(at))), [at]);
  const back = useCallback(() => navigateBack(parentOf(at)), [at]);
  const onOpen = useCallback((room: string, kind?: string, key?: string) => {
    setReveal(null);
    navigate(kind && key ? { layer: 'item', room, kind, key } : { layer: 'room', room });
  }, []);

  const artUrl = useCallback((key: string) => art(key).src, [art]);
  const onRoom = useCallback((room: string) => { setReveal(null); navigate({ layer: 'room', room }, 'replace'); }, []);
  // A lore selection lives in the address (`at=codex/<kind>:<key>`); selecting replaces, never grows history.
  const onLoreSelect = useCallback((sel: LoreSelection | null) => {
    if (at.layer !== 'room' && at.layer !== 'item') return;
    navigate(sel ? { layer: 'item', room: at.room, kind: sel.kind, key: sel.key } : { layer: 'room', room: at.room }, 'replace');
  }, [at]);
  const switchGame = useCallback((id: string) => {
    if (id === gameId) return;
    setLens(null); setWingFocus(null); setDemo(false); setKeysOpen(false); setPropose(null);
    if (at.layer !== 'hall' && at.layer !== 'plan') navigate({ layer: 'plan' }, 'replace');
    else if (at.layer === 'hall' && at.item) navigate({ layer: 'hall' }, 'replace');
    useActiveGameStore.getState().setGame(id);
  }, [gameId, at]);

  const roomNeighbours = useMemo(() => {
    if (!model || !roomShown || (at.layer !== 'room' && at.layer !== 'item')) return null;
    const cur = model.plan.rooms.find((r) => r.id === at.room);
    if (!cur) return null;
    const list = model.plan.rooms.filter((r) => r.group === cur.group).sort((a, b) => a.y - b.y || a.x - b.x);
    const i = list.indexOf(cur);
    const pick = (r: (typeof list)[number]) => ({ id: r.id, label: r.s.label, symbol: r.s.symbol, state: r.s.state });
    return { group: cur.group, n: list.length, prev: pick(list[(i - 1 + list.length) % list.length]), next: pick(list[(i + 1) % list.length]) };
  }, [model, at, roomShown]);
  const roomStep = useCallback((dir: -1 | 1) => {
    const nb = roomNeighbours;
    if (!nb || nb.n < 2) return;
    setReveal(null);
    navigate({ layer: 'room', room: (dir < 0 ? nb.prev : nb.next).id }, 'replace');
  }, [roomNeighbours]);

  const toggleTheme = useCallback(() => {
    if (!theme) return;
    say(themeOn ? 'Universal theme: the game\u2019s tokens are off.' : `Game theme on: ${theme.label ?? 'the game\u2019s theme'}, ${Object.keys(theme.tokens).length} tokens.`);
    setThemeOn(!themeOn);
  }, [theme, themeOn, say]);
  const toggleDemo = useCallback(() => setDemo((d) => (ok?.l0.hall.workingAgents.demo ? !d : false)), [ok]);
  const onLens = useCallback((l: Lens) => { setLens(l); if (l && level === 'overview') plan.current?.goLevel('plan'); }, [level]);
  const openFind = useCallback(() => { setKeysOpen(false); setPropose(null); setFindOpen(true); }, []);
  const onFound = useCallback((d: FindDoc) => {
    setFindOpen(false);
    setReveal(null);
    if (d.g !== gameId) { navigate(d.at, 'replace'); useActiveGameStore.getState().setGame(d.g); return; }
    navigate(d.at, at.layer === 'plan' ? 'push' : 'replace');
  }, [gameId, at]);
  const onPropose = useCallback((rect: DOMRect, lot?: Lot) => {
    setKeysOpen(false);
    setPropose((p) => (p && !lot ? null : {
      left: Math.max(10, Math.min(window.innerWidth - 340, lot ? rect.right + 8 : rect.right - 330)),
      top: Math.max(10, Math.min(window.innerHeight - 300, lot ? rect.top : rect.bottom + 8)),
      ...(lot ? { lot: { x: lot.x, y: lot.y } } : {}),
    }));
  }, []);

  useShellKeys(at, findOpen, inLore, {
    openFind,
    help: () => { setPropose(null); setKeysOpen((k) => !k); },
    mapBack: () => {
      if (keysOpen) { setKeysOpen(false); return; }
      if (propose) { setPropose(null); return; }
      if (lens) { setLens(null); return; }
      plan.current?.back();
    },
    switchGame: (n) => { const g = games[n - 1]; if (g) switchGame(g.id); },
    demo: toggleDemo,
    zoom: (dir) => { if (dir === 'fit') plan.current?.fit(); else if (dir === 'in') plan.current?.zoomIn(); else plan.current?.zoomOut(); },
    move: (key) => {
      const el = document.activeElement;
      const tab = el instanceof HTMLElement ? el.closest<HTMLElement>('[role="tab"][data-game]') : null;
      if (tab && (key === 'ArrowLeft' || key === 'ArrowRight')) {
        const i = games.findIndex((g) => g.id === gameId), next = games[(i + (key === 'ArrowRight' ? 1 : -1) + games.length) % games.length];
        if (next) switchGame(next.id);
        return;
      }
      plan.current?.move(key);
    },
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
  });

  const sums = model?.sums;
  const crumbRoom = at.layer === 'room' || at.layer === 'item' ? sums?.find((s) => s.id === at.room) : undefined;
  const wingInfo = crumbRoom ? model?.info.get(crumbRoom.group) : undefined;
  const wings = useMemo(() => (model ? model.order.map((g) => ({ id: g, label: model.info.get(g)?.label ?? g, long: model.info.get(g)?.long ?? g, count: model.sums.filter((s) => s.group === g && s.state !== 'proposed').length })) : []), [model]);
  const attention = useMemo(() => ({
    blocked: sums?.filter((s) => s.blocked > 0).length ?? 0,
    needs: [...(model?.flags.values() ?? [])].filter((f) => f.needs).length,
    held: [...(model?.flags.values() ?? [])].filter((f) => f.held > 0).length,
  }), [sums, model]);

  const surfaceProps = ok ? { source: ok.source, gameId } : null;
  const hallItem = at.layer === 'hall' ? at.item : undefined;
  return (
    <div ref={root} data-floor-theme="universal" data-testid="floor-app" data-layer={at.layer} data-foot={at.layer === 'plan' || roomShown || undefined} className={styles.root}>
      <BarDefs />
      <Header at={at} gameId={gameId} games={games} proposeOpen={!!propose}
        crumb={{ ...(wingInfo ? { wing: { id: wingInfo.id, label: wingInfo.label } } : {}), ...(crumbRoom ? { room: { id: crumbRoom.id, label: crumbRoom.label } } : {}) }}
        theme={{ available: !!theme, on: themeOn, label: theme?.label ?? '', reason: !ok ? 'Reading the game\u2026' : !theme ? 'This game has no theme of its own yet (no pof.theme.json): the universal theme shows.' : themeOn ? `Showing ${theme.label ?? 'the game\u2019s theme'}. Turn off to compare with the universal theme.` : `Showing the universal theme. Turn on ${theme.label ?? 'the game\u2019s theme'}.` }}
        onPlan={toPlan} onRoom={(r) => navigateBack({ layer: 'room', room: r })} onGame={switchGame} onFind={openFind} onTheme={toggleTheme}
        onPropose={(r) => onPropose(r)} />
      <div className={styles.main}>
        {!picked && <div className={styles.status} role="status"><p>Opening the Floor Plan of {title}{'\u2026'}</p></div>}
        {picked && !picked.ok && (
          <div className={styles.status}><h2>{title}</h2><p>No Floor Plan read model for this game yet.</p><p>{picked.error}</p></div>
        )}
        {ok && model && (
          <div className={styles.plan} data-away={at.layer !== 'plan' || undefined} inert={at.layer !== 'plan'}>
            <PlanView handle={plan} gameId={gameId} l0={ok.l0} model={model} art={art} img={img} demo={demo} lens={lens} wingFocus={wingFocus}
              fixture={ok.mode === 'fixture'} armedLot={propose?.lot ? `${propose.lot.x},${propose.lot.y}` : null} toast={toast}
              onOpenRoom={openRoom} onOpenHall={openHall} onLot={(lot, rect) => onPropose(rect, lot)} onLevel={setLevel} onZoom={setZoomRatio}
              onWingFocus={setWingFocus} onDemoOff={() => setDemo(false)} />
          </div>
        )}
        {/* one stable parent for the board and its selections: a selection never remounts it (scroll and filters stay) */}
        {surfaceProps && inLore && (
          <div key={`${gameId}:${LORE_ROOM}`} className={styles.layer} data-reveal={reveal?.room === LORE_ROOM || undefined} style={reveal?.room === LORE_ROOM ? reveal.style : undefined}>
            <LoreBoard {...surfaceProps} room={LORE_ROOM} onOpen={onOpen} onBack={back} onSelect={onLoreSelect} artUrl={artUrl}
              selection={at.layer === 'item' ? { kind: at.kind as LoreSelection['kind'], key: at.key } : null} />
          </div>
        )}
        {surfaceProps && at.layer === 'room' && !inLore && (
          <div key={`${gameId}:${at.room}`} className={styles.layer} data-reveal={reveal?.room === at.room || undefined} style={reveal?.room === at.room ? reveal.style : undefined}>
            <RoomPage {...surfaceProps} room={at.room} onOpen={onOpen} onBack={back} onRoom={onRoom} onHall={() => openHall('decisions')} onFind={openFind}
              theme={themeOn ? theme : null} gameTitle={ok?.l0.meta.title ?? title} />
          </div>
        )}
        {surfaceProps && at.layer === 'item' && !inLore && (
          <div className={styles.layer}>
            <L2Page {...surfaceProps} room={at.room} kind={at.kind} itemKey={at.key} onBack={back} onOpen={onOpen} />
          </div>
        )}
        {surfaceProps && at.layer === 'hall' && (
          <div className={styles.layer}>
            <HallApp {...surfaceProps} item={hallItem} artUrl={artUrl}
              onSelect={(item: { kind: HallKind; id: string } | null) => navigate(item ? { layer: 'hall', item } : { layer: 'hall' }, 'replace')}
              onExit={back} onOpen={(room, kind, key) => navigate(kind && key ? { layer: 'item', room, kind, key } : { layer: 'room', room })} />
          </div>
        )}
      </div>
      {at.layer === 'plan' && model && (
        <Footer mode="plan" keysOpen={keysOpen} onKeys={() => { setPropose(null); setKeysOpen((k) => !k); }} wings={wings} census={census(model.sums)} attention={attention}
          lens={lens} wingFocus={wingFocus} demo={demo} demoAvailable={!!ok?.l0.hall.workingAgents.demo} level={level} zoomRatio={zoomRatio}
          onLens={onLens} onWing={(g) => plan.current?.toggleWing(g)} onDemo={toggleDemo} onLevel={(l) => plan.current?.goLevel(l)}
          onZoom={(d) => (d === 'fit' ? plan.current?.fit() : d === 'in' ? plan.current?.zoomIn() : plan.current?.zoomOut())} />
      )}
      {roomShown && (
        <Footer mode="room" keysOpen={keysOpen} onKeys={() => setKeysOpen((k) => !k)} art={art} onBack={back} onRoom={onRoom}
          wing={wingInfo ? { id: wingInfo.id, label: wingInfo.label } : null}
          {...(roomNeighbours && roomNeighbours.n > 1 ? { next: roomNeighbours.next, ...(roomNeighbours.n > 2 ? { prev: roomNeighbours.prev } : {}) } : {})} />
      )}
      {at.layer === 'plan' && !model && <div className={styles.footless} />}
      {keysOpen && (at.layer === 'plan' || at.layer === 'room') && <KeysDialog onClose={() => setKeysOpen(false)} />}
      {propose && at.layer === 'plan' && (
        <ProposeMenu at={propose} onClose={() => setPropose(null)}
          onSent={(what) => { setPropose(null); say(`Simulated, nothing sent: the structure agent would be asked for \u201C${what}\u201D${propose.lot ? ` on lot ${propose.lot.x}, ${propose.lot.y}` : ''}.`); }} />
      )}
      {findOpen && (
        <FindDialog handle={find} gameId={gameId} room={crumbRoom?.label} games={games.map((g) => ({ id: g.id, title: g.title }))} art={art} media={(g, p) => (ok ? ok.source.mediaUrl(g, p) : p)}
          onOpen={onFound} onClose={() => setFindOpen(false)} />
      )}
    </div>
  );
}
