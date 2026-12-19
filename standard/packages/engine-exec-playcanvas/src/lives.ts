/**
 * Executor lives and the one-batch-at-a-time gate. The executor's maps, ledger and busy flag live in closure state
 * that outlasts `destroy()` and the next `init()`, so an `applyResources` still waiting on the GPU when its life ends
 * must not write into the next life. Each life has a token; the gate captures it when a call starts, hands the work an
 * `alive()` check to make after every `await`, and frees the busy flag only for the life that set it.
 */
import { BUSY_DETAIL } from '@pof-std/engine-render3d';
import type { ResourceResult } from '@pof-std/engine-render3d';

/** The detail of a batch whose executor life ended (destroy, or destroy then init) before it settled. */
export const DESTROYED_DETAIL = 'the executor was destroyed while this applyResources was unsettled';

export interface Lives {
  /** The current life's token. */
  token(): number;
  /** Ends the current life (`destroy`); the next token belongs to the next life. */
  end(): void;
}

export function createLives(): Lives {
  let life = 1;
  return {
    token: () => life,
    end: () => {
      life++;
    },
  };
}

export interface BatchGate {
  /**
   * Runs `work` as this life's one batch: answers `busy` while another call of the same life is unsettled, waits a
   * microtask so a call made right after sees this one pending, refuses with `destroyed` if the life ended meanwhile,
   * then runs `work`, which must call `alive()` after each of its own awaits and stop when it answers false.
   */
  run(work: (alive: () => boolean) => Promise<ResourceResult>): Promise<ResourceResult>;
  /** The answer for a call whose life ended. */
  destroyed(): ResourceResult;
}

export function createBatchGate(lives: Lives): BatchGate {
  /** The life whose call holds the gate, or undefined when none does. */
  let owner: number | undefined;
  const destroyed = (): ResourceResult => ({ ok: false, reason: 'failed', detail: DESTROYED_DETAIL });
  return {
    destroyed,
    async run(work) {
      const life = lives.token();
      if (owner === life) return { ok: false, reason: 'busy', detail: BUSY_DETAIL };
      owner = life;
      const alive = (): boolean => lives.token() === life;
      try {
        await Promise.resolve();
        if (!alive()) return destroyed();
        return await work(alive);
      } finally {
        if (owner === life) owner = undefined;
      }
    },
  };
}
