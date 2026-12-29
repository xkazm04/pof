import fs from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { seatsFrom } from '@/lib/council/presets';
import { configureCouncilRunner, startRun, waitForRun } from '@/lib/council/runner';
import type { SeatAdapter } from '@/lib/council/seats/types';

it('fails a judge seat that leaves its score null instead of recording a zero', async () => {
  const dir = makeTempDir('council-null-score-');
  const areaRoot = path.join(dir, 'games');
  fs.mkdirSync(areaRoot);
  const seats = seatsFrom([
    { cli: 'claude', model: 'fake-proposer', label: 'Proposer' },
    { cli: 'codex', model: 'fake-judge', label: 'Judge' },
  ]);
  const adapter: SeatAdapter = { run: async () => ({ ok: true, text: 'Use a lantern as the checkpoint.' }) };
  configureCouncilRunner({ adapters: { claude: adapter, codex: adapter }, areaRoot, slotDir: path.join(dir, 'slots') });
  const attempt = startRun({
    mode: 'attempts', brief: { kind: 'text', prompt: 'Suggest a checkpoint.' },
    seats: [seats[0]], outDir: path.join(areaRoot, 'attempt'), origin: 'test',
  });
  const source = await waitForRun(attempt.id);
  expect(source?.outputs[0].state).toBe('done');
  const outputId = source!.outputs[0].id;

  const judgeAdapter: SeatAdapter = {
    run: async () => ({ ok: true, json: { scores: { [outputId]: { score: null, reason: 'Could not assess this option.' } } } }),
  };
  configureCouncilRunner({ adapters: { claude: adapter, codex: judgeAdapter }, areaRoot, slotDir: path.join(dir, 'slots') });
  const judge = startRun({
    mode: 'judge', brief: { kind: 'text', prompt: 'Score the checkpoint.', of: { runId: attempt.id } },
    seats: [seats[1]], outDir: path.join(areaRoot, 'judge'), origin: 'test',
  });
  const result = await waitForRun(judge.id);
  expect(result?.outputs[0].scores?.[outputId]).toBeUndefined();
  expect(result?.outputs[0].state).toBe('failed');
});
