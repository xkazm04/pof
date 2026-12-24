/** A second Poof on one database: a live owner's thought is left alone and named; a dead or silent one is not. */
import { afterEach, describe, expect, it } from 'vitest';
import { UI_TIMEOUTS } from '@/lib/constants';
import { continueThought, markInterruptedThoughts, setRunnerDeps, startThought, stopThought } from '@/lib/dispatch/runner';
import { beatThought, claimThought, heldElsewhere, releaseThought } from '@/lib/dispatch/thoughtDbOwner';
import { createThought, getThought, patchThought } from '@/lib/dispatch/thoughtStore';
import { getStatusDb } from '@/lib/game-status/statusDb';

let n = 0;
let restore: (() => void) | undefined;
afterEach(() => { restore?.(); restore = undefined; });

function thought(): { game: string; id: string } {
  const game = `owner-${process.pid}-${++n}`;
  const r = createThought(game, { kind: 'quest', text: 'a thought', worker: 'poof' });
  if (!r.ok) throw new Error(r.error);
  return { game, id: r.data.thought.id };
}

/** Write an owner as another process would: `process.ppid` is alive and is not this one. */
function owned(t: { game: string; id: string }, pid: number, beat = Date.now()): void {
  claimThought(t.game, t.id);
  getStatusDb().prepare('UPDATE gs_thoughts SET owner = ? WHERE game_id = ? AND id = ?')
    .run(JSON.stringify({ pid, since: Date.now() - 60_000, port: '3000', beat }), t.game, t.id);
}

describe('who runs a thought', () => {
  it('is another Poof only while its process is alive and it still beats', () => {
    const t = thought();
    owned(t, process.ppid);
    expect(heldElsewhere(t.game, t.id)).toMatchObject({ pid: process.ppid });
    owned(t, 999_999_999);
    expect(heldElsewhere(t.game, t.id)).toBeNull();
    // A process id given out again: alive, but nobody has beaten for it.
    owned(t, process.ppid, Date.now() - UI_TIMEOUTS.thoughtOwnerStale - 1);
    expect(heldElsewhere(t.game, t.id)).toBeNull();
  });

  it('cannot be claimed, renewed or given up over a live owner', () => {
    const t = thought();
    owned(t, process.ppid);
    expect(claimThought(t.game, t.id)).toMatchObject({ pid: process.ppid });
    beatThought(t.game, t.id);
    releaseThought(t.game, t.id);
    expect(heldElsewhere(t.game, t.id)).toMatchObject({ pid: process.ppid });
    owned(t, 999_999_999);
    expect(claimThought(t.game, t.id)).toBeNull();
    releaseThought(t.game, t.id);
  });

  it('is left running by the second Poof\u2019s start, and refused there with the holder named', async () => {
    const live = thought(), dead = thought();
    owned(live, process.ppid);
    owned(dead, 999_999_999);
    restore = setRunnerDeps({
      listGameIds: () => [live.game, dead.game],
      startExecution: () => { throw new Error('no session in a test'); },
    });
    expect(markInterruptedThoughts()).toBe(1);
    expect(getThought(live.game, live.id)?.state).toBe('running');
    expect(getThought(dead.game, dead.id)?.state).toBe('interrupted');

    const words = `another Poof on this computer is working this thought (process ${process.ppid}, port 3000`;
    const started = startThought(live.game, live.id);
    expect(!started.ok && started.error).toContain(words);
    patchThought(live.game, live.id, { state: 'stuck' });
    const resumed = continueThought(live.game, live.id, 'resume');
    expect(!resumed.ok && resumed.error).toContain(words);
    const stopped = await stopThought(live.game, live.id);
    expect(!stopped.ok && stopped.error).toContain(words);
  });
});
