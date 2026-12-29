/** Where the shared Tooltip's bubble goes, in viewport pixels. Kept apart from the component so the geometry is testable. */

/** Space between the trigger and the bubble. */
const GAP = 6;
/** Space kept between the bubble and the edge of the window. */
const EDGE = 8;

interface Box { left: number; top: number; width: number; height: number }

/**
 * Centred on the trigger, on the asked side. It changes side when only the other one has room, and slides
 * sideways to stay inside the window. When neither side fits, it can overlap the trigger to stay readable.
 * A bubble wider than the window starts at the left inset.
 */
export function tooltipPosition(
  trigger: Box,
  bubble: { width: number; height: number },
  view: { width: number; height: number },
  placement: 'top' | 'bottom',
): { left: number; top: number } {
  const above = trigger.top - GAP - bubble.height;
  const below = trigger.top + trigger.height + GAP;
  const fitsAbove = above >= EDGE;
  const fitsBelow = below + bubble.height <= view.height - EDGE;
  const onTop = placement === 'top' ? fitsAbove || !fitsBelow : fitsAbove && !fitsBelow;
  const centred = trigger.left + trigger.width / 2 - bubble.width / 2;
  const horizontalSpace = view.width - bubble.width;
  const x = horizontalSpace < 0 ? EDGE : Math.min(EDGE, horizontalSpace / 2);
  const y = Math.min(EDGE, Math.max(0, (view.height - bubble.height) / 2));
  return {
    left: Math.max(x, Math.min(Math.round(centred), horizontalSpace - x)),
    top: Math.max(y, Math.min(Math.round(onTop ? above : below), view.height - y - bubble.height)),
  };
}
