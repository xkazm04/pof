/**
 * From the owner's click to the Hall, with FAKE seats (no model is called): a preset council is started by `submit`,
 * stands in the Hall as the owner's run, lands as one blind round on the next read even when nobody was told it ended,
 * and proves nothing.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { configureCouncilRunner, waitForRun } from '@/lib/council/runner';
import { fileAreaRoot } from '@/lib/council/area';
import { exploreRoot } from '@/lib/decision-studio/fileArea';
import { getStudioDb } from '@/lib/decision-studio/studioDb';
import { openExploration, submit } from '@/lib/decision-studio/studio';
import { floorGame } from '@/lib/floor/read/game';
import { buildHall } from '@/lib/floor/read/hall';
import { FloorHallSchema } from '@/lib/floor/types';

const G = 'gtai';
let dir = '';
let slots = '';
afterAll(() => {
  configureCouncilRunner({});
  for (const d of [dir, slots]) if (d) fs.rmSync(d, { recursive: true, force: true });
});

const hall = () => {
  const game = floorGame(G, { root: null });
  if (!game.ok) throw new Error(game.error.error);
  return FloorHallSchema.parse(buildHall(game.data, { demo: false, lanes: (id) => ({ gameId: id, readAt: '', configured: false, reason: 'none', roots: [] }) }));
};

it('a council asked from a question comes back as its next round, once, and marks nothing proven', async () => {
  slots = fs.mkdtempSync(path.join(path.dirname(fileAreaRoot()), 'slots-'));
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => { release = r; });
  const run = async () => { await gate; return { ok: true as const, text: 'One breath.\nWhy.', usage: { inputTokens: 7, outputTokens: 3 } }; };
  configureCouncilRunner({ adapters: { claude: { run }, codex: { run } }, areaRoot: fileAreaRoot(), refRoots: () => [], slotDir: slots });
  const ex = openExploration(G, 'vision.pitch', 'Which pitch?');
  if (!ex.ok) throw new Error(ex.error);
  dir = path.join(exploreRoot(G), ex.data.id);
  const started = submit(G, { explorationId: ex.data.id, verdicts: [], more: { direction: 'Shorter', preset: 'opus-vs-sol', kind: 'text' } });
  if (!started.ok || !started.data.councilRunId) throw new Error(started.ok ? 'no run' : started.error);
  const runId = started.data.councilRunId;

  const during = hall();
  expect(during.explorations.find((x) => x.id === ex.data.id)?.studioStatus).toBe('generating');
  const op = during.operations.find((o) => o.id === `${G}:council:${runId}`) as unknown as { open: boolean; council: Record<string, unknown> };
  expect(op.open).toBe(true);
  expect(op.council).toMatchObject({ startedBy: 'owner', blind: true, brief: 'Shorter' });
  expect(JSON.stringify(op.council.seats)).not.toMatch(/opus|sol\b/i);

  // Poof restarted as far as the Studio knows: the run ends and nobody lands it until the Hall is read.
  release();
  await waitForRun(runId);
  getStudioDb().prepare(`UPDATE studio_council_runs SET state = 'running' WHERE run_id = ?`).run(runId);
  const after = hall();
  const again = hall();
  const landed = again.explorations.find((x) => x.id === ex.data.id);
  expect(landed?.rounds.map((r) => [r.by, r.blind, r.variants.length])).toEqual([['council', true, 2]]);
  expect(landed?.studioStatus).toBe('waiting-on-you');
  const decision = after.decisions.find((d) => d.id === `${G}:vision.pitch`);
  expect(decision?.state).not.toBe('proven');
  expect(getStudioDb().prepare('SELECT COUNT(*) AS n FROM gs_evidence WHERE game_id = ?').get(G)).toEqual({ n: 0 });
});
