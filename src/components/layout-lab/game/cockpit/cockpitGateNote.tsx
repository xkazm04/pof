'use client';

/**
 * Why a gated Submit is disabled: the page has no human-gate token yet (still minting, or the mint was refused).
 * Renders nothing once the token is in hand.
 */
import type { GateState } from './cockpitData';

export function CockpitGateNote({ gate }: { gate: GateState }) {
  if (gate.token) return null;
  return (
    <span role="status" data-testid="cockpit-gate-note" style={{ fontSize: 'var(--lab-fs-xs)', color: gate.error ? 'var(--lab-warn)' : 'var(--lab-muted)' }}>
      {gate.error ? `Submit is unavailable — the page gate refused (${gate.error})` : 'Opening the page gate…'}
    </span>
  );
}
