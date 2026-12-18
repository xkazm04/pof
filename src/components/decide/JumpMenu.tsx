'use client';

/**
 * "All decisions": a popover over the page holding the roster (grouped by area, explored ones marked, "exploring
 * only" filter). Closes on a pick, Escape or a click outside, and gives focus back to its button.
 */
import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import type { Exploration } from '@/lib/decision-studio/types';
import type { DecisionStatus } from './decisionStatus';
import { Roster } from './Roster';
import type { SeenMap } from './rosterModel';

interface JumpMenuProps {
  snap: StatusSnapshot | null;
  explorations: Exploration[];
  seen: SeenMap;
  selected?: string;
  total: number;
  /** Each explored decision's status (rows say who they wait on). */
  statuses?: Record<string, DecisionStatus>;
  onSelect: (dimension: string) => void;
}

export function JumpMenu({ snap, explorations, seen, selected, total, statuses, onSelect }: JumpMenuProps) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <div className="dc-jump" ref={wrap}>
      <button ref={button} type="button" className="dc-btn dc-btn-quiet dc-btn-sm focus-ring" aria-expanded={open} aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}>
        All decisions <span className="dc-count">{total}</span><ChevronDown size={14} aria-hidden data-open={open || undefined} />
      </button>
      {open && (
        <div className="dc-jump-panel" role="dialog" aria-label="Jump to a decision">
          <Roster snap={snap} explorations={explorations} seen={seen} selected={selected} statuses={statuses}
            onSelect={(d) => { setOpen(false); onSelect(d); button.current?.focus(); }} />
        </div>
      )}
    </div>
  );
}
