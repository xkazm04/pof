'use client';

/**
 * Why a gated Submit is disabled: the page has no human-gate token yet (still minting, or the mint was refused).
 * Renders nothing once the token is in hand. `listen`: the room's one note above everything, for a page where the
 * owner can still hear what they can not answer. A device that is not let in (any more) hears nothing, so it is not told so.
 */
import { DEVICE_NOT_ALLOWED } from '@/lib/devices/wire';
import type { GateState } from './gate';

export function GateNote({ gate, listen }: { gate: GateState; listen?: boolean }) {
  if (gate.token) return null;
  return (
    <span role="status" data-testid="cockpit-gate-note" style={{ fontSize: 14, color: gate.error ? 'var(--partial-ink)' : 'var(--ink-3)' }}>
      {!gate.error ? 'Opening the page gate…'
        : listen ? `You can not answer here yet. ${gate.error.replace(/\.?$/, '.')}${gate.error.startsWith(DEVICE_NOT_ALLOWED) ? '' : ' You can still listen.'}`
          : `Submit is unavailable — the page gate refused (${gate.error})`}
    </span>
  );
}
