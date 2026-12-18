'use client';

/**
 * A room's state in its head, in plain words and only when there is something to say: "1 needs you" (problems only a
 * person can move, and questions asked of the owner) and "4 to confirm" (drafts). Each badge is text with its own
 * outline (needs-you solid amber, to-confirm hatched), so the meaning never rests on hue. A room with nothing waiting
 * shows nothing. `segmentSentence` names the room's decisions for its button.
 */
import { badgesOf, stripWords, type Room, type Segment } from '../planModel';

const WORD: Record<Segment, string> = { confirmed: 'confirmed', drafted: 'drafted', open: 'open', attention: 'need attention' };

export function segmentSentence(segments: Segment[]): string {
  const n = (k: Segment) => segments.filter((s) => s === k).length;
  return (Object.keys(WORD) as Segment[]).filter((k) => n(k) > 0).map((k) => `${n(k)} ${WORD[k]}`).join(', ') || 'nothing applies';
}

export function StatusStrip({ room }: { room: Room }) {
  const badges = badgesOf(room);
  if (!badges.length) return null;
  return (
    <ul className="fp-strip" data-testid={`fp-strip-${room.area.id}`} title={`${room.area.decisions.length} decisions: ${stripWords(room)}`}>
      {badges.map((b) => <li key={b.kind} className="fp-badge" data-kind={b.kind}>{b.text}</li>)}
    </ul>
  );
}
