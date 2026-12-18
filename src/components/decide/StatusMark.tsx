'use client';

/** Who a decision is waiting on, as glyph + word (`decisionStatus.ts`); the tint only repeats what the glyph says. */
import { STATUS_MARK, type DecisionStatusKind } from './decisionStatus';

export function StatusMark({ kind, word }: { kind: DecisionStatusKind; word?: string }) {
  const m = STATUS_MARK[kind];
  return (
    <span className="dc-mark" data-tone={m.tone} data-status={kind}>
      <span className="dc-mark-glyph" aria-hidden>{m.glyph}</span>{word ?? m.word}
    </span>
  );
}
