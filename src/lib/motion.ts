/**
 * Single source of truth for motion timing.
 *
 * Canonical taxonomy: DURATION + EASE_OUT/EASE_FILL + SPRING + STAGGER.
 * Use these directly for new code. MOTION_CONFIG and ANIMATION_PRESETS are
 * kept as @deprecated aliases that point at the canonical tokens — do not
 * extend them; migrate call sites onto the canonical names when touched.
 */

export const DURATION = {
  fast: 0.12,   // micro-interactions: hovers, toggles, tooltips
  base: 0.22,   // standard transitions: panels, dropdowns, fades
  slow: 0.45,   // dramatic emphasis: progress fills, reveals, stagger
  /** Shared easing curve — fast entrance, smooth deceleration. */
  ease: [0.16, 1, 0.3, 1] as readonly [number, number, number, number],
  /** Default stagger increment for list animations. */
  staggerChildren: 0.04,
} as const;

/** Named spring presets for Framer Motion physics-based transitions. */
export const SPRING = {
  snappy: { type: 'spring' as const, stiffness: 300, damping: 25 },
  gentle: { type: 'spring' as const, stiffness: 200, damping: 20 },
} as const;
