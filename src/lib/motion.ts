/** Motion timing of the shared dialog. The Floor Plan moves with the CSS variables of its own tokens. */

export const DURATION = {
  fast: 0.12,
} as const;

/** Named spring presets for Framer Motion physics-based transitions. */
export const SPRING = {
  snappy: { type: 'spring' as const, stiffness: 300, damping: 25 },
} as const;
