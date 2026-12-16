'use client';

/**
 * Cards that mount an existing Cockpit room or operations panel as-is. Each fetches its own data and owns its own
 * loading / empty / error states; the card only passes the binding the assistant chose (a round, a night + lane,
 * a lane) and the lab theme.
 */
import { useState } from 'react';
import { ArtRoom } from '@/components/layout-lab/game/cockpit/art/artRoom';
import { NightRoom } from '@/components/layout-lab/game/cockpit/night/nightRoom';
import { CockpitWhere } from '@/components/layout-lab/game/cockpit/cockpitWhere';
import { cockpitUrls, isWhere, useApiRead } from '@/components/layout-lab/game/cockpit/cockpitData';
import { Lanes } from '@/components/layout-lab/game/operations/lanes';
import { BuildHealth } from '@/components/layout-lab/game/operations/buildHealth';
import { DecisionsRoom } from '@/components/layout-lab/game/decisions/decisionsRoom';
import { CombatLabRoom } from '@/components/layout-lab/game/combat/combatLabRoom';
import { GtaiCampaignMap } from '@/components/story/GtaiCampaignMap';
import { builtInGame } from '@/lib/games/registry';
import { roomsOf } from '@/lib/games/rooms';
import { cockpitHref, goInLab } from '../labNav';
import type { CardProps } from './cardTypes';

export function ArtRoundCard({ gameId, params }: CardProps<'art-round'>) {
  return <ArtRoom gameId={gameId} initialRound={params.round} />;
}

export function NightPageCard({ t, gameId, params }: CardProps<'night-page'>) {
  return <NightRoom t={t} gameId={gameId} initialNight={params.night} initialLane={params.lane} />;
}

export function LanesCard({ t, gameId }: CardProps<'lanes'>) {
  const [evidence, setEvidence] = useState<string | null>(null);
  return <Lanes t={t} gameId={gameId} evidenceLane={evidence} onPickEvidence={setEvidence} />;
}

export function BuildHealthCard({ t, gameId, params }: CardProps<'build-health'>) {
  return <BuildHealth t={t} gameId={gameId} lane={params.lane ?? null} />;
}

export function DecisionsCard({ t, gameId }: CardProps<'decisions'>) {
  return <DecisionsRoom t={t} gameId={gameId} />;
}

/** "Where it stands" — the Cockpit strip; a figure with a room opens that room in the Cockpit (a click, a history entry). */
export function WhereCard({ gameId }: CardProps<'where'>) {
  const where = useApiRead(cockpitUrls.where(gameId), isWhere);
  // Studio cards exist for built-in games only (Studio threads); a game not built in has no rooms to open.
  const game = builtInGame(gameId);
  return <CockpitWhere read={where.read} onRetry={where.reread} rooms={game ? roomsOf(game) : []} onOpenRoom={(r) => goInLab(cockpitHref(r))} />;
}

export function StoryMapCard({ t, gameId }: CardProps<'story-map'>) {
  // The campaign map reads GTAI's story route only; another game has no campaign map to show.
  if (gameId !== 'gtai') return <p style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: t.muted }}>The campaign map exists for GTAI only.</p>;
  return <div data-testid="studio-story-map" style={{ height: 480, minHeight: 0 }}><GtaiCampaignMap /></div>;
}

export function CombatLabCard({ t, gameId }: CardProps<'combat-lab'>) {
  return <CombatLabRoom t={t} gameId={gameId} />;
}
