'use client';

/**
 * The Cockpit — the default view of EVERY game (spark game-cockpit, 2026-12-13). Tabs: `Overview`, which is the
 * Floor Plan (`FloorApp`, Floor Plan v2) for every game, built-in or registered (owner decisions 1 and 7,
 * 2026-12-21), and one tab per room the game declares (`roomsOf`). The address's `room=` picks the tab, so a
 * `?v=game&room=voice&cast=…` link from before the cockpit still opens the Voice room's casting page.
 *
 * The Floor Plan draws its own header (game, readiness), so the cockpit's title + "where it stands" strip (counted
 * by the server, each figure a link into its room) heads only a built-in game's room tabs and a registered game whose
 * folder or manifest broke (that game has nothing to draw: its Overview names the reason instead).
 *
 * On the Overview the Floor Plan's header is the only one on the page (2026-12-21): the lab hides its own
 * (`useFloorPlanShown`), and a game's rooms move from this tab bar into a "Rooms" menu in that header.
 */
import { lazy, Suspense, useContext, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { TabBar, type TabItem } from '@/components/ui/TabBar';
import { MicroLabel } from '@/components/ui/MicroLabel';
import type { LabTheme } from '@/components/layout-lab/theme';
import { pendingGameParam, useActiveGame, useActiveGameStore } from '@/stores/activeGameStore';
import { isBuiltInGameId } from '@/lib/games/registry';
import { FloorBoot } from '@/components/floor/shell/Boot';
import { FloorHostContext } from '@/components/floor/shell/host';
import { poofTitle, usePageTitle } from '@/components/floor/shell/pageTitle';
import { RoomsMenu } from './roomsMenu';
import { roomsOf } from '@/lib/games/rooms';
import { useGamesListStore } from '@/stores/gamesListStore';
import { RegisteredGameOverview } from './registeredOverview';
import type { WhereItStands } from '@/lib/games/whereTypes';
import { DecisionsRoom } from '../decisions/decisionsRoom';
import { CombatLabRoom } from '../combat/combatLabRoom';
import { openRoom, useRoomParam } from '../voice/voiceRoomParam';
import { NightRoom } from './night/nightRoom';
import { LAB_TABBAR_SCOPE, activeCockpitTab, cockpitTabs, type CockpitTab } from './cockpitTabs';
import { CockpitWhere } from './cockpitWhere';
import { cockpitUrls, isWhere, useApiRead, type ApiRead } from './cockpitData';

/** The Floor Plan, loaded with the Overview tab only (its chunk stays out of the room tabs). */
const FloorApp = lazy(() => import('@/components/floor/FloorApp'));

/**
 * The game the Floor Plan opens for. A registered game named by the address or remembered from last time is served
 * only once the games list confirms it; until then `useActiveGame` answers PoF, and drawing PoF's plan for that
 * second shows the wrong game. So the plan opens for the named game at once (its reads answer or fail by themselves);
 * `null` on the server's render, which cannot know the address.
 */
function useFloorGameId(): string | null {
  const { gameId, hydrated } = useActiveGame();
  const stored = useActiveGameStore((s) => s.gameId);
  const status = useGamesListStore((s) => s.status);
  if (!hydrated) return null;
  if (status === 'ok' || status === 'error') return gameId;
  return pendingGameParam(window.location.search) ?? (isBuiltInGameId(stored) ? gameId : stored);
}

/** True when the cockpit shows the Floor Plan, whose header stands in for the lab's. */
export function useFloorPlanShown(): boolean {
  const { game, summary } = useActiveGame();
  return activeCockpitTab(useRoomParam(), game) === 'overview' && !summary?.problem;
}

/** The count a tab carries as a quiet badge, from the strip's figures (absent -> no badge). */
function badgeOf(tab: CockpitTab, read: ApiRead<WhereItStands>): TabItem<CockpitTab>['badge'] {
  if (read.kind !== 'ok') return undefined;
  const w = read.data;
  const count = tab === 'night' ? w.lastNight?.openCalls : tab === 'decisions' ? w.openDecisions : tab === 'art' ? w.artUnjudged : undefined;
  return count ? { count, label: `${count} waiting` } : undefined;
}

const PAD: CSSProperties = { flex: 1, minHeight: 0, overflow: 'auto', padding: 'var(--lab-s4) var(--lab-s6)' };

/** A room this module renders itself (Night, Art) gets the same scroll + padding the mounted rooms carry. */
function RoomScroll({ children, testId }: { children: ReactNode; testId: string }) {
  return <section data-testid={testId} style={PAD}>{children}</section>;
}

export function GameCockpit({ t }: { t: LabTheme }) {
  const { game, summary } = useActiveGame();
  const reloadGames = useGamesListStore((s) => s.load);
  const room = useRoomParam();
  const tab = activeCockpitTab(room, game);
  const rooms = roomsOf(game);
  // A registered game whose folder or manifest broke has nothing to count: its Overview names the reason instead.
  // The Overview of a game with no rooms shows none of these figures, so it does not ask for them.
  const where = useApiRead(summary?.problem || (tab === 'overview' && rooms.length === 0) ? null : cockpitUrls.where(game.id), isWhere);
  const tabs = cockpitTabs(game).map((x) => ({ ...x, badge: badgeOf(x.id, where.read) }));
  const select = (id: CockpitTab) => openRoom(id === 'overview' ? null : id);
  const overview = summary && <RegisteredGameOverview game={game} summary={summary} onRetry={() => { void reloadGames({ force: true }); }} />;

  // A registered game whose folder or manifest broke shows the reason, not the Floor Plan.
  const broken = !!summary?.problem;
  const showIntro = broken || (!summary && tab !== 'overview');
  const floorId = useFloorGameId();
  const planShown = tab === 'overview' && !broken;
  // The Floor Plan names its own places in the browser tab.
  usePageTitle(planShown ? null : poofTitle(tabs.find((x) => x.id === tab)?.label, game.title));
  const host = useContext(FloorHostContext);
  const floorHost = host && rooms.length > 0 ? { ...host, rooms: <RoomsMenu tabs={tabs.filter((x) => x.id !== 'overview')} onOpen={select} /> } : host;
  // Without a lab around there is no header to hold the rooms, so the tab bar stays.
  const showTabs = rooms.length > 0 && !(planShown && host);
  const intro = (
    <>
      <div style={{ display: 'grid', gap: 2 }}>
        <MicroLabel mono uppercase tone="muted">Cockpit</MicroLabel>
        <h2 id="game-cockpit-title" style={{ margin: 0, fontFamily: 'var(--lab-font-mono)', fontSize: 'var(--lab-fs-xl)', color: 'var(--lab-ink-deep)' }}>{game.title}</h2>
      </div>
      {!summary?.problem && <CockpitWhere read={where.read} onRetry={where.reread} rooms={rooms} onOpenRoom={select} />}
    </>
  );
  // The rooms can be wider than a phone: the row scrolls, and the open room is brought into it. A count that
  // arrives later widens the tabs before it, so the badges are a reason to look again.
  const badges = tabs.map((x) => x.badge?.count ?? 0).join();
  const tabRow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = tabRow.current, open = row?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!row || !open) return;
    const r = row.getBoundingClientRect(), o = open.getBoundingClientRect();
    if (o.left < r.left) row.scrollLeft -= r.left - o.left;
    else if (o.right > r.right) row.scrollLeft += o.right - r.right;
  }, [tab, showTabs, badges]);
  // minmax(0, 1fr): without it a wide row of tabs widens the column, and the text above it runs off a phone.
  const headStyle: CSSProperties = { flex: '0 0 auto', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--lab-s2)', padding: 'var(--lab-s4) var(--lab-s6) 0' };

  return (
    <div data-testid="game-cockpit" data-tab={tab} style={{ ...LAB_TABBAR_SCOPE, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      {(showIntro || showTabs) && (
        <header style={headStyle}>
          {showIntro && intro}
          {showTabs && (
            <div ref={tabRow} style={{ overflowX: 'auto' }}>
              <TabBar className="min-w-max" tabs={tabs} activeId={tab} onChange={select} layoutId="game-cockpit-tabs" accent="var(--lab-ink)" ariaLabel={`${game.title} cockpit`} />
            </div>
          )}
        </header>
      )}
      <div role={showTabs ? 'tabpanel' : undefined} aria-labelledby={showTabs || !showIntro ? undefined : 'game-cockpit-title'}
        aria-label={showTabs ? tabs.find((x) => x.id === tab)?.label : undefined}
        style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {tab === 'overview' && broken && overview}
        {planShown && (
          <FloorHostContext.Provider value={floorHost}>
            {floorId === null ? <FloorBoot /> : (
              <Suspense fallback={<FloorBoot gameId={floorId} />}><FloorApp gameId={floorId} title={floorId === game.id ? game.title : ''} /></Suspense>
            )}
          </FloorHostContext.Provider>
        )}
        {tab === 'night' && <RoomScroll testId="cockpit-night"><NightRoom t={t} gameId={game.id} onChanged={where.reread} /></RoomScroll>}
        {tab === 'art' && <RoomScroll testId="cockpit-art"><a href={`/art?g=${encodeURIComponent(game.id)}`}>Open the Art page</a></RoomScroll>}
        {tab === 'decisions' && <DecisionsRoom t={t} gameId={game.id} />}
        {tab === 'voice' && <RoomScroll testId="cockpit-voice"><a href={`/voice?g=${encodeURIComponent(game.id)}`}>Open the Voice page</a></RoomScroll>}
        {tab === 'combat' && <CombatLabRoom t={t} gameId={game.id} />}
      </div>
    </div>
  );
}
