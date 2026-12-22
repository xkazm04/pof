import type { ToolDef } from './shared.js';

/**
 * The dispatch door: a call's arguments against the tool's published `inputSchema`, before the handler runs.
 *
 * It checks the TOP LEVEL only: unknown names, missing required ones, types, closed lists, and the element type of
 * an array of plain values. What is inside an object or a list of objects stays with the app's route, which owns those
 * shapes and words its own refusals. A schema that is narrower than its handler is therefore a bug here, not a hint:
 * widen the schema.
 */

interface Spec { type?: string; enum?: readonly unknown[]; anyOf?: Spec[]; items?: Spec }
interface Schema { properties?: Record<string, Spec>; required?: string[] }

const WANT: Record<string, string> = {
  string: 'a string', number: 'a number', integer: 'a whole number', boolean: 'true or false', object: 'an object', array: 'an array',
};

const TESTS: Record<string, (v: unknown) => boolean> = {
  string: (v) => typeof v === 'string',
  number: (v) => typeof v === 'number' && Number.isFinite(v),
  integer: (v) => Number.isInteger(v),
  boolean: (v) => typeof v === 'boolean',
  object: (v) => typeof v === 'object' && v !== null && !Array.isArray(v),
  array: (v) => Array.isArray(v),
};

const hasType = (spec: Spec, v: unknown) => spec.type === undefined || (TESTS[spec.type]?.(v) ?? true);

/** The value as the caller would recognise it, short. */
function shown(v: unknown): string {
  if (Array.isArray(v)) return `an array of ${v.length}`;
  if (v !== null && typeof v === 'object') return 'an object';
  const s = JSON.stringify(v) ?? String(v);
  return `the ${typeof v} ${s.length > 60 ? `${s.slice(0, 59)}…` : s}`;
}

function valueProblem(name: string, spec: Spec, v: unknown): string | null {
  if (spec.anyOf) {
    const fits = spec.anyOf.filter((s) => hasType(s, v));
    if (fits.length === 0) return `"${name}" must be ${spec.anyOf.map((s) => WANT[s.type ?? ''] ?? 'another shape').join(' or ')}; got ${shown(v)}`;
    const problems = fits.map((s) => valueProblem(name, s, v));
    return problems.includes(null) ? null : problems[0];
  }
  if (!hasType(spec, v)) return `"${name}" must be ${WANT[spec.type!]}; got ${shown(v)}`;
  if (spec.enum && !spec.enum.includes(v)) return `"${name}" must be one of: ${spec.enum.join(', ')}; got ${JSON.stringify(v)}`;
  if (Array.isArray(v) && spec.items?.type && spec.items.type !== 'object') {
    for (const [i, item] of v.entries()) {
      const p = valueProblem(`${name}[${i}]`, spec.items, item);
      if (p) return p;
    }
  }
  return null;
}

const plain = (s: string) => s.toLowerCase().split('_').join('').split('-').join('');

/** Edit distance, for "did you mean": argument names are short, so the plain table is enough. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

function nearest(name: string, known: string[]): string | undefined {
  const scored = known.map((k) => ({ k, d: distance(plain(name), plain(k)) })).sort((a, b) => a.d - b.d);
  return scored[0] && scored[0].d <= Math.max(1, Math.floor(name.length / 4)) ? scored[0].k : undefined;
}

/** Everything wrong with this call, in one message the caller can act on; null when it may run. */
export function argumentError(tool: Pick<ToolDef, 'name' | 'inputSchema'>, args: Record<string, unknown>): string | null {
  const { properties = {}, required = [] } = tool.inputSchema as Schema;
  const known = Object.keys(properties);
  const problems: string[] = [];
  for (const name of required) {
    if (args[name] === undefined || args[name] === null) problems.push(`"${name}" is required`);
  }
  for (const [name, v] of Object.entries(args)) {
    if (!Object.hasOwn(properties, name)) {
      const near = nearest(name, known);
      problems.push(`unknown argument "${name}"${near ? ` (did you mean "${near}"?)` : ''}`);
    } else if (v !== undefined && v !== null) {
      const p = valueProblem(name, properties[name], v);
      if (p) problems.push(p);
    }
  }
  if (problems.length === 0) return null;
  const accepted = known.length ? known.map((k) => (required.includes(k) ? `${k} (required)` : k)).join(', ') : 'no arguments';
  return `${tool.name} was not run: ${problems.join('; ')}. Accepted: ${accepted}.`;
}
