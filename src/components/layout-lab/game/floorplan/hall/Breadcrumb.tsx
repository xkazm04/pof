'use client';

/**
 * The hall's breadcrumb when something is open: "What needs you › <Area> › <Decision>", a mono line of facts, an
 * optional action at the right (Review), and the close button (named, so a screen reader hears what it closes).
 */
import type { ReactNode } from 'react';
import { ChevronRight, X } from 'lucide-react';

export interface Crumb { label: string; onClick?: () => void }

export function Breadcrumb({ crumbs, meta, right, onClose, closeLabel }: {
  crumbs: Crumb[]; meta?: string; right?: ReactNode; onClose: () => void; closeLabel: string;
}) {
  return (
    <div className="fp-crumbbar" data-testid="fp-crumbs">
      <nav aria-label="Where you are in the hall">
        <ol className="fp-crumbs">
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1;
            return (
              <li key={`${c.label}-${i}`}>
                {i > 0 && <ChevronRight size={15} aria-hidden className="fp-crumb-sep" />}
                {last || !c.onClick
                  ? <span className="fp-crumb" aria-current={last ? 'page' : undefined}>{c.label}</span>
                  : <button type="button" className="fp-crumb fp-crumb-link focus-ring" onClick={c.onClick}>{c.label}</button>}
              </li>
            );
          })}
        </ol>
      </nav>
      {meta && <span className="fp-crumb-meta">{meta}</span>}
      <span className="fp-crumb-right">{right}</span>
      <button type="button" className="fp-close focus-ring" aria-label={closeLabel} title={closeLabel} onClick={onClose}>
        <X size={18} aria-hidden />
      </button>
    </div>
  );
}
