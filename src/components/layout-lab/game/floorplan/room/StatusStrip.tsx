'use client';

/**
 * A room's state as one small glyph in its head: a segmented bar with one cell per decision (confirmed solid, drafted
 * hatched, open dashed, attention amber) and the keynote of its top problem (rank + who moves, "+N" when more). The
 * counts in words ("6 drafts · 1 open") are the glyph's name, for a screen reader and on hover.
 */
import { Keynote } from '../DecisionMark';
import { moverOf } from '../model';
import { stripWords, type Room, type Segment } from '../planModel';

const WORD: Record<Segment, string> = { confirmed: 'confirmed', drafted: 'drafted', open: 'open', attention: 'need attention' };

export function segmentSentence(segments: Segment[]): string {
  const n = (k: Segment) => segments.filter((s) => s === k).length;
  return (Object.keys(WORD) as Segment[]).filter((k) => n(k) > 0).map((k) => `${n(k)} ${WORD[k]}`).join(', ') || 'nothing applies';
}

export function SegmentBar({ segments, width = 96 }: { segments: Segment[]; width?: number }) {
  return (
    <span className="fp-segbar" role="img" aria-label={segmentSentence(segments)} style={{ width, gridTemplateColumns: `repeat(${Math.max(1, segments.length)}, minmax(0, 1fr))` }}>
      {segments.map((s, i) => <i key={i} data-seg={s} />)}
    </span>
  );
}

export function StatusStrip({ room }: { room: Room }) {
  const problems = room.area.problems;
  const top = problems[0];
  const words = `${room.area.decisions.length} decisions: ${stripWords(room)}`;
  return (
    <div className="fp-strip" data-testid={`fp-strip-${room.area.id}`} title={words}>
      <SegmentBar segments={room.segments} width={Math.min(72, Math.max(28, room.segments.length * 7))} />
      <span className="fp-sr">{words}</span>
      {top && (
        <span className="fp-strip-tags" aria-label={`${problems.length} ${problems.length === 1 ? 'problem' : 'problems'} in ${room.area.label}`}>
          <span aria-label={`Problem ${top.rank}: ${moverOf(top).label}`}><Keynote n={top.rank} severity={top.severity} mover={moverOf(top)} size={16} /></span>
          {problems.length > 1 && <span className="fp-strip-more">+{problems.length - 1}</span>}
        </span>
      )}
    </div>
  );
}
