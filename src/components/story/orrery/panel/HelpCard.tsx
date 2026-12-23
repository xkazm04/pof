'use client';
/**
 * "How to read the wheel": the guide the topbar's `?` opens. It sits at the top of the inspector
 * whatever the inspector is showing, because the moment a reader needs it is when a node is selected.
 *
 * It is the winner's `.wcard`. Its heading is a `CardHead`, NOT a `panelSect`: the style contract
 * resolves `panelSect` with `querySelector`, and nested in this card the same role measures 309px
 * instead of 339px, a 30px failure on a property nobody changed.
 */

import { useEffect, useRef } from 'react';
import { CardHead } from '@/components/story/orrery/panel/parts';

export function HelpCard({ onDismissHelp }: { onDismissHelp: () => void }) {
  const card = useRef<HTMLDivElement | null>(null);
  // The panel may be scrolled far down a script when `?` is pressed.
  useEffect(() => {
    card.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  return (
    <div data-role="orrery-wcard" ref={card} role="region" aria-label="How to read the wheel">
      <button
        type="button"
        data-role="orrery-wcard-close"
        onClick={onDismissHelp}
        aria-label="Dismiss help"
      >
        &times;
      </button>
      <CardHead>How to read the wheel</CardHead>
      <ul>
        <li>
          <b>Clockwise is story time.</b> Each ring is one level of containment (acts, quests,
          conversations, lines); a sector&rsquo;s width is how much story sits inside it.
        </li>
        <li>
          <b>Amber spikes on the rim are decisions.</b> Taller means the options change more
          state. A hollow dashed tick is a choice that changes nothing.
        </li>
        <li>
          <b>Click a sector to dive in</b>; click the centre or press Esc to climb out. Hatching
          means &ldquo;never measured&rdquo;, which is not zero.
        </li>
        <li>
          <b>Click a line to descend one more ring</b> &mdash; where it sits, what led there, and
          what it changes.
        </li>
      </ul>
      <button type="button" data-role="orrery-wcard-go" onClick={onDismissHelp}>
        Got it
      </button>
    </div>
  );
}
