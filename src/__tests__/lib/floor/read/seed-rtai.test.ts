/**
 * The RTAI seed (`scripts/floor/seed-rtai.mjs`) builds payloads the real write ops accept: its dry-run plan is pushed
 * through `setLore`, `setSurvey` and `importAssets` on an in-memory store (survey files checked against the plan's own
 * copies). Skipped when the prototype folder (outside git, `.contest/`) is not on this machine.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setSurvey } from '@/lib/game-status/floorWrites';
import { setLore } from '@/lib/game-status/loreWrites';
import { importAssets, type AssetInput } from '@/lib/game-status/writes';

const REPO = path.resolve(__dirname, '../../../../..');
const PROTO = path.join(REPO, '.contest', 'prototypes', 'floorplan-v2-baseline');
const SEED = path.join(REPO, 'scripts', 'floor', 'seed-rtai.mjs');
const have = fs.existsSync(path.join(PROTO, 'data', 'l2.json'));

interface SeedPlan { copies: { src: string; rel: string }[]; ops: { op: string; body: Record<string, unknown> }[] }
type SeedModule = { buildSeed: (proto: string) => SeedPlan; stripNulls: (v: unknown) => unknown };
const load = async () => (await import(/* @vite-ignore */ pathToFileURL(SEED).href)) as SeedModule;

let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); });
afterEach(() => { db.close(); });
const now = new Date('2026-12-21T12:00:00.000Z');

describe('seed-rtai', () => {
  it('strips nulls deeply', async () => {
    const { stripNulls } = await load();
    expect(stripNulls({ a: null, b: [1, null, { c: null, d: 2 }] })).toEqual({ b: [1, { d: 2 }] });
  });

  it.skipIf(!have)('builds lore, survey and media payloads the write ops accept', async () => {
    const plan = (await load()).buildSeed(PROTO);
    const op = (name: string) => plan.ops.find((o) => o.op === name)!.body;
    const copied = new Set(plan.copies.map((c) => c.rel));
    for (const c of plan.copies) expect(fs.existsSync(c.src), c.src).toBe(true);

    const lore = setLore('rtai', op('setLore'), { db, now });
    expect(lore.ok ? lore.data.changed : lore.error).toBe(true);

    const survey = setSurvey('rtai', op('setSurvey'), { db, now, fileExists: (_g, rel) => copied.has(rel) });
    expect(survey.ok ? survey.data.changed : survey.error).toBe(true);

    const assets = op('importAssets').assets as AssetInput[];
    const r = importAssets('rtai', assets, { db, now, by: 'Claude Code' });
    expect(r.ok ? r.data.added : r.error).toBe(assets.length);
    for (const a of assets) expect(copied.has(a.path!), a.path).toBe(true);
    const linked = db.prepare("SELECT count(*) n FROM gs_assets WHERE game_id = 'rtai' AND media_json LIKE '%\"for\"%'").get() as { n: number };
    expect(linked.n).toBe(assets.length);
  });
});
