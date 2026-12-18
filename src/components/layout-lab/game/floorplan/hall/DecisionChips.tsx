'use client';

/** A room's decisions as a compact row of chips (label + state mark); each opens its decision in the hall. */
import { MarkGlyph } from '../DecisionMark';
import { markName, type PlanDecision } from '../model';

export function DecisionChips({ decisions, current, pending, onOpen, title = 'Decisions here' }: {
  decisions: PlanDecision[]; current?: string; pending: ReadonlySet<string>; onOpen: (dimension: string) => void; title?: string;
}) {
  return (
    <section className="fp-dchips-wrap" aria-label={title}>
      <h4 className="fp-side-h">{title} <span className="fp-side-aside">{decisions.length}</span></h4>
      <ul className="fp-dchips" data-density="hall">
        {decisions.map((d) => {
          const name = markName(d) + (pending.has(d.id) ? ' · waiting for Claude Code' : '');
          return (
            <li key={d.id}>
              <button type="button" className="fp-dchip focus-ring" data-state={d.mark} data-dimension={d.id} aria-label={name} title={name}
                aria-current={d.id === current ? 'true' : undefined} onClick={() => onOpen(d.id)}>
                <MarkGlyph kind={d.mark} size={15} /><span aria-hidden="true">{d.label}</span>
                {pending.has(d.id) && <span className="fp-mark-pending" aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
