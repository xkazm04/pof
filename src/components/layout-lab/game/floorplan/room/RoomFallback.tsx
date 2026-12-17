'use client';

/**
 * A room the agent has not drawn: never an empty box. Its decisions as compact chips (label + state mark) and, when no
 * view exists at all, one quiet line saying so.
 */
import { MarkGlyph } from '../DecisionMark';
import { MARK_LABEL, type PlanDecision } from '../model';

export const NOT_DRAWN = 'Claude Code has not drawn this room yet';

export function RoomFallback({ decisions, drawn }: { decisions: PlanDecision[]; drawn: boolean }) {
  const shown = decisions.slice(0, 8);
  return (
    <div className="fp-fallback-room" data-testid="fp-room-fallback">
      <ul className="fp-dchips" data-density="room">
        {shown.map((d) => (
          <li key={d.id} className="fp-dchip" data-state={d.mark}>
            <MarkGlyph kind={d.mark} size={13} /><span>{d.label}</span><span className="fp-sr">({MARK_LABEL[d.mark]})</span>
          </li>
        ))}
        {decisions.length > shown.length && <li className="fp-dchip" data-more>+{decisions.length - shown.length} more</li>}
      </ul>
      {!drawn && <p className="fp-not-drawn">{NOT_DRAWN}</p>}
    </div>
  );
}
