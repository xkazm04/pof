/**
 * Dead-root fallback (spark game-cockpit): gtai's declared runner roots (`../gtai-night`, ...) are gone from disk, so the
 * lanes reader takes the newest 3 night roots the `nights.glob` discovers. A declared root that IS on disk, or an env
 * override, keeps today's behaviour.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runnersConfigFor } from '@/lib/games/runners/runnersConfig';
import { makeNightsFixture, type NightsFixture } from '@/__tests__/games/nights/nightsFixture';

let fx: NightsFixture;
let repoRoot: string;

beforeEach(() => {
  fx = makeNightsFixture();
  fs.mkdirSync(path.join(fx.base, 'gtai-n20'));
  repoRoot = path.join(fx.base, 'pof');
});
afterEach(() => fx.cleanup());

describe('runnersConfigFor dead-root fallback', () => {
  it('takes the newest 3 discovered night roots when no declared root is on disk', () => {
    const cfg = runnersConfigFor('gtai', { env: {}, repoRoot });
    expect(cfg?.roots.map((r) => path.basename(r))).toEqual(['gtai-n20', 'gtai-n12', 'gtai-n7']);
  });

  it('keeps the declared roots when one of them is on disk', () => {
    fs.mkdirSync(path.join(fx.base, 'gtai-eve'));
    const cfg = runnersConfigFor('gtai', { env: {}, repoRoot });
    expect(cfg?.roots.map((r) => path.basename(r))).toEqual(['gtai-night', 'gtai-night-noir', 'gtai-day-d5', 'gtai-day-pof', 'gtai-eve']);
  });

  it('an env override is never replaced, even when its roots are gone', () => {
    const cfg = runnersConfigFor('gtai', { env: { POF_GAME_RUNNER_ROOTS_GTAI: path.join(fx.base, 'gone') }, repoRoot });
    expect(cfg?.roots).toEqual([path.join(fx.base, 'gone')]);
  });

  it('keeps the dead declared roots (each an honest unreadable row) when no night root is discovered either', () => {
    const cfg = runnersConfigFor('gtai', { env: { POF_GAME_NIGHTS_GTAI: path.join(fx.base, 'nope', 'gtai-n*') }, repoRoot });
    expect(cfg?.roots).toHaveLength(5);
  });
});
