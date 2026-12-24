'use client';

/**
 * Why a gated Submit is disabled: the page has no human-gate token yet (still minting, or the mint was refused).
 * Renders nothing once the token is in hand. `listen`: the room's one note above everything, for a page where the
 * owner can still hear what they can not answer.
 */
import type { GateState } from './gate';

export function GateNote({ gate, listen }: { gate: GateState; listen?: boolean }) {
  if (gate.token) return null;
  return (
    <span role="status" data-testid="cockpit-gate-note" style={{ fontSize: 14, color: gate.error ? 'var(--partial-ink)' : 'var(--ink-3)' }}>
      {!gate.error ? 'Opening the page gate…'
        : listen ? `You can not answer here yet. ${gate.error.replace(/\.?$/, '.')} You can still listen.`
          : `Submit is unavailable — the page gate refused (${gate.error})`}
    </span>
  );
}
