/**
 * Poof counts the lore itself and refuses what has no source (`loreWrites.ts`, `loreCounts.ts`, `loreChecks.ts`); the
 * guide's example (`tools/pof-mcp`, `poof_status_guide { topic: "lore" }`) is accepted by the real writer.
 */
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LORE_GAP_KINDS, LoreSchema, type Lore } from '@pof-std/contracts';
import { setLore } from '@/lib/game-status/loreWrites';
import { countLore } from '@/lib/game-status/loreCounts';

const G = 'lanternfall';
const T0 = new Date('2026-12-21T10:00:00.000Z');
const load = () => import(path.resolve(process.cwd(), 'tools/pof-mcp/src/tools/loreGuide.ts')) as Promise<{ LORE_EXAMPLE: Record<string, unknown>; LORE_GUIDE: string }>;

let db: Database.Database;
let example: Record<string, unknown>;
beforeEach(async () => { db = new Database(':memory:'); example = structuredClone((await load()).LORE_EXAMPLE); });
afterEach(() => { db.close(); });

const write = (body: Record<string, unknown>) => setLore(G, body, { db, now: T0 });
const stored = () => JSON.parse((db.prepare('SELECT body_json FROM gs_lore WHERE game_id = ?').get(G) as { body_json: string }).body_json) as Lore;
const lastLine = () => (db.prepare('SELECT what FROM gs_history WHERE game_id = ? ORDER BY id DESC LIMIT 1').get(G) as { what: string }).what;
const errorOf = (r: ReturnType<typeof setLore>) => (r.ok ? 'accepted' : r.error);
type Doc = { characters: { id: string; facets: Record<string, Record<string, unknown>>; mentions: { events: string[] }; faction?: string; score?: unknown }[]; timeline: Record<string, unknown>[]; gaps: { id: string; about?: Record<string, string[]> }[] };
const doc = () => example as unknown as Doc;

describe('the guide\u2019s lore example', () => {
  it('is accepted by the real writer, and Poof counts it', () => {
    const r = write(example);
    expect(errorOf(r)).toBe('accepted');
    expect(r.ok && r.data.linksNotFound).toBeUndefined();
    const lore = stored();
    expect(LoreSchema.safeParse(lore).success).toBe(true);
    expect(lore.characters[0].score).toEqual({ done: 1, partial: 0, missing: 1, unknown: 6 });
    expect(lore.counts.characters).toMatchObject({ total: 1, inL1: 0, documentOnly: 1, byKind: { protagonist: 1 } });
    expect(lore.counts.characters.facets.perFacet.secret.missing).toBe(1);
    expect(lore.counts.gaps).toEqual({ total: 1, byKind: { 'open-decision': 1 } });
    expect(lastLine()).toBe('Lore set: 1 character, 0 places, 1 event, 1 hole');
  });

  it('names every kind of hole and every status', async () => {
    const { LORE_GUIDE } = await load();
    for (const k of [...LORE_GAP_KINDS, 'owner-approved', 'design', 'game data', 'draft', 'proposal']) expect(LORE_GUIDE).toContain(k);
  });
});

describe('figures', () => {
  it('uses none that were sent and says so', () => {
    const counted = countLore(example as unknown as Lore);
    const wrong = { ...counted, counts: { ...counted.counts, gaps: { total: 9, byKind: {} } } };
    wrong.characters = [{ ...wrong.characters[0], score: { done: 8, partial: 0, missing: 0, unknown: 0 } }];
    const r = write(wrong);
    expect(r.ok && r.data.note).toContain('counts and 1 score');
    expect(stored().counts.gaps.total).toBe(1);
    expect(stored().characters[0].score.done).toBe(1);
    const right = write({ ...counted });
    expect(right.ok && right.data).toEqual({ changed: false });
  });
});

describe('refusals', () => {
  it('a done or partial topic without a source, naming the first five and how many more', () => {
    for (const k of ['backstory', 'motivation', 'voice', 'relationships', 'appearances', 'look']) doc().characters[0].facets[k] = { state: 'partial' };
    const e = errorOf(write(example));
    expect(e).toContain('character "mara" (backstory is partial)');
    expect(e).toContain('(+1 more)');
    expect(e).toContain('poof_status_guide { topic: "lore" }');
    expect(db.prepare('SELECT count(*) AS n FROM gs_lore').get()).toEqual({ n: 0 });
  });

  it('a written event without an excerpt, a repeated id and a hole about nothing', () => {
    delete doc().timeline[0].excerpt;
    doc().timeline.push({ ...doc().timeline[0], state: 'outlined' });
    doc().gaps[0].about = { characters: ['nobody'] };
    const e = errorOf(write(example));
    expect(e).toContain('A written event needs a source and an excerpt');
    expect(e).toContain('event "storm"');
    expect(e).toContain('hole "mara-secret" (about "nobody")');
  });

  it('names a shape problem in words', () => {
    doc().characters[0].facets.look = { state: 'later' };
    delete (example as { sources?: unknown }).sources;
    const e = errorOf(write(example));
    expect(e).toContain('character "mara" > facets > look > state');
    expect(e).toContain('sources: is missing');
  });

  it('keeps other references that lead nowhere and names them', () => {
    doc().characters[0].faction = 'keepers';
    doc().characters[0].mentions.events = ['storm', 'fire'];
    const r = write(example);
    expect(r.ok && r.data.linksNotFound).toEqual(['character "mara": faction "keepers"', 'character "mara": mentions.events "fire"']);
    expect(stored().characters[0].mentions.events).toEqual(['storm', 'fire']);
  });
});
