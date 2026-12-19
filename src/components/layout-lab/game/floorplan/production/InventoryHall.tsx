'use client';

/**
 * The Art or Sound hall: every group as a tile (label, coverage track, "done/total", and its items as a strip of
 * marks, one per item), in a grid that fills the hall. A tile opens all of the group's items, with act and note, in
 * the third layer.
 */
import { useState } from 'react';
import type { Production } from '@pof-std/contracts';
import { EMPTY_TALLY, addTally, inventoryOf, type GroupCoverage } from '../productionModel';
import { CoverageBar, ratio, tallyWords } from './CoverageBar';
import { CoverageList } from './CoverageList';
import { FpModal } from './FpModal';

export function InventoryHall({ p, room, label }: { p: Production | undefined; room: 'art' | 'sound'; label: string }) {
  const [open, setOpen] = useState<GroupCoverage | null>(null);
  const groups = inventoryOf(p, room);
  const actLabel = new Map((p?.acts ?? []).map((a) => [a.id, a.label]));
  if (!groups.length) {
    return <p className="fp-not-drawn" data-testid="fp-inv-empty">Nothing in {label} is tracked yet: Claude Code writes it with setProduction (inventory).</p>;
  }
  const all = groups.reduce((t, g) => addTally(t, g.tally), EMPTY_TALLY);
  return (
    <div className="fp-invhall" data-testid={`fp-inv-hall-${room}`}>
      <div className="fp-prod-sum">
        <span className="fp-prod-big"><b>{all.done}</b>/{all.total}<span>{tallyWords(all).replace(/^\d+ of \d+ /, '')}</span></span>
        <span className="fp-prod-facet fp-prod-wide"><CoverageBar t={all} label={label} /></span>
      </div>
      <ul className="fp-ggrid">
        {groups.map((g) => (
          <li key={g.g.id} className="fp-gtile" data-s={g.state}>
            <button type="button" className="fp-gtile-hit focus-ring" onClick={() => setOpen(g)}
              aria-label={`${g.g.label}: ${tallyWords(g.tally)}. Open the list.`}>
              <span className="fp-gtile-head"><b>{g.g.label}</b><span className="fp-mono">{ratio(g.tally)}</span></span>
              <CoverageBar t={g.tally} label={g.g.label} />
              <span className="fp-gtile-marks" aria-hidden>
                {g.g.items.map((it, i) => <i key={i} className="fp-covdot" data-s={it.state} title={`${it.name}: ${it.state}`} />)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <FpModal open onClose={() => setOpen(null)} title={`${open.g.label} · ${ratio(open.tally)}`}>
          <CoverageList items={open.g.items} extra={(i) => (open.g.items[i].act ? actLabel.get(open.g.items[i].act as string) : undefined)} />
        </FpModal>
      )}
    </div>
  );
}
