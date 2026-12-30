// The Crate's pose(T) (src/crate/scenes.ts) as ported: per-instance state (a remount must not re-process the
// camera keys), a finite camera over the whole timeline, and the statuses the copy reads from FACTS.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FACTS, STATUS_LABEL } from '@m/content/facts';
import { CrateMarkup } from '@m/crate/CrateMarkup';
import { END, createScenes } from '@m/crate/scenes';
import { STATUS, testStatus } from '@m/crate/copy';

/** A scene set up the way story.ts boots it, minus the textures (pose needs only the letter metrics). */
function scene() {
  const c = createScenes();
  c.S.small = false;
  c.buildKeys();
  for (const ch of 'FRe') { c.S.adv[ch] = 0.5; c.S.capH[ch] = 0.7; c.S.ratio[ch] = 1.4; }
  /* on a phone-shaped picture story.ts fits each beat to its caption; here, one neutral fit for the whole story */
  c.FIT.a = [1, 0]; c.FIT.b = [1, 0]; c.setKnots([[0, 'a'], [END, 'b']]);
  return c;
}

describe('the Crate scenes', () => {
  it('gives a finite camera at every second of the story, wide and tall', () => {
    const c = scene();
    for (const tall of [false, true]) {
      c.S.tall = tall;
      for (let T = 12; T <= END; T += 1) {
        const f = c.pose(T, 9, 3, tall ? 0.46 : 1.78);
        for (const v of [...f.cam.eye, ...f.cam.at, f.cam.fov, f.cam.sx, f.cam.sy]) expect(Number.isFinite(v)).toBe(true);
      }
    }
  });

  it('starts every instance from the same keys (a remount does not shift the camera)', () => {
    const a = scene(), b = scene();
    b.buildKeys(); // a second boot in the same instance must not change anything either
    for (const T of [20, 64, 92, 160, 250, 300, 344]) {
      expect(b.pose(T, 9, 3, 1.78).cam).toEqual(a.pose(T, 9, 3, 1.78).cam);
    }
  });

  it('reads its statuses from FACTS', () => {
    expect(STATUS.storyWalk).toBe('today');
    expect(STATUS.simulatedPlayers).toBe('building');
    expect(STATUS.higgsfield).toBe('planned');
    expect(STATUS.voiceCast).toBe(FACTS.voiceCastingPipeline);
    const markup = renderToStaticMarkup(createElement(CrateMarkup, { stage: null }));
    expect(markup).toContain(`${STATUS_LABEL[FACTS.voiceCastingPipeline]}</em>Voice casting for every character.`);
    expect(STATUS.development).toBe('designing');
    expect(() => testStatus('a claim FACTS never made')).toThrow();
  });
});
