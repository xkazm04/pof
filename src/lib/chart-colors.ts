/**
 * Centralized semantic color palette for charts, badges, and status indicators.
 *
 * Use these constants instead of hardcoding hex values so every dashboard,
 * SVG fill, and badge background shares the same visual language.
 */

// ── Status colors (semantic) ────────────────────────────────────────────────

/** Green — success, implemented, healthy, high quality */
export const STATUS_SUCCESS = '#4ade80';

/** Amber — warning, partial, mid-range, caution */
export const STATUS_WARNING = '#fbbf24';

/** Red — error, missing, failure, low quality */
export const STATUS_ERROR = '#f87171';

/** Blue — informational, neutral highlights, activity */
export const STATUS_INFO = '#60a5fa';

/** Orange — blocker, blocked dependency, moderate alert */
export const STATUS_BLOCKER = '#fb923c';

/** Neutral gray — disabled, unknown, inactive */
export const STATUS_NEUTRAL = '#6b7280';

// ── Extended accent palette ─────────────────────────────────────────────────

/** Violet — animations, audio, content decorative accent */
export const ACCENT_VIOLET = '#a78bfa';

/** Orange — game director, secondary alert, warm accent */
export const ACCENT_ORANGE = '#f97316';

/** Emerald — healthy, ecosystem, nature contexts */
export const ACCENT_EMERALD = '#34d399';

/** Cyan — interactive, event bus, economy systems */
export const ACCENT_CYAN = '#06b6d4';

/** Pink — UI flow, menu navigation, creative accent */
export const ACCENT_PINK = '#f472b6';

/** Purple — arcane/magical, crafting accents */
export const ACCENT_PURPLE = '#c084fc';

/** Red-500 — bold red for damage, combat, warrior contexts */
export const ACCENT_RED = '#ef4444';

/** Purple-500 — vivid purple for abilities, arcane, spellcasting */
export const ACCENT_PURPLE_BOLD = '#a855f7';

/** Green-500 — vivid green for healing, rogue, ready/available */
export const ACCENT_GREEN = '#22c55e';

/** Emerald-500 — darker emerald for borders and emphasis */
export const ACCENT_EMERALD_DARK = '#10b981';

/** White — for overlays, borders, glows on dark backgrounds */
export const OVERLAY_WHITE = '#ffffff';

/**
 * Subtle text tier — the AA-compliant (≥4.5:1) de-emphasized label color on the
 * dark app surface (#0a0a16). Use instead of `text-text-muted/40–/70` opacity
 * hacks, which fall below WCAG AA. Mirrors `--text-subtle` in globals.css; the
 * lab themes override the CSS var with their own AA-safe value (lab-tokens.css).
 * The shared `MicroLabel` primitive renders text in this tier.
 */
export const TEXT_SUBTLE = '#7e84a8';

// ── Opacity helpers — append to any hex color ───────────────────────────────
//
// Canonical 6-stop scale: 5 / 10 / 20 / 40 / 60 / 80. Any other token below is
// either a fully-transparent/opaque endpoint (`OPACITY_0`) or a `@deprecated`
// alias kept for source-compat — new code should use the canonical six. Stops
// previously at "off-grid" percentages (22, 37) now alias to the
// nearest canonical to slim the scale; tokens that would have caused a visible
// shift are kept for now but marked deprecated.

/** Canonical — 5% opacity suffix. */
export const OPACITY_5 = '0d';
/** Canonical — 20% opacity suffix. */
export const OPACITY_20 = '33';
/** Canonical — 40% opacity suffix (medium emphasis fills and strokes). */
export const OPACITY_40 = '66';
/** Canonical — 60% opacity suffix. */
export const OPACITY_60 = '99';
/** @deprecated Prefer OPACITY_10. Value preserved to avoid visual drift; do not use in new code. */
export const OPACITY_8 = '14';
/** @deprecated Prefer OPACITY_10. Value preserved to avoid visual drift; do not use in new code. */
export const OPACITY_12 = '1f';
/** @deprecated Prefer OPACITY_20. Value preserved to avoid visual drift; do not use in new code. */
export const OPACITY_15 = '26';
/** @deprecated Off-grid; aliased to OPACITY_20. */
export const OPACITY_22 = OPACITY_20;
/** @deprecated Prefer OPACITY_40. Value preserved to avoid visual drift; do not use in new code. */
export const OPACITY_30 = '4d';

// ── General opacity helper ────────────────────────────────────────────────

const HEX_6 = /^#[0-9a-f]{6}$/i;
const HEX_3 = /^#[0-9a-f]{3}$/i;
const ALPHA_SUFFIX = /^[0-9a-f]{2}$/i;

/**
 * Apply a two-digit hex alpha suffix to any CSS color. A suffix only extends
 * `#rrggbb`, so `#rrggbb` keeps the plain concatenation and every other form
 * (`var(--x)`, `rgb()`, a named color, `#rrggbbaa`) goes through `color-mix`,
 * since gluing the suffix on would be invalid CSS the browser silently drops.
 */
function applyAlpha(color: string, suffix: string): string {
  if (!color) return 'transparent';
  if (HEX_6.test(color) || !ALPHA_SUFFIX.test(suffix)) return `${color}${suffix}`;
  if (HEX_3.test(color)) return `#${[...color.slice(1)].map((c) => c + c).join('')}${suffix}`;
  const percent = Math.round((parseInt(suffix, 16) / 255) * 1000) / 10;
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`;
}

/**
 * Combine a color with an OPACITY_* suffix constant. A hex input stays a hex
 * string; a CSS variable or other color form becomes a `color-mix()`, so the
 * result is valid CSS for any input (not usable as a canvas fill when it is a var).
 *
 * @example withOpacity(STATUS_SUCCESS, OPACITY_8)    // '#4ade8014'
 * @example withOpacity('var(--x)', OPACITY_20)       // 'color-mix(in srgb, var(--x) 20%, transparent)'
 */
export function withOpacity(color: string, opacity: string): string {
  return applyAlpha(color, opacity);
}

// ── Semantic opacity helpers ───────────────────────────────────────────────

type OpacityIntensity = 0.05 | 0.08 | 0.12 | 0.20;

const INTENSITY_SUFFIX: Record<number, string> = {
  0.05: OPACITY_5,
  0.08: OPACITY_8,
  0.12: OPACITY_12,
  0.20: OPACITY_20,
};

/**
 * Return a hex color+opacity string at a standardized intensity.
 * Use for status backgrounds, badges, and card surfaces.
 *
 * @example statusBg(STATUS_ERROR, 0.08)  // '#f8717114'  — subtle error bg
 * @example statusBg(STATUS_SUCCESS, 0.20) // '#4ade8033' — stronger success bg
 */
export function statusBg(color: string, intensity: OpacityIntensity = 0.08): string {
  return applyAlpha(color, INTENSITY_SUFFIX[intensity] ?? OPACITY_8);
}

/**
 * Return a hex color+opacity string for borders at a standardized intensity.
 * Default is 20% — a visible but not heavy border.
 */
export function statusBorder(color: string, intensity: OpacityIntensity = 0.20): string {
  return applyAlpha(color, INTENSITY_SUFFIX[intensity] ?? OPACITY_20);
}

// ── Module / category accent colors ─────────────────────────────────────────

export const MODULE_COLORS = {
  setup: '#00ff88',
  core: '#3b82f6',
  content: '#f59e0b',
  systems: '#8b5cf6',
  evaluator: '#ef4444',
  'visual-gen': '#06b6d4',
} as const;

// ── Neutral base colors ──────────────────────────────────────────────────────

/** Slate-500 — subdued text, secondary labels */
export const STATUS_SUBDUED = '#64748b';

/** Slate-400 — muted fallback text/indicator */
export const STATUS_MUTED = '#94a3b8';

/** Slate-600 — locked, inaccessible, gated */
export const STATUS_LOCKED = '#475569';

// ── Item rarity colors ─────────────────────────────────────────────────

export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary';

export const RARITY_COLORS: Record<string, string> = {
  Common: STATUS_MUTED,
  Uncommon: ACCENT_EMERALD,
  Rare: STATUS_INFO,
  Epic: ACCENT_VIOLET,
  Legendary: STATUS_WARNING,
} as const satisfies Record<Rarity, string>;
