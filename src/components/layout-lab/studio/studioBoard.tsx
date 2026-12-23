'use client';

/**
 * The board — the ONE region the assistant composes. Above it, the ops strip: the newest changes in plain words
 * ("Showing …"), with Undo on the newest change that is not undone (a host control; no tool can undo). Below, a
 * 12-column grid: cards in `order`, each `span` columns wide (4/6/8/12) — never coordinates. Narrow boards stack
 * every card full width. An empty board says what the assistant can put here.
 */
import { useState } from 'react';
import { Undo2 } from 'lucide-react';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { Button } from '@/components/layout-lab/ui/Button';
import type { LabTheme } from '@/components/layout-lab/theme';
import type { GameId } from '@/lib/games/types';
import type { Result } from '@/types/result';
import type { GateState } from '@/components/layout-lab/game/cockpit/cockpitData';
import type { StudioBoard, StudioControl, StudioOp } from '@/lib/studio/studioTypes';
import { renderCardBody } from './cards/registry';
import { StudioCardFrame } from './studioCard';

const SHOWN_OPS = 3;

function OpLine({ t, op, undo, busy }: { t: LabTheme; op: StudioOp; undo: (() => void) | null; busy: boolean }) {
  return (
    <li data-testid="studio-op" data-op={op.id} data-undone={op.undone ? 'true' : 'false'}
      style={{ display: 'flex', alignItems: 'center', gap: 'var(--lab-s2)', minWidth: 0, fontSize: 'var(--lab-fs-xs)' }}>
      <span style={{ color: op.undone ? t.muted : t.text, textDecoration: op.undone ? 'line-through' : undefined, overflowWrap: 'anywhere', minWidth: 0 }}>{op.line}</span>
      <MicroLabel tone="muted">{op.undone ? 'undone' : op.by === 'owner' ? 'you' : 'assistant'}</MicroLabel>
      {undo && <Button data-testid="studio-undo" onClick={undo} disabled={busy} style={{ padding: '2px var(--lab-s2)' }}><Undo2 size={12} aria-hidden />Undo</Button>}
    </li>
  );
}

export function StudioBoardView({ t, gameId, slug, board, gate, controlsOff, wide, control }: {
  t: LabTheme; gameId: GameId; slug: string; board: StudioBoard | null; gate: GateState;
  /** Why owner controls are off (no gate token, closed thread); null = on. */
  controlsOff: string | null;
  wide: boolean;
  control: (body: StudioControl) => Promise<Result<unknown, string>>;
}) {
  const [error, setError] = useState<string | null>(null);
  // One board change at a time: Undo means "the newest change", so a second click would undo another one.
  const [busy, setBusy] = useState(false);
  const run = (body: StudioControl) => {
    setError(null);
    setBusy(true);
    void control(body).then((r) => { setBusy(false); if (!r.ok) setError(r.error); });
  };
  const cards = [...(board?.cards ?? [])].sort((a, b) => a.order - b.order);
  const ops = (board?.ops ?? []).slice(0, SHOWN_OPS);
  const undoable = (board?.ops ?? []).find((o) => !o.undone);

  return (
    <section data-testid="studio-board" aria-label="Board" style={{ display: 'grid', gap: 'var(--lab-s3)', alignContent: 'start', minWidth: 0 }}>
      {ops.length > 0 && (
        <ul data-testid="studio-ops" aria-label="Recent board changes" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 'var(--lab-s1)' }}>
          {ops.map((op) => (
            <OpLine key={op.id} t={t} op={op} busy={busy} undo={op.id === undoable?.id && controlsOff === null ? () => run({ action: 'undo' }) : null} />
          ))}
        </ul>
      )}
      {error && <span role="alert" data-testid="studio-board-error" style={{ fontSize: 'var(--lab-fs-xs)', color: t.bad }}>Not done: {error}</span>}
      {cards.length === 0 ? (
        <p data-testid="studio-board-empty" style={{ margin: 0, padding: 'var(--lab-s6) 0', fontSize: 'var(--lab-fs-sm)', color: t.muted, maxWidth: 520 }}>
          The board is empty. Ask for something to look at — a night page, an art round, a pipeline step, a file from the
          thread&apos;s branch, or a question with options — and the assistant places it here.
        </p>
      ) : (
        <div data-testid="studio-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: 'var(--lab-s3)', alignItems: 'start' }}>
          {cards.map((card) => (
            <StudioCardFrame key={card.id} t={t} card={card} wide={wide} controlsOff={controlsOff ?? (busy ? 'A board change is running' : null)}
              onPin={() => run({ action: card.pinned ? 'unpin' : 'pin', cardId: card.id })}
              onRemove={() => run({ action: 'remove-card', cardId: card.id })}>
              {renderCardBody(card, { t, gameId, slug, gate })}
            </StudioCardFrame>
          ))}
        </div>
      )}
    </section>
  );
}
