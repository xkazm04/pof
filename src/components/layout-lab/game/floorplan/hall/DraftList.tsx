'use client';

/**
 * Decisions as a short list the owner can settle in place: each row is the decision's mark and name (a button that
 * opens it), where it sits, its draft cut at a word boundary (the whole text is the row's hover text, and "Show all"
 * opens it in place), and the quick buttons (`QuickDecide`: Confirm / Change, or Answer / Decide for me). The first
 * `limit` rows show; the rest open behind "Show all N". The head says how many and offers Review (one at a time).
 */
import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { MarkGlyph } from '../DecisionMark';
import { decisionClick, type PlanDecision } from '../model';
import { areaLabel } from '../planModel';
import type { GameStatus } from '../useGameStatus';
import { clipWords } from './clip';
import { QuickDecide } from './QuickDecide';


function Row({ d, snap, act, onOpen, showArea, ask, clip }: {
  d: PlanDecision; snap: StatusSnapshot; act: GameStatus['act']; onOpen: (dimension: string) => void; showArea: boolean; ask: boolean; clip: number;
}) {
  const [all, setAll] = useState(false);
  const draft = d.answer ?? d.proposal ?? '';
  const c = clipWords(draft, clip);
  return (
    <li className="fp-qrow" data-state={d.state} data-dimension={d.id}>
      <div className="fp-qrow-head">
        <button type="button" className="fp-qrow-open focus-ring" onClick={() => onOpen(d.id)} aria-label={`Open ${d.label}`}>
          <MarkGlyph kind={d.mark} size={15} />
          <b>{ask ? d.question : d.label}</b>
        </button>
        {(showArea || ask) && <span className="fp-qrow-where">{ask ? d.label : areaLabel(snap, d.area)}</span>}
        <QuickDecide d={d} act={act} note={decisionClick(snap, d.id, d.label)} />
      </div>
      {draft && (
        <p className="fp-qrow-draft" title={c.cut && !all ? draft : undefined}>
          {all ? draft : c.text}
          {c.cut && (
            <button type="button" className="fp-qrow-more focus-ring" aria-expanded={all} onClick={() => setAll((a) => !a)}>
              {all ? 'Less' : 'Show all'}
            </button>
          )}
        </p>
      )}
    </li>
  );
}

export function DraftList({ snap, decisions, act, onOpen, onReview, title, limit = 5, showArea = true, ask = false, testId, empty, clip = 150 }: {
  snap: StatusSnapshot; decisions: PlanDecision[]; act: GameStatus['act']; onOpen: (dimension: string) => void;
  onReview?: () => void; title: string; limit?: number; showArea?: boolean; ask?: boolean; testId?: string; empty?: string; clip?: number;
}) {
  const [more, setMore] = useState(false);
  if (decisions.length === 0 && !empty) return null;
  const shown = more ? decisions : decisions.slice(0, limit);
  return (
    <section className="fp-qlist" aria-label={title} data-ask={ask || undefined}>
      <div className="fp-qlist-head" data-testid={testId}>
        <h4>{title}</h4>
        {onReview && decisions.length > 0 && (
          <button type="button" className="fp-btn fp-btn-sm fp-btn-quiet fp-qlist-review focus-ring" onClick={onReview}>
            Review one by one<ArrowRight size={14} aria-hidden />
          </button>
        )}
      </div>
      {decisions.length === 0 ? <p className="fp-qlist-empty">{empty}</p> : (
        <ol className="fp-qrows">
          {shown.map((d) => <Row key={d.id} d={d} snap={snap} act={act} onOpen={onOpen} showArea={showArea} ask={ask} clip={clip} />)}
        </ol>
      )}
      {decisions.length > limit && (
        <button type="button" className="fp-qlist-toggle focus-ring" aria-expanded={more} onClick={() => setMore((m) => !m)}>
          {more ? 'Show fewer' : `Show all ${decisions.length}`}
        </button>
      )}
    </section>
  );
}
