/**
 * The life token and the batch gate (`src/lives.ts`): an `applyResources` that is still unsettled when its life ends
 * (`destroy`, or `destroy` then `init`) answers `failed` naming `destroyed` and never writes into the next life, and it
 * clears the busy flag only for the life that set it.
 */
import { describe, expect, it } from 'vitest';
import { BUSY_DETAIL } from '@pof-std/engine-render3d';
import type { ResourceResult } from '@pof-std/engine-render3d';
import { createBatchGate, createLives } from '../src/lives.ts';

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve = (): void => {};
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

const ok = (seq: number): ResourceResult => ({ ok: true, seq });

describe('lives and the batch gate', () => {
  it('a second call in the same life answers busy and the first goes on', async () => {
    const lives = createLives();
    const gate = createBatchGate(lives);
    const d = deferred();
    const first = gate.run(async (alive) => {
      await d.promise;
      return alive() ? ok(1) : { ok: false, reason: 'failed', detail: 'gone' };
    });
    expect(await gate.run(async () => ok(9))).toEqual({ ok: false, reason: 'busy', detail: BUSY_DETAIL });
    d.resolve();
    expect(await first).toEqual(ok(1));
    expect(await gate.run(async () => ok(2))).toEqual(ok(2));
  });

  it('a call whose life ends while it waits answers failed naming destroyed, and does no work after the wait', async () => {
    const lives = createLives();
    const gate = createBatchGate(lives);
    const d = deferred();
    let wrote = false;
    const first = gate.run(async (alive) => {
      await d.promise;
      if (!alive()) return gate.destroyed();
      wrote = true;
      return ok(1);
    });
    lives.end(); // destroy
    d.resolve();
    const r = await first;
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toBe('failed');
    expect(!r.ok && r.detail).toMatch(/destroyed/);
    expect(wrote).toBe(false);
  });

  it('a call that has not started its work when the life ends is refused before the work runs', async () => {
    const lives = createLives();
    const gate = createBatchGate(lives);
    let ran = false;
    const p = gate.run(async () => {
      ran = true;
      return ok(1);
    });
    lives.end();
    const r = await p;
    expect([r.ok, !r.ok && /destroyed/.test(r.detail), ran]).toEqual([false, true, false]);
  });

  it('the old life\'s call does not make the next life busy, nor clear the next life\'s busy flag', async () => {
    const lives = createLives();
    const gate = createBatchGate(lives);
    const oldWait = deferred();
    const old = gate.run(async (alive) => {
      await oldWait.promise;
      return alive() ? ok(1) : gate.destroyed();
    });
    lives.end(); // destroy, then init: a new life
    const newWait = deferred();
    const fresh = gate.run(async (alive) => {
      await newWait.promise;
      return alive() ? ok(1) : gate.destroyed();
    });
    // The old call settles first; the new life's call is still unsettled, so the new life is still busy.
    oldWait.resolve();
    expect((await old).ok).toBe(false);
    expect(await gate.run(async () => ok(7))).toEqual({ ok: false, reason: 'busy', detail: BUSY_DETAIL });
    newWait.resolve();
    expect(await fresh).toEqual(ok(1));
    expect(await gate.run(async () => ok(2))).toEqual(ok(2));
  });

  it('a work function that throws still frees the gate', async () => {
    const lives = createLives();
    const gate = createBatchGate(lives);
    await expect(gate.run(async () => {
      throw new Error('boom');
    })).rejects.toThrow('boom');
    expect(await gate.run(async () => ok(1))).toEqual(ok(1));
  });
});
