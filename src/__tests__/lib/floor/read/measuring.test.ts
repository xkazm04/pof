/** Slow measuring runs outside the page read: it says so while it runs, tells the open page once, and never loops. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setChildRun, type ChildRun } from '@/lib/floor/read/childRun';
import { tracked, unchanged } from '@/lib/floor/read/deps';
import { sheetGrid } from '@/lib/floor/read/l2/assetCells';
import { soundFacts, soundShown } from '@/lib/floor/read/l2/audioMeasure';
import { measured, measuringDone, stopMeasuring } from '@/lib/floor/read/measuring';
import { subscribeStatus } from '@/lib/game-status/events';

let base: string;
let n = 0;
const file = (name: string, text = 'x') => { const at = path.join(base, name); writeFileSync(at, text); return at; };
const pcm = () => { const b = Buffer.alloc(1600 * 4); for (let i = 0; i < 1600; i++) b.writeFloatLE(0.5, i * 4); return b; };
const freshGame = () => `measure-${++n}`;
const announced = (game: string) => { const seen: string[] = []; subscribeStatus(game, 0, (e) => seen.push(e.gameId)); return seen; };

beforeEach(() => { base = mkdtempSync(path.join(tmpdir(), 'floor-measure-')); });
afterEach(() => { stopMeasuring(); setChildRun(); vi.useRealTimers(); rmSync(base, { recursive: true, force: true }); });

describe('measuring a sound', () => {
  it('answers at once, runs two at a time, once for each file, and announces the batch once', async () => {
    let now = 0, most = 0, ran = 0;
    const run: ChildRun = async () => {
      ran++; most = Math.max(most, ++now);
      await new Promise((go) => setTimeout(go, 5));
      now--;
      return pcm();
    };
    setChildRun(run);
    const game = freshGame(), seen = announced(game), files = [1, 2, 3, 4, 5].map((i) => file(`${i}.ogg`));
    const first = tracked(() => files.map((f) => soundFacts(game, f)));
    expect(first.value.map(soundShown)).toEqual(files.map(() => ({ measuring: true })));
    files.forEach((f) => soundFacts(game, f));
    expect(ran).toBe(0);
    expect(unchanged(first.deps)).toBe(true);
    await measuringDone();
    expect([ran, most]).toEqual([5, 2]);
    expect(seen).toEqual([game]);
    expect(unchanged(first.deps)).toBe(false);
    expect(soundShown(soundFacts(game, files[0]))).toMatchObject({ durationS: 0.1 });
  });

  it('a file that can not be measured settles so, and is not asked again until it changes', async () => {
    const run = vi.fn<ChildRun>(() => Promise.reject(new Error('not audio')));
    setChildRun(run);
    const game = freshGame(), seen = announced(game), bad = file('bad.ogg');
    soundFacts(game, bad);
    await measuringDone();
    for (let i = 0; i < 3; i++) expect(soundShown(soundFacts(game, bad))).toEqual({ unmeasured: true });
    await measuringDone();
    expect(run).toHaveBeenCalledTimes(1);
    expect(seen).toHaveLength(1);
    writeFileSync(bad, 'longer now');
    expect(soundFacts(game, bad).state).toBe('measuring');
  });

  it('a job that never answers is stopped at its time limit', async () => {
    vi.useFakeTimers();
    let stopped = false;
    const game = freshGame();
    measured(`stuck-${game}`, game, (signal) => new Promise<number>(() => { signal.addEventListener('abort', () => { stopped = true; }); }));
    await vi.advanceTimersByTimeAsync(31_000);
    expect(stopped).toBe(true);
    expect(measured(`stuck-${game}`, game, async () => 1).state).toBe('cannot');
  });

  it('stopping ends what runs and announces nothing', async () => {
    let stopped = false;
    const game = freshGame(), seen = announced(game);
    measured(`stop-${game}`, game, (signal) => new Promise<number>((_, no) => { signal.addEventListener('abort', () => { stopped = true; no(new Error('stopped')); }); }));
    await new Promise((go) => setImmediate(go));
    stopMeasuring();
    await measuringDone();
    expect([stopped, seen]).toEqual([true, []]);
  });
});

describe('looking for drawings in a picture', () => {
  it('is one picture, or says it can not be checked', async () => {
    const game = freshGame(), empty = file('sheet.png'), broken = file('broken.png');
    setChildRun(async (_cmd, args) => (args.includes(empty) ? Buffer.alloc(64 * 64) : Promise.reject(new Error('no'))));
    expect(sheetGrid(game, empty, 64, 64).state).toBe('measuring');
    sheetGrid(game, broken, 64, 64);
    await measuringDone();
    expect(sheetGrid(game, empty, 64, 64)).toEqual({ state: 'known', value: null });
    expect(sheetGrid(game, broken, 64, 64)).toEqual({ state: 'cannot' });
  });
});
