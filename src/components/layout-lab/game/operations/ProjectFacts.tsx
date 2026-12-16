'use client';

import { useMemo, useState } from 'react';
import { z } from 'zod';
import { useCanonStore } from '@/components/layout-lab/canonStore';
import type { LabTheme } from '@/components/layout-lab/theme';
import { Button } from '@/components/layout-lab/ui/Button';
import { StatusTag } from '@/components/ui/StatusTag';
import { CANON_PROFILES, rulesForProfile } from '@/lib/catalog/canon/profiles';
import { engineStateOf, type EngineState } from '@/lib/games/scope';
import type { GameDef } from '@/lib/games/types';
import { useApiRead } from '../cockpit/cockpitData';
import { BuildHealth } from './buildHealth';
import { Lanes } from './lanes';

export function engineWords(e: EngineState): { level: 'ok' | 'warn'; word: string; detail: string } {
  switch (e.kind) {
    case 'undecided': return { level: 'warn', word: 'undecided', detail: 'UE checks deferred until an engine is chosen' };
    case 'unbound': return { level: 'warn', word: 'unbound', detail: 'No engine project bound. UE checks deferred.' };
    case 'bound': return { level: 'ok', word: 'bound', detail: e.root };
    case 'project-default': return { level: 'ok', word: 'bound', detail: 'PoF UE project (POF_UE_ROOT or the default project)' };
    case 'adapter-missing': return {
      level: 'warn', word: `${e.engine} ${e.version}`,
      detail: `L2 reads ${e.root ? e.root + '/' : ''}build/evidence when available. UE runtime checks deferred.`,
    };
    case 'evidence-only': return {
      level: e.root ? 'ok' : 'warn', word: e.engine,
      detail: `L2 reads ${e.root ? e.root + '/' : ''}build/evidence (lint + unit-tests). No runtime tiers for this engine.`,
    };
  }
}

// Accept the count from the current route as well as the two older queue shapes.
const intake = z.union([
  z.object({ pending: z.union([z.int().nonnegative(), z.array(z.unknown())]) }),
  z.object({ pending: z.undefined().optional(), proposals: z.array(z.object({ status: z.enum(['pending', 'accepted', 'rejected']) })) }),
]);
const isIntake = (data: unknown): data is z.infer<typeof intake> => intake.safeParse(data).success;

function PitchIntake({ id }: { id: GameDef['id'] }) {
  const { read, reread } = useApiRead(`/api/games/${id}/intake`, isIntake);
  if (read.kind === 'loading') return <span role="status">Reading intake…</span>;
  if (read.kind === 'error') {
    return <span role="alert">Pitch intake unavailable ({read.message}) <Button onClick={reread}>Retry</Button></span>;
  }
  const data = read.data;
  const pending = data.pending === undefined
    ? data.proposals.filter((proposal) => proposal.status === 'pending').length
    : typeof data.pending === 'number' ? data.pending : data.pending.length;
  return pending === 0 ? 'No proposals pending' : `${pending} pending review`;
}

function CanonCount({ game }: { game: GameDef }) {
  const rules = useCanonStore((s) => s.rules);
  const cached = useCanonStore((s) => !s.hydrated || s.hydrateError !== null);
  const count = useMemo(() => {
    if (game.canonProfiles.some((profile) => !Object.hasOwn(CANON_PROFILES, profile))) return null;
    const applicable = game.canonProfiles.flatMap((profile) => rulesForProfile(rules, profile));
    return new Set(applicable.map((rule) => rule.id)).size;
  }, [game, rules]);
  if (count === null) return <span role="alert">Unknown canon profile</span>;
  return <span>{count === 0 ? 'No canon rules yet' : `${count} rules across ${game.canonProfiles.join(', ')}`}
    {cached && ' (cached)'}</span>;
}

type Props = { game: GameDef; t: LabTheme };

function Evidence({ game, t }: Props) {
  const [lane, select] = useState<string | null>(null);
  return <>
    <Lanes t={t} gameId={game.id} evidenceLane={lane} onPickEvidence={select} />
    <BuildHealth t={t} gameId={game.id} lane={lane} onClearLane={() => select(null)} />
  </>;
}

export function ProjectFacts({ game, t }: Props) {
  const engine = engineWords(engineStateOf(game));
  return <div className="support">
    <dl className="facts">
      <div><dt>Engine</dt><dd data-testid="game-home-engine">
        <span><StatusTag level={engine.level} word={engine.word} />{engine.detail}</span>
      </dd></div>
      <div><dt>Canon rules</dt><dd data-testid="game-home-canon"><CanonCount game={game} /></dd></div>
      <div><dt>Pitch intake</dt><dd data-testid="game-home-intake"><PitchIntake id={game.id} /></dd></div>
    </dl>
    <Evidence key={game.id} game={game} t={t} />
  </div>;
}
