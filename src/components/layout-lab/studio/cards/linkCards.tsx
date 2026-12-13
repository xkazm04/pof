'use client';

/**
 * Cards that point elsewhere instead of mounting a view:
 * - `navigate`: a link to a PoF screen (a lab address). The owner clicks; nothing moves on its own.
 * - `voice-cast`: a link into the Voice room's casting page. `VoiceCasting` is not mounted on the board: its roster
 *   writes `?room=voice&cast=` into the address on every pick, which would pull the owner out of the Studio
 *   mid-session, and its gate is the Voice room's own token, not the decisions gate the Studio holds.
 * - `sim-chart`: not wired yet, said plainly. Neither simulator addresses a preset by name — the combat simulator
 *   takes a whole scenario body and the economy simulator a config or a saved-run id — so a card cannot honestly
 *   "run preset X" until a preset route exists.
 */
import { MicroLabel } from '@/components/ui/MicroLabel';
import { Button } from '@/components/layout-lab/ui/Button';
import { cockpitHref, goInLab, isLabHref } from '../labNav';
import type { CardProps } from './cardTypes';

const P = { margin: 0, fontSize: 'var(--lab-fs-sm)' } as const;

export function NavigateCard({ t, params }: CardProps<'navigate'>) {
  if (!isLabHref(params.href)) {
    return <p role="alert" style={{ ...P, color: t.bad }}>This link is not a PoF address, so it is not offered: {String(params.href)}</p>;
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--lab-s3)', flexWrap: 'wrap', minWidth: 0 }}>
      <MicroLabel mono tone="muted" style={{ overflowWrap: 'anywhere', minWidth: 0 }}>{params.href}</MicroLabel>
      <Button data-testid="studio-navigate-open" variant="solid" onClick={() => goInLab(params.href)}>Open</Button>
    </div>
  );
}

export function VoiceCastCard({ t, gameId, params }: CardProps<'voice-cast'>) {
  if (gameId !== 'gtai') return <p style={{ ...P, color: t.muted }}>Voice casting exists for GTAI only.</p>;
  return (
    <div style={{ display: 'grid', gap: 'var(--lab-s2)' }}>
      <p style={{ ...P, color: t.text }}>Casting for <strong style={{ color: t.inkDeep }}>{params.character}</strong> happens in the Voice room, where each voice is heard before it is judged.</p>
      <Button data-testid="studio-voice-cast-open" variant="solid" style={{ justifySelf: 'start' }}
        onClick={() => goInLab(cockpitHref('voice', params.character))}>Open casting</Button>
    </div>
  );
}

export function SimChartCard({ t, params }: CardProps<'sim-chart'>) {
  return (
    <div data-testid="studio-sim-unwired" style={{ display: 'grid', gap: 'var(--lab-s1)' }}>
      <MicroLabel mono tone="muted">{params.sim} · {params.preset}</MicroLabel>
      <p style={{ ...P, color: t.muted }}>
        Not wired yet: PoF&apos;s {params.sim} simulator cannot run a preset by name, so this chart is not drawn rather than drawn from a guess.
      </p>
    </div>
  );
}
