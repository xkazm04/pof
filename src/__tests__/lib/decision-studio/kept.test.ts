/** A question can end with several options kept: one write, one answer naming them all, and it stays changeable. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-vitest/kept-${process.pid}-${Date.now()}/pof.db`;
});
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { getDb } from '@/lib/db';
import { POST as submitRoute } from '@/app/api/games/[gameId]/studio/submit/route';
import { pickStands } from '@/lib/decision-studio/decisionNow';
import { roundDir } from '@/lib/decision-studio/fileArea';
import { studioMedia } from '@/lib/decision-studio/media';
import { pickDetail } from '@/lib/decision-studio/ownerPick';
import { keptAnswer, pickedIds } from '@/lib/decision-studio/kept';
import { addRound, listAnswers, listExplorations, openExploration, submit } from '@/lib/decision-studio/studio';
import { getStudioDb, type ExplorationRow } from '@/lib/decision-studio/studioDb';
import type { StudioSubmit, VariantVerdict } from '@/lib/decision-studio/types';
import { parseRuling } from '@/lib/floor/model/l2/dimensionRuling';
import { TEXT_MAX, recordOwnerAction, setMeta } from '@/lib/game-status/writes';

const GAME = 'gtai';
const DIMS = ['look.animation', 'vision.pitch', 'story.cast', 'vision.audience', 'play.loop', 'look.art'];
const ok = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => {
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
const row = (id: string) => getStudioDb().prepare('SELECT * FROM studio_explorations WHERE id = ?').get(id) as ExplorationRow;
const pendingInbox = () => getStudioDb().prepare("SELECT id, payload_json FROM gs_inbox WHERE state = 'pending'").all() as { id: string; payload_json: string }[];

beforeAll(() => {
  // A database from before the set was stored: the table without the column.
  getDb().exec(`CREATE TABLE studio_explorations (id TEXT PRIMARY KEY, game_id TEXT NOT NULL, dimension TEXT NOT NULL,
    question TEXT NOT NULL, state TEXT NOT NULL, picked_variant_id TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, owner_note TEXT)`);
  ok(setMeta(GAME, { pitch: 'A game' }));
});

/** An open question with rounds of the given sizes; `ids[r][i]` is option i of round r. */
function question(dimension: string, sizes: number[], opts: { blind?: boolean } = {}) {
  const ex = ok(openExploration(GAME, dimension, `What about ${dimension}?`));
  const ids = sizes.map((size, r) => ok(addRound(GAME, ex.id, {
    direction: `round ${r + 1}`, by: 'agent', ...(opts.blind ? { blind: true } : {}),
    variants: Array.from({ length: size }, (_, i) => ({ kind: 'text' as const, summary: `Option ${r + 1}.${i + 1}`, source: { seat: 'x', model: 'm' } })),
  })).rounds.at(-1)!.variants.map((v) => v.id));
  return { id: ex.id, ids };
}
const marks = (verdict: VariantVerdict, ...ids: string[]) => ids.map((variantId) => ({ variantId, verdict }));
const send = (s: Partial<StudioSubmit> & { explorationId: string }) => submit(GAME, { verdicts: [], ...s });

describe('finishing with what was kept', () => {
  it('adds the column to an old database', () => {
    const cols = getStudioDb().prepare('PRAGMA table_info(studio_explorations)').all() as { name: string }[];
    expect(cols.map((c) => c.name)).toContain('picked_ids_json');
  });

  it('refuses none kept in plain words and writes nothing', () => {
    const q = question(DIMS[0], [2]);
    const r = send({ explorationId: q.id, finish: 'kept', verdicts: marks('drop', q.ids[0][0]) });
    expect(r).toMatchObject({ ok: false, status: 400, error: expect.stringContaining('nothing is marked keep') });
    expect(listExplorations(GAME, { dimension: DIMS[0] })[0].rounds[0].variants[0].verdict).toBe('none');
    expect(pendingInbox()).toEqual([]);
    for (const bad of [{ pickVariantId: q.ids[0][1] }, { override: 'x' }, { more: { direction: 'x' } }, { park: true }]) {
      expect(send({ explorationId: q.id, finish: 'kept', ...bad })).toMatchObject({ ok: false, status: 400 });
    }
    expect(send({ explorationId: q.id, finish: 'all' as never })).toMatchObject({ ok: false, status: 400 });
  });

  it('one kept is the same as picking it', () => {
    const q = question(DIMS[1], [2]);
    const r = ok(send({ explorationId: q.id, finish: 'kept', verdicts: marks('keep', q.ids[0][1]) }));
    expect(r.exploration.pickedVariantId).toBe(q.ids[0][1]);
    expect(r.exploration.pickedVariantIds).toBeUndefined();
    expect(row(q.id).picked_ids_json).toBeNull();
    expect(pendingInbox().find((x) => x.id === r.inboxId)!.payload_json).toContain(`(picked in Decision Studio: ${DIMS[1]} round 1 B)`);
  });

  it('keeps several over two rounds: stored marks and this submit, one inbox item with every file, every reader names all', () => {
    const q = question(DIMS[2], [3, 2], { blind: true });
    const ex = listExplorations(GAME, { dimension: DIMS[2] })[0];
    expect(ex.rounds[0].variants[0].source).toBeUndefined();
    for (const [r, i] of [[0, 2], [1, 0]]) {
      const dir = path.join(roundDir(GAME, q.id, ex.rounds[r].id), 'x');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'a.png'), 'png');
      getStudioDb().prepare('UPDATE studio_variants SET files_json = ? WHERE id = ?').run(JSON.stringify(['x/a.png']), q.ids[r][i]);
    }
    ok(send({ explorationId: q.id, verdicts: marks('keep', q.ids[1][0], q.ids[0][2]) }));
    const before = pendingInbox().length;
    const r = ok(send({ explorationId: q.id, finish: 'kept', note: 'these', verdicts: [...marks('keep', q.ids[0][0]), ...marks('drop', q.ids[0][1])] }));
    const all = [q.ids[0][0], q.ids[0][2], q.ids[1][0]];
    expect(r.exploration).toMatchObject({ state: 'picked', pickedVariantId: all[0], pickedVariantIds: all });
    expect(r.exploration.rounds[0].variants[0].source).toEqual({ seat: 'x', model: 'm' });
    expect(pendingInbox()).toHaveLength(before + 1);
    expect(pickStands(getStudioDb(), GAME, row(q.id))).toBe(true);

    const value = (JSON.parse(pendingInbox().find((x) => x.id === r.inboxId)!.payload_json) as { value: string }).value;
    expect(value).toBe(`Kept 3: round 1 A: Option 1.1; round 1 C: Option 1.3; round 2 A: Option 2.1 - owner note: these (kept 3 in Decision Studio: ${DIMS[2]})`);
    expect(parseRuling(value)).toMatchObject({ kept: 3, note: 'these' });
    expect(parseRuling(value).pick).toBeUndefined();

    const pick = pickDetail(GAME, r.inboxId!)!;
    expect(pick).toMatchObject({ label: 'A', round: 1 });
    expect(pick.kept!.map((k) => `${k.round}${k.label}`)).toEqual(['1A', '1C', '2A']);
    expect(pick.kept!.flatMap((k) => k.files).map((f) => [path.isAbsolute(f.path), f.gone])).toEqual([[true, undefined], [true, undefined]]);
    expect(pick.others).toEqual([{ round: 1, label: 'B', verdict: 'drop' }]);

    const answer = ok(listAnswers(GAME)).answers.find((a) => a.explorationId === q.id)!;
    expect(answer.picked!.variantId).toBe(all[0]);
    expect(answer.kept!.map((k) => k.variantId)).toEqual(all);
    expect(studioMedia(GAME).dimensions[DIMS[2]].kept!.map((k) => k.variantId)).toEqual(all);

    // The same set again is refused; an answer changed elsewhere lets it be made the answer again.
    expect(send({ explorationId: q.id, finish: 'kept' })).toMatchObject({ ok: false, status: 409 });
    ok(recordOwnerAction(GAME, { kind: 'answer', dimension: DIMS[2], value: 'Something else' }));
    expect(pickStands(getStudioDb(), GAME, row(q.id))).toBe(false);
    ok(send({ explorationId: q.id, finish: 'kept' }));
    expect(pickStands(getStudioDb(), GAME, row(q.id))).toBe(true);

    // A single pick replaces the set (also the one the set began with), and a new set replaces the pick.
    const one = ok(send({ explorationId: q.id, pickVariantId: all[0] }));
    expect(one.exploration.pickedVariantIds).toBeUndefined();
    expect(pickedIds(row(q.id))).toEqual([all[0]]);
    const again = ok(send({ explorationId: q.id, finish: 'kept', verdicts: marks('none', all[0]) }));
    expect(again.exploration.pickedVariantIds).toEqual(all.slice(1));
    ok(send({ explorationId: q.id, override: undefined, pickVariantId: q.ids[1][1] }));
    expect(pickedIds(row(q.id))).toEqual([q.ids[1][1]]);
  });

  it('stops a council run still working on the question', () => {
    const q = question(DIMS[3], [2]);
    getStudioDb().prepare(`INSERT INTO studio_council_runs (run_id, game_id, exploration_id, round_id, direction, blind, state, note, created_at, settled_at)
      VALUES ('cr-gone', ?, ?, 'r-x', 'more', 1, 'running', NULL, ?, NULL)`).run(GAME, q.id, new Date().toISOString());
    ok(send({ explorationId: q.id, finish: 'kept', verdicts: marks('keep', ...q.ids[0]) }));
    expect(getStudioDb().prepare("SELECT state FROM studio_council_runs WHERE run_id = 'cr-gone'").get()).toEqual({ state: 'failed' });
  });

  it('cuts a long set with its number', () => {
    const kept = Array.from({ length: 12 }, (_, i) => ({ n: 1, label: String.fromCharCode(65 + i), summary: 's'.repeat(600) }));
    const value = keptAnswer(kept, 'look.art', 'n'.repeat(1900));
    expect(value.length).toBeLessThanOrEqual(TEXT_MAX);
    expect(value).toMatch(/^Kept 12: round 1 A: s+; .*and (\d+) more - owner note: n+ \(kept 12 in Decision Studio: look\.art\)$/);
    const q = question(DIMS[4], [12]);
    getStudioDb().prepare('UPDATE studio_variants SET summary = ? WHERE round_id = (SELECT round_id FROM studio_variants WHERE id = ?)').run('s'.repeat(600), q.ids[0][0]);
    const r = ok(send({ explorationId: q.id, finish: 'kept', verdicts: marks('keep', ...q.ids[0]) }));
    expect(pickStands(getStudioDb(), GAME, row(q.id))).toBe(true);
    expect(pendingInbox().find((x) => x.id === r.inboxId)!.payload_json).toContain('and 6 more');
  });

  it('is the page\'s alone: without its token the route answers 403', async () => {
    const q = question(DIMS[5], [2]);
    const res = await submitRoute(new NextRequest(`http://localhost/api/games/${GAME}/studio/submit`, {
      method: 'POST', body: JSON.stringify({ explorationId: q.id, finish: 'kept', verdicts: marks('keep', ...q.ids[0]) }),
    }), { params: Promise.resolve({ gameId: GAME }) });
    expect(res.status).toBe(403);
    expect(row(q.id).state).toBe('exploring');
  });
});
