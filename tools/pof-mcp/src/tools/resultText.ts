import type { ToolDef } from './shared.js';

/**
 * A handler's answer as the text the agent reads.
 *
 * Compact JSON: indentation was 23% of the recorded example answers (16 of them, 2026-12-23) and carries nothing. And bounded: a client cuts or
 * refuses an answer past its own limit (Claude Code stops at 25,000 tokens), and then the agent has either nothing or
 * a broken half. Here the long lists, maps and texts are shortened instead, the shape stays, and a second text block
 * says what was left out and which arguments narrow the call. `full: true` is a caller asking for all of it.
 */

/** About 25,000 tokens of JSON, the size at which a client stops reading. */
export const RESULT_MAX_CHARS = 80_000;

interface Cut { shown: number; total: number; unit: string }
interface Level { list: number; map: number; text: number }

/** Tried in order until the answer fits. Lists go first; long texts and maps only when lists are not the weight. */
const LEVELS: Level[] = [
  { list: 200, map: Infinity, text: Infinity },
  { list: 100, map: Infinity, text: 20_000 },
  { list: 50, map: 500, text: 8_000 },
  { list: 20, map: 200, text: 4_000 },
  { list: 10, map: 100, text: 2_000 },
  { list: 5, map: 50, text: 1_000 },
  { list: 2, map: 20, text: 300 },
];

function shorten(value: unknown, level: Level, path: string, cuts: Map<string, Cut>): unknown {
  const cut = (shown: number, total: number, unit: string) => {
    const at = path || 'the list';
    const c = cuts.get(at) ?? { shown: 0, total: 0, unit };
    cuts.set(at, { shown: c.shown + shown, total: c.total + total, unit });
  };
  if (typeof value === 'string') {
    if (value.length <= level.text) return value;
    cut(level.text, value.length, ' characters');
    return `${value.slice(0, level.text)}…`;
  }
  if (Array.isArray(value)) {
    if (value.length > level.list) cut(level.list, value.length, '');
    return value.slice(0, level.list).map((v) => shorten(v, level, `${path}[]`, cuts));
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value);
    if (entries.length > level.map) cut(level.map, entries.length, ' entries');
    return Object.fromEntries(entries.slice(0, level.map).map(([k, v]) => [k, shorten(v, level, path ? `${path}.${k}` : k, cuts)]));
  }
  return value;
}

/** The optional arguments this call did not use: what is left to narrow it with. */
function narrowing(tool: Pick<ToolDef, 'inputSchema'>, args: Record<string, unknown>): string {
  const { properties = {}, required = [] } = tool.inputSchema as { properties?: Record<string, unknown>; required?: string[] };
  const left = Object.keys(properties).filter((k) => k !== 'full' && !required.includes(k) && args[k] == null);
  const parts = [
    ...(left.length ? [`narrow the call with ${left.join(', ')}`] : []),
    ...('full' in properties ? ['pass full: true for all of it'] : []),
  ];
  return parts.length ? ` To see the rest, ${parts.join(', or ')}.` : ' The rest is in the app.';
}

export function resultContent(
  tool: Pick<ToolDef, 'name' | 'inputSchema'>,
  args: Record<string, unknown>,
  result: unknown,
): Array<{ type: 'text'; text: string }> {
  if (result === undefined) return [{ type: 'text', text: 'Done. The app returned no data.' }];
  if (typeof result === 'string') return [{ type: 'text', text: result }];
  // One pass through JSON first, so a cut is judged on what the agent would read (a dropped `undefined`, a date as text).
  const whole = JSON.stringify(result);
  // Hall answers already page by timestamp. Shortening a page would advance its cursor past omitted data.
  if (whole.length <= RESULT_MAX_CHARS || args.full === true || tool.name === 'poof_brief_get' || tool.name === 'pof_decide_answers') {
    return [{ type: 'text', text: whole }];
  }
  const value: unknown = JSON.parse(whole);
  for (const level of LEVELS) {
    const cuts = new Map<string, Cut>();
    const text = JSON.stringify(shorten(value, level, '', cuts));
    if (text.length > RESULT_MAX_CHARS) continue;
    const left = [...cuts].map(([at, c]) => `${at}: ${c.shown} of ${c.total}${c.unit}`).join('; ');
    return [
      { type: 'text', text },
      { type: 'text', text: `This answer was shortened from ${whole.length} characters. Shown: ${left}.${narrowing(tool, args)}` },
    ];
  }
  throw new Error(`the answer is ${whole.length} characters, too long to read even when shortened.${narrowing(tool, args)}`);
}
