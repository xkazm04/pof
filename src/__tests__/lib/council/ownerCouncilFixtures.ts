/** What the owner-council tests share: fake seats, folders of their own, and run rows written without starting anything. */
import fs from 'node:fs';
import path from 'node:path';
import { configureCouncilRunner } from '@/lib/council/runner';
import { getCouncilDb, insertRun } from '@/lib/council/councilDb';
import { seatsFrom } from '@/lib/council/presets';
import { buildCouncil } from '@/lib/floor/read/hall/council';
import type { FloorGame } from '@/lib/floor/read/game';
import { fileAreaRoot } from '@/lib/council/area';
import type { SeatAdapter } from '@/lib/council/seats/types';
import type { CouncilRun, CouncilRunInput, Seat } from '@/lib/council/types';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

export const AREA = fileAreaRoot();
export const BASE = makeTempDir('council-owner-');
export const TAG = `own${process.pid}${Date.now().toString(36)}`;
export const SEATS: Seat[] = seatsFrom([
  { cli: 'claude', model: 'fake-claude-1', effort: 'high', label: 'Fake Claude high' },
  { cli: 'codex', model: 'fake-codex-2', effort: 'xhigh', label: 'Fake Codex xhigh' },
]);
export const made: string[] = [];
let n = 0;
export const game = () => { const g = `${TAG}-${++n}`; made.push(path.join(AREA, g)); return g; };
export const dirOf = (g: string) => path.join(AREA, g, 'explore', `x${++n}`);
export const input = (g: string, over: Partial<CouncilRunInput> = {}): CouncilRunInput =>
  ({ mode: 'attempts', brief: { prompt: 'Name the hero.', kind: 'text' }, seats: SEATS, origin: 'mcp', outDir: dirOf(g), ...over });
export const configure = (run: SeatAdapter['run']) => configureCouncilRunner({ adapters: { claude: { run }, codex: { run } }, areaRoot: AREA, refRoots: () => [], slotDir: path.join(BASE, 'slots') });

/** A run row as a finished or orphaned run leaves it, without starting anything. */
export function stored(g: string, over: Partial<CouncilRun> & { usage?: ({ inputTokens?: number; outputTokens?: number } | undefined)[] } = {}): CouncilRun {
  const id = `cr-${TAG}-${++n}`;
  const { usage, ...rest } = over;
  const run: CouncilRun = {
    id, mode: 'attempts', brief: { prompt: 'Draw it.', kind: 'text' }, seats: SEATS, blind: false, origin: 'mcp', outDir: dirOf(g), state: 'done',
    createdAt: new Date(Date.now() - 60_000 + n).toISOString(),
    outputs: SEATS.map((s, i) => ({ id: `${id}-${s.id}`, runId: id, seatId: s.id, label: 'AB'[i], state: 'done' as const, kind: 'text' as const })),
    ...rest,
  };
  insertRun(run);
  usage?.forEach((u, i) => { if (u) getCouncilDb().prepare('UPDATE council_outputs SET usage = ?, started_at = ? WHERE id = ?').run(JSON.stringify(u), run.createdAt, run.outputs[i].id); });
  return run;
}

export const floorOf = (g: string): FloorGame => ({ id: g, dataIds: [g], db: getCouncilDb(), now: new Date(), root: null, snapshot: null } as unknown as FloorGame);
export const listed = (g: string) => buildCouncil(floorOf(g)).operations.filter((o) => (o as unknown as { council: { noGame?: boolean } }).council.noGame !== true);
export const viewOf = (o: unknown) => (o as { council: Record<string, unknown> & { seats: Record<string, unknown>[] } }).council;

/** Ends the fakes and removes this file's folders. */
export function cleanUp(): void {
  configureCouncilRunner({});
  for (const d of [...made, BASE]) fs.rmSync(d, { recursive: true, force: true });
}
