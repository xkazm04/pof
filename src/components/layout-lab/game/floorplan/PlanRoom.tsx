'use client';

/**
 * One area of the game drawn as a room of the plan (the tested L0): its walls say how far it has come (ink when most is
 * settled, pencil when most is drafted, dashed when open, a ghost when nothing applies), its outline turns amber or red
 * when a problem sits in it, and every decision in it is a named mark. A problem in the room carries its keynote tag
 * (rank + who has the move) beside the decision it sits on. Top-row rooms put the label up and the marks low; bottom-row
 * rooms the other way round, so the marks face the spotlight between the rows.
 */
import type { ComponentType } from 'react';
import { BookOpen, ClipboardCheck, Construction, Cog, Cpu, Gamepad2, Palette, Scale, Ship, Telescope, Shapes } from 'lucide-react';
import { DecisionMark, Keynote, MarkGlyph } from './DecisionMark';
import { isSettled, moverOf, type PlanArea } from './model';

const EMBLEM: Record<string, ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean }>> = {
  vision: Telescope, play: Gamepad2, story: BookOpen, systems: Cog, look: Palette,
  tech: Cpu, knowhow: ClipboardCheck, production: Construction, ship: Ship, rights: Scale,
};

export function PlanRoom({ area, row, onOpen, pending }: {
  area: PlanArea; row: 'top' | 'bottom'; onOpen: (dimension: string) => void; pending: ReadonlySet<string>;
}) {
  const Emblem = EMBLEM[area.id] ?? Shapes;
  const live = area.decisions.filter((d) => d.state !== 'na');
  const settled = live.filter((d) => isSettled(d.state)).length;
  const headingId = `fp-room-${area.id}`;
  const summary = area.mode === 'ghost' ? 'not needed for this game' : `${settled} of ${live.length} settled`;
  return (
    <section className="fp-room" data-row={row} data-mode={area.mode} data-flag={area.flag ?? undefined}
      data-testid={`fp-room-${area.id}`} aria-labelledby={headingId} aria-describedby={`${headingId}-sum`}>
      <h4 id={headingId} className="fp-room-label">{area.label}</h4>
      <span id={`${headingId}-sum`} className="fp-sr">{summary}</span>
      <span className="fp-emblem" aria-hidden="true"><Emblem size={46} strokeWidth={1.3} aria-hidden /></span>
      <div className="fp-room-marks">
        {area.problems.length > 0 && (
          <ul className="fp-room-tags" aria-label={`Problems in ${area.label}`}>
            {area.problems.map((b) => {
              const d = area.decisions.find((x) => x.id === b.dimension);
              return (
                <li key={b.id}>
                  <button type="button" className="fp-tag focus-ring" onClick={() => onOpen(b.dimension)}
                    aria-label={`Problem ${b.rank}: ${b.title}. Open ${d?.label ?? b.dimension}`}>
                    <Keynote n={b.rank} severity={b.severity} mover={moverOf(b)} />
                    <span>{d?.label ?? b.dimension}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {area.mode === 'ghost' ? (
          <span className="fp-room-na"><MarkGlyph kind="na" size={20} />not needed</span>
        ) : (
          <ul className="fp-marks" aria-label={`${area.label} decisions`}>
            {area.decisions.map((d) => (
              <li key={d.id}><DecisionMark d={d} onOpen={onOpen} pending={pending.has(d.id)} /></li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
