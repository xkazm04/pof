/**
 * Server-only: what keeps a whole-part replace from losing data unseen. A write may name the `mark` of the part it was
 * read from (`basedOn`); a part changed since is refused. Every write says what it took out.
 */
import { createHash } from 'node:crypto';
import { FACETS, type Production } from '@pof-std/contracts';
import type { ProductionPart } from './productionRead';

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => v !== null && typeof v === 'object' && !Array.isArray(v);

const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted)
  : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

/** The version of a stored part, from its content. `tools/pof-mcp` (`productionParts.ts`) computes the same. */
export function partMark(value: unknown): string {
  return createHash('sha1').update(JSON.stringify(sorted(value ?? null))).digest('hex').slice(0, 12);
}

/** Why the write can not go ahead on the parts it was read from; nothing when it names no mark. */
export function staleParts(basedOn: unknown, given: readonly ProductionPart[], stored: Production | undefined): { error: string; status: 400 | 409 } | undefined {
  if (basedOn === undefined) return undefined;
  if (!isObj(basedOn) || Object.keys(basedOn).some((k) => !(given as readonly string[]).includes(k))) {
    return { status: 400, error: `basedOn is { <part>: mark } for parts this write gives (${given.join(', ')}); the mark comes from poof_status_get { part }` };
  }
  const stale = given.filter((k) => basedOn[k] !== undefined && basedOn[k] !== partMark(stored?.[k]));
  if (!stale.length) return undefined;
  const reads = stale.map((k) => `poof_status_get { part: "${k}" }`).join(' and ');
  return { status: 409, error: `the stored ${stale.join(' and ')} changed since you read it, so nothing was written. Read again with ${reads}, redo your change and write it with the new mark` };
}

interface Entry { key: string; inner: string[] }

function entries(part: ProductionPart, value: unknown): Entry[] {
  const list = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isObj) : []);
  const top = part === 'achievements' ? list(isObj(value) ? value.items : undefined) : list(value);
  return top.map((e) => ({
    key: String(e.id),
    inner: part === 'acts' ? list(e.beats).map((b) => `beat "${String(b.label)}"`)
      : part === 'inventory' ? list(e.items).map((i) => `item "${String(i.name)}"`)
        : part === 'characters' ? FACETS.flatMap((f) => list((e.facets as Record<string, Rec> | undefined)?.[f]?.items).map((i) => `${f} "${String(i.label)}"`))
          : [],
  }));
}

const SHOWN = 8;

/** What `after` no longer holds of `before`: whole entries, and inside the entries that stay. A renamed one counts. */
export function removedBy(parts: readonly ProductionPart[], before: Production | undefined, after: Rec): { removed?: string } {
  const said = parts.flatMap((part) => {
    const now = new Map(entries(part, after[part]).map((e) => [e.key, new Set(e.inner)]));
    const gone = entries(part, before?.[part]).flatMap((e) => {
      const kept = now.get(e.key);
      return kept ? e.inner.filter((i) => !kept.has(i)).map((i) => `${e.key} ${i}`) : [e.key];
    });
    return gone.length ? [`${part}: ${gone.length} removed (${gone.slice(0, SHOWN).join(', ')}${gone.length > SHOWN ? `, and ${gone.length - SHOWN} more` : ''})`] : [];
  });
  return said.length ? { removed: said.join('; ') } : {};
}
