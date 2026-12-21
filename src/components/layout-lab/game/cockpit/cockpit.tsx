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
 */
import type { CSSProperties, ReactNode } from 'react';
import { TabBar, type TabItem } from '@/components/ui/TabBar';
import { MicroLabel } from '@/components/ui/MicroLabel';
import type { LabTheme } from '@/components/layout-lab/theme';
import { useActiveGame } from '@/stores/activeGameStore';
import { roomsOf } from '@/lib/games/rooms';
import { useGamesListStore } from '@/stores/gamesListStore';
import { RegisteredGameOverview } from './registeredOverview';
import type { WhereItStands } from '@/lib/games/whereTypes';
import { lazy, Suspense } from 'react';
import { VoiceRoom } from '../voice/voiceRoom';
import { DecisionsRoom } from '../decisions/decisionsRoom';
import { CombatLabRoom } from '../combat/combatLabRoom';
import { openRoom, useRoomParam } from '../voice/voiceRoomParam';
import { NightRoom } from './night/nightRoom';
import { ArtRoom } from './art/artRoom';
import { LAB_TABBAR_SCOPE, activeCockpitTab, cockpitTabs, type CockpitTab } from './cockpitTabs';
import { CockpitWhere } from './cockpitWhere';
import { cockpitUrls, isWhere, useApiRead, type ApiRead } from './cockpitData';

/** The Floor Plan, loaded with the Overview tab only (its chunk stays out of the room tabs). */
const FloorApp = lazy(() => import('@/components/floor/FloorApp'));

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
  const where = useApiRead(summary?.problem ? null : cockpitUrls.where(game.id), isWhere);
  const tabs = cockpitTabs(game).map((x) => ({ ...x, badge: badgeOf(x.id, where.read) }));
  const select = (id: CockpitTab) => openRoom(id === 'overview' ? null : id);
  const overview = summary && <RegisteredGameOverview game={game} summary={summary} onRetry={() => { void reloadGames({ force: true }); }} />;

  // A registered game whose folder or manifest broke shows the reason, not the Floor Plan.
  const broken = !!summary?.problem;
  const showIntro = broken || (!summary && tab !== 'overview');
  const intro = (
    <>
      <div style={{ display: 'grid', gap: 2 }}>
        <MicroLabel mono uppercase tone="muted">Cockpit</MicroLabel>
        <h2 id="game-cockpit-title" style={{ margin: 0, fontFamily: 'var(--lab-font-mono)', fontSize: 'var(--lab-fs-xl)', color: 'var(--lab-ink-deep)' }}>{game.title}</h2>
      </div>
      {!summary?.problem && <CockpitWhere read={where.read} onRetry={where.reread} rooms={rooms} onOpenRoom={select} />}
    </>
  );
  const headStyle: CSSProperties = { flex: '0 0 auto', display: 'grid', gap: 'var(--lab-s2)', padding: 'var(--lab-s4) var(--lab-s6) 0' };

  return (
    <div data-testid="game-cockpit" data-tab={tab} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      {(showIntro || rooms.length > 0) && (
        <header style={headStyle}>
          {showIntro && intro}
          {rooms.length > 0 && (
            <div style={LAB_TABBAR_SCOPE}>
              <TabBar tabs={tabs} activeId={tab} onChange={select} layoutId="game-cockpit-tabs" accent="var(--lab-ink)" ariaLabel={`${game.title} cockpit`} />
            </div>
          )}
        </header>
      )}
      <div role={rooms.length > 0 ? 'tabpanel' : undefined} aria-labelledby={rooms.length > 0 || !showIntro ? undefined : 'game-cockpit-title'}
        aria-label={rooms.length > 0 ? tabs.find((x) => x.id === tab)?.label : undefined}
        style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {tab === 'overview' && (broken ? overview : <Suspense fallback={<p role="status">Opening the Floor Plan…</p>}>
          <FloorApp gameId={game.id} title={game.title} />
        </Suspense>)}
        {tab === 'night' && <RoomScroll testId="cockpit-night"><NightRoom t={t} gameId={game.id} onChanged={where.reread} /></RoomScroll>}
        {tab === 'art' && <RoomScroll testId="cockpit-art"><ArtRoom gameId={game.id} onChanged={where.reread} /></RoomScroll>}
        {tab === 'decisions' && <DecisionsRoom t={t} gameId={game.id} />}
        {tab === 'voice' && <VoiceRoom t={t} />}
        {tab === 'combat' && <CombatLabRoom t={t} gameId={game.id} />}
      </div>
    </div>
  );
}
