'use client';

/**
 * A room with nothing graphical to draw: never an empty box. Its decisions as a row of state marks (each named for a
 * screen reader and on hover), and, when no view exists at all, one quiet line saying so.
 */
import { MarkGlyph } from '../DecisionMark';
import { MARK_LABEL, type PlanDecision } from '../model';

export const NOT_DRAWN = 'Claude Code has not drawn this room yet';
const MAX = 14;

export function RoomFallback({ decisions, drawn }: { decisions: PlanDecision[]; drawn: boolean }) {
  const shown = decisions.slice(0, MAX);
  return (
    <div className="fp-fallback-room" data-testid="fp-room-fallback">
      <ul className="fp-marks" aria-label="Decisions">
        {shown.map((d) => (
          <li key={d.id} data-state={d.mark} title={`${d.label}: ${MARK_LABEL[d.mark]}`}>
            <MarkGlyph kind={d.mark} size={16} /><span className="fp-sr">{d.label} ({MARK_LABEL[d.mark]})</span>
          </li>
        ))}
        {decisions.length > shown.length && <li className="fp-marks-more">+{decisions.length - shown.length}</li>}
      </ul>
      {!drawn && <p className="fp-not-drawn">{NOT_DRAWN}</p>}
    </div>
  );
}
