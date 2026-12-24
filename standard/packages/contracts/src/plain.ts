/**
 * The names and rules of the formats that need no schema: a page imports them as `@pof-std/contracts/plain`. The index
 * builds the schemas of every format when it is loaded, about 190 KB a page parses before it can start; nothing here may
 * import a value from a module that uses zod. Each name is also exported beside its schema, so the index has them all.
 */
import type { ThoughtKind } from './dispatch.ts';
import type { PlanRoomId } from './production.ts';

/* ------------------------------------------------------------ the plan */

/**
 * The honesty of an area, which the page must show (prototype `data/SCHEMA.md`): `measured` a real count exists;
 * `partial` something real, not what the name promises; `decision-only` decided, nothing counted; `no-source`
 * nothing measures it; `not-in-genre` deliberately absent; `proposed` an area nobody has started (no number).
 */
export const AREA_STATES = ['measured', 'partial', 'decision-only', 'no-source', 'not-in-genre', 'proposed'] as const;

/** The layer-1 token names of the prototype's universal theme (`app/themes.js`), in its order. */
export const FLOOR_THEME_TOKEN_NAMES = [
  'paper', 'ground', 'ground-2', 'ink', 'ink-2', 'ink-3', 'line', 'line-2',
  'accent', 'accent-2', 'accent-3', 'action', 'action-ink', 'action-hover', 'screen', 'screen-label', 'on-accent',
  'signal-ok', 'signal-bad', 'signal-bad-ink', 'signal-wait', 'signal-partial', 'signal-attn', 'signal-attn-edge',
  'signal-attn-ink', 'signal-demo', 'signal-demo-ink', 'signal-demo-edge', 'signal-live',
  'highlight', 'highlight-edge',
  'wing-equipment', 'wing-story', 'wing-assets', 'wing-gameplay', 'wing-core', 'on-wing',
  'font-display', 'font-ui', 'font-label', 'label-case',
  'radius-s', 'radius-m', 'radius-l', 'edge-w', 'shadow-ink', 'depth', 'shadow-x',
  'grain', 'halftone', 'misregister',
  'art-filter', 'art-blend',
] as const;

/** Functions that take a picture's address as a plain string, with no `url(...)` around it. */
const LOADERS = /^(?:-webkit-)?(?:image-set|image|cross-fade|src)$/i;

/**
 * Whether a value names something to load other than an inline `data:` image, outside `url(...)`: a string argument
 * of a loader function (`image-set("https://...")`).
 */
function loadsByString(v: string): boolean {
  const open: string[] = [];
  for (const m of v.matchAll(/url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)|"([^"]*)"|'([^']*)'|([\w-]*)\(|\)/gi)) {
    if (m[3] !== undefined) open.push(m[3]);
    else if (m[0] === ')') open.pop();
    else {
      const text = m[1] ?? m[2];
      if (text !== undefined && open.some((f) => LOADERS.test(f)) && !/^type$/i.test(open.at(-1) ?? '') && !/^\s*data:image\//i.test(text)) return true;
    }
  }
  return false;
}

/** What a value leaves open at its end, or null: joined to the next declaration it would swallow it. */
function leftOpen(v: string): string | null {
  // Whole strings and url(...) arguments are gone; a quote or a comment mark still here was never closed.
  const bare = v.replace(/url\(\s*(?:"[^"\n\r\f]*"|'[^'\n\r\f]*'|[^)"']*)\s*\)/gi, '').replace(/"[^"\n\r\f]*"|'[^'\n\r\f]*'/g, '');
  if (/["']/.test(bare)) return 'must close its quotes';
  if (/\/\*|\*\//.test(bare)) return 'must not hold a comment';
  const open: string[] = [];
  for (const c of bare.replace(/[^()[\]]/g, '')) {
    if (c === '(' || c === '[') open.push(c);
    else if (open.pop() !== (c === ')' ? '(' : '[')) return 'must close its brackets';
  }
  return open.length > 0 ? 'must close its brackets' : null;
}

/**
 * Why a token value is refused, or null. A value is one CSS value: no declaration or block breaks, no markup, and
 * the only picture allowed is an inline `data:` image (a theme never makes the page fetch from elsewhere), whether
 * it is named by `url(...)` or as a string (`image-set("...")`). An escape is refused: `\75rl(` is `url(` to a browser.
 */
export function themeValueProblem(v: string): string | null {
  if (v.length === 0 || v.length > 1200) return 'must be 1-1200 characters';
  // Outside quoted strings and url(...) arguments (a data: URL carries `;base64`); markup is refused everywhere.
  const bare = v.replace(/url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)/gi, 'url()').replace(/"[^"]*"|'[^']*'/g, '""');
  if (/[;{}<>]/.test(bare) || /[<>]/.test(v)) return 'must be one CSS value (no ; { } < >)';
  if (v.includes('\\')) return 'must not use a backslash';
  // A quoted argument is consumed whole, so a `url(#id)` inside an inline SVG is not read as a second url().
  for (const m of v.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi)) {
    const target = (m[1] ?? m[2] ?? m[3] ?? '').trim();
    if (!/^data:image\//i.test(target)) return 'url() must be an inline data:image';
  }
  if (/url\(/i.test(v.replace(/url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)/gi, ''))) return 'url() must be closed';
  if (loadsByString(v)) return 'image-set(), image(), cross-fade() and src() must name an inline data:image';
  return leftOpen(v);
}

/* ------------------------------------------------------------ decisions */

/** The decision states with their owner-facing labels (wire ids in `DecisionStateSchema`, `status.ts`). */
export const DECISION_STATE_LABELS = [
  { id: 'open', label: 'Not started', meaning: 'Nothing decided yet; waiting its turn.' },
  { id: 'asked', label: 'Asked now', meaning: 'The one dimension the agent is asking about right now.' },
  { id: 'proposed', label: 'Proposed', meaning: 'The agent drafted an answer; it waits for the creator to confirm or change it.' },
  { id: 'confirmed', label: 'Confirmed', meaning: 'The creator agreed. Can still change.' },
  { id: 'locked', label: 'Locked', meaning: 'The creator fixed it; agents may not change it.' },
  { id: 'evidenced', label: 'Proven', meaning: 'Backed by evidence from the game itself: a test, a build, a playthrough.' },
  { id: 'blocked', label: 'Blocked', meaning: 'Cannot move until something else is settled; names what.' },
  { id: 'na', label: 'Not needed', meaning: 'Does not apply to this game, with the reason.' },
] as const;

/* ------------------------------------------------------------ thoughts */

export const THOUGHT_KINDS = ['character', 'quest', 'gameplay', 'device', 'other'] as const;
export const THOUGHT_KIND_LABEL: Readonly<Record<ThoughtKind, string>> = {
  character: 'Character', quest: 'Quest', gameplay: 'Gameplay', device: 'Device', other: 'Other',
};
/** The room a kind's thought is drawn in; `other` goes where the agent's recipe says (Vision until it does). */
export const THOUGHT_KIND_ROOM: Readonly<Record<ThoughtKind, PlanRoomId>> = {
  character: 'characters', quest: 'story', gameplay: 'vision', device: 'tech', other: 'vision',
};

/** The most records one thought takes. More would not fit the answer an agent reads its brief from (`dispatch.md`). */
export const THOUGHT_RECORDS_MAX = 200;

/** Who works a thought: the owner's own Claude Code session, or a run Poof starts in its own worktree. */
export const THOUGHT_WORKERS = ['session', 'poof'] as const;
