'use client';

/**
 * A room's status strip: a segmented bar with one cell per decision (confirmed solid, drafted hatched, open dashed,
 * attention amber), "N drafts · M open" in mono, and a keynote tag per open problem in the room (rank + who moves).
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
  return (
    <div className="fp-strip" data-testid={`fp-strip-${room.area.id}`}>
      <SegmentBar segments={room.segments} />
      <span className="fp-strip-words">{stripWords(room)}</span>
      {problems.length > 0 && (
        <ul className="fp-strip-tags" aria-label={`Problems in ${room.area.label}`}>
          {problems.slice(0, 4).map((b) => (
            <li key={b.id} aria-label={`Problem ${b.rank}: ${moverOf(b).label}`}>
              <Keynote n={b.rank} severity={b.severity} mover={moverOf(b)} size={17} />
            </li>
          ))}
          {problems.length > 4 && <li className="fp-strip-more">+{problems.length - 4}</li>}
        </ul>
      )}
    </div>
  );
}
