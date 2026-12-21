/**
 * The Floor Plan's design tokens (port WP0): layer 1 = the universal theme's semantic tokens, layer 2 = the component
 * roles computed from them with `color-mix()` and `calc()`. Values are byte-equal to the owner-approved prototype
 * (`app/themes.js` universal, `app/style.css` and `app/common.css` `:root`, `.w-*` wing rules);
 * `node scripts/floor/gen-tokens.mjs --verify-prototype` checks that, apart from `CONTRAST_CHANGES` below.
 *
 * This file is the ONE place colour literals live for `src/components/floor/**` (the ESLint override exempts it, and
 * nothing else). Components read CSS variables only. A game re-themes through `pof.theme/1` (`applyTheme`), which
 * overrides layer 1 at runtime; there is no Studio-dark variant (owner decision 4).
 *
 * Pure data with erasable TypeScript only: `scripts/floor/gen-tokens.mjs` imports it with Node directly and writes
 * `tokens.generated.css`. Edit here, then run `node scripts/floor/gen-tokens.mjs`.
 */

/** Layer 1: the universal theme, in the prototype's order (53 tokens). */
export const UNIVERSAL_TOKENS = {
  'paper': '#ffffff',
  'ground': '#edf2fb',
  'ground-2': '#e4ebf8',
  'ink': '#0d1a3a',
  'ink-2': '#33446a',
  'ink-3': '#56658a',
  'line': '#d2dcef',
  'line-2': '#b9c7e3',
  'accent': '#1f40af',
  'accent-2': '#2d5be3',
  'accent-3': '#5b80ee',
  'action': '#244de2',
  'action-ink': '#ffffff',
  'action-hover': '#1b3cc0',
  'screen': '#0b1329',
  'screen-label': '#ffffff',
  'on-accent': '#ffffff',
  'signal-ok': '#1c7a4b',
  'signal-bad': '#c4322a',
  'signal-bad-ink': '#b02a22',
  'signal-wait': '#5c6b88',
  'signal-partial': '#b47d1e',
  'signal-attn': '#ffe3a3',
  'signal-attn-edge': '#e0b04d',
  'signal-attn-ink': '#6b3c00',
  'signal-demo': '#f3c35a',
  'signal-demo-ink': '#3d2600',
  'signal-demo-edge': '#f3c35a',
  'signal-live': '#9cf0c4',
  'highlight': '#db6809',
  'highlight-edge': '#9a5200',
  'wing-equipment': '#ad600f',
  'wing-story': '#6a45d6',
  'wing-assets': '#0b7c78',
  'wing-gameplay': '#d23f33',
  'wing-core': '#2d5be3',
  'on-wing': '#ffffff',
  'font-display': "'Anton', 'Impact', 'Segoe UI', sans-serif",
  'font-ui': "'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif",
  'font-label': "'Space Grotesk', 'Segoe UI', system-ui, sans-serif",
  'label-case': 'uppercase',
  'radius-s': '7px',
  'radius-m': '11px',
  'radius-l': '16px',
  'edge-w': '1px',
  'shadow-ink': '15, 32, 84',
  'depth': '1',
  'shadow-x': '0px',
  'grain': 'none',
  'halftone': 'none',
  'misregister': 'none',
  'art-filter': 'saturate(1)',
  'art-blend': 'normal',
} as const;

/** Layer 2: component roles computed from layer 1 (prototype `style.css` and `common.css` `:root`, in order). */
export const LAYER2_ROLES: readonly (readonly [string, string])[] = [
  /* style.css */
  ['sh', 'var(--shadow-ink)'],
  ['shadow-1', 'var(--shadow-x) var(--shadow-x) 0 rgba(var(--sh), calc(.22 * (1 - var(--depth)))), 0 1px 2px rgba(var(--sh), calc(.06 * var(--depth))), 0 4px 12px -6px rgba(var(--sh), calc(.16 * var(--depth)))'],
  ['shadow-2', 'calc(var(--shadow-x) * 1.3) calc(var(--shadow-x) * 1.3) 0 rgba(var(--sh), calc(.3 * (1 - var(--depth)))), 0 2px 4px rgba(var(--sh), calc(.06 * var(--depth))), 0 14px 30px -12px rgba(var(--sh), calc(.3 * var(--depth)))'],
  ['shadow-3', 'calc(var(--shadow-x) * 1.6) calc(var(--shadow-x) * 1.6) 0 rgba(var(--sh), calc(.36 * (1 - var(--depth)))), 0 4px 10px rgba(var(--sh), calc(.08 * var(--depth))), 0 26px 60px -20px rgba(var(--sh), calc(.42 * var(--depth)))'],
  ['art-shadow', 'drop-shadow(0 4px 5px rgba(var(--sh), calc(.22 * var(--depth))))'],
  ['art-shadow-lg', 'drop-shadow(0 12px 14px rgba(var(--sh), calc(.25 * var(--depth))))'],
  ['surface', 'var(--paper)'],
  ['surface-raised', 'color-mix(in srgb, var(--accent-2) 2%, var(--paper))'],
  ['surface-glass', 'color-mix(in srgb, var(--paper) calc(82% + 18% * (1 - var(--depth))), transparent)'],
  ['sky', 'color-mix(in srgb, var(--accent-2) 16%, var(--paper))'],
  ['sky-2', 'color-mix(in srgb, var(--accent-2) 7%, var(--paper))'],
  ['hairline', 'color-mix(in srgb, var(--line) 45%, var(--paper))'],
  ['edge', 'var(--edge-w) solid color-mix(in srgb, var(--line) calc(100% * var(--depth)), var(--ink))'],
  ['edge-soft', '1px solid var(--line)'],
  ['room-lip', 'inset 0 -2px 0 color-mix(in srgb, var(--line) calc(45% * var(--depth)), transparent),\n              0 1px 0 color-mix(in srgb, var(--line-2) calc(85% * var(--depth)), transparent),\n              0 2px 0 color-mix(in srgb, var(--line) calc(70% * var(--depth)), transparent)'],
  ['wing-stripe', 'calc(3px + 1px * (1 - var(--depth)))'],
  ['hall-bg', 'radial-gradient(130% 90% at 18% 0%,\n      color-mix(in srgb, var(--accent-3) calc(70% * var(--depth)), var(--accent)) 0%,\n      color-mix(in srgb, var(--accent-2) calc(80% * var(--depth)), var(--accent)) 45%,\n      color-mix(in srgb, var(--accent) calc(100% - 25% * var(--depth)), var(--ink)) 100%)'],
  ['hall-ink', 'var(--on-accent)'],
  ['hall-ink-2', 'color-mix(in srgb, var(--on-accent) 97%, var(--accent))'],
  ['hall-glass', 'color-mix(in srgb, var(--on-accent) 8%, transparent)'],
  ['hall-glass-edge', 'color-mix(in srgb, var(--on-accent) calc(16% + 30% * (1 - var(--depth))), transparent)'],
  ['st-partial-hatch', 'color-mix(in srgb, var(--signal-partial) 30%, transparent)'],
  ['st-decided-bg', 'color-mix(in srgb, var(--accent-2) 9%, var(--paper))'],
  ['st-decided-grid', 'color-mix(in srgb, var(--accent) 9%, transparent)'],
  ['st-decided-edge', 'color-mix(in srgb, var(--accent-2) 70%, var(--paper))'],
  ['st-decided-ink', 'color-mix(in srgb, var(--accent) 70%, var(--ink))'],
  ['st-nosource-a', 'color-mix(in srgb, var(--ink-3) 10%, var(--paper))'],
  ['st-nosource-b', 'color-mix(in srgb, var(--ink-3) 3%, var(--paper))'],
  ['st-nosource-edge', 'color-mix(in srgb, var(--ink-3) 55%, var(--paper))'],
  ['st-genre-bg', 'color-mix(in srgb, var(--ground) 60%, var(--paper))'],
  ['st-genre-line', 'color-mix(in srgb, var(--ink-3) 35%, var(--paper))'],
  ['st-genre-edge', 'color-mix(in srgb, var(--ink-3) 45%, var(--paper))'],
  ['st-proposed-bg', 'color-mix(in srgb, var(--paper) 55%, transparent)'],
  ['hatch-bad-2', 'color-mix(in srgb, var(--signal-bad) 42%, var(--paper))'],
  ['hatch-acc-2', 'color-mix(in srgb, var(--accent-3) 35%, var(--paper))'],
  ['focus', 'var(--accent-2)'],
  ['focus-halo', 'color-mix(in srgb, var(--accent-2) 14%, transparent)'],
  ['thumb-bg', 'color-mix(in srgb, var(--ink-3) 6%, var(--paper))'],
  ['demo-edge', 'var(--signal-demo-edge)'],
  ['ease', 'cubic-bezier(.2, .8, .2, 1)'],
  ['ease-out', 'cubic-bezier(.16, 1, .3, 1)'],
  /* common.css */
  ['wash', 'color-mix(in srgb,var(--accent-3) 5%,var(--paper))'],
  ['tint', 'color-mix(in srgb,var(--accent-2) 12%,var(--paper))'],
  ['warm', 'color-mix(in srgb,var(--signal-partial) 14%,var(--paper))'],
  ['shade', 'color-mix(in srgb,var(--ink) 45%,transparent)'],
  ['partial-ink', 'color-mix(in srgb,var(--signal-partial) 62%,var(--ink))'],
  ['focus-in', 'inset 0 0 0 2px var(--focus)'],
];

/**
 * Values moved off the prototype so a signal mark reaches 3:1, and text 4.5:1, on every ground it is drawn on (measured by
 * `scripts/floor/contrast-audit.mjs`); each names the prototype's value.
 */
export const CONTRAST_CHANGES: Readonly<Record<string, string>> = {
  'signal-partial': '#b98222',
  'highlight': '#e06c0a',
  'st-decided-edge': 'color-mix(in srgb, var(--accent-2) 65%, var(--paper))',
  // small text on the Hall's glass over the lighter end of its gradient
  'hall-ink-2': 'color-mix(in srgb, var(--on-accent) 80%, var(--accent))',
};

/** The five wings (groups) and the Hall: each sets `--wing`, from which `--wing-ink` and `--wing-pale` derive. */
export const WING_ROLES: readonly (readonly [string, string])[] = [
  ['equipment', 'var(--wing-equipment)'],
  ['story', 'var(--wing-story)'],
  ['assets', 'var(--wing-assets)'],
  ['gameplay', 'var(--wing-gameplay)'],
  ['core', 'var(--wing-core)'],
  ['hall', 'var(--accent)'],
];
export const WING_DERIVED: readonly (readonly [string, string])[] = [
  ['wing-ink', 'color-mix(in srgb, var(--wing) 72%, var(--ink))'],
  ['wing-pale', 'color-mix(in srgb, var(--wing) 10%, var(--paper))'],
];

/** The attribute that scopes every token: `<div data-floor-theme="universal">` (or the game's id). */
export const FLOOR_THEME_ATTR = 'data-floor-theme';
