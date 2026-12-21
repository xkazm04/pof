/**
 * Encounter pages (`read/l2/encounter*`): the plan is in metres with north up, waves keep the record's own seconds,
 * a threat score is never drawn without its band, and a part no step wrote is absent instead of guessed.
 */
import { describe, expect, it } from 'vitest';
import { ArenaSchema } from '@/lib/floor/model/l2/encounter';
import { arenaOf, introOf } from '@/lib/floor/read/l2/encounterArena';
import { withPurpose } from '@/lib/floor/read/l2/stepWords';
import type { Json, RecordCtx } from '@/lib/floor/read/l2/rules/record';
import { arrivals, clockLength, growth, length, place, ticks, ROOM } from '@/components/floor/l2/encounter/geometry';

const layout = { layout: { extentCm: 1000, coverPoints: [{ location: [850, 850, 0], widthCm: 120 }], tacticalPoints: [{ location: [720, 850, 0], hasNearbyCover: true }, { location: [0, 0, 0], hasNearbyCover: false }] } };
const steps: Record<string, Json> = {
  'Concept Brief': { brief: 'A drill-yard with a 400 cm fire. areaLevel 20 sets the rest.' },
  'Encounter Layout': layout,
  Hazards: { hazards: { hazardList: [{ ge: 'GE_Hazard_FireFloor', location: [0, 0, 0], damagePerTick: 50, damageIntervalSec: 1, damageType: 'Fire', radiusCm: { wave1: 400, wave2: 620 }, growth: { rateCmPerSec: 20, durationSec: 11, startDelaySec: { rolled: [0, 2, 4] } } }] } },
  'Waves & Spawns': { waves: { waitForKillsBeforeNextWave: true, waveDetails: [
    { wave: 1, enemyArchetype: 'melee-grunt', count: 4, spawnIntervalSec: 0.5, delayBeforeWaveSec: 0, spawnPoints: [[0, -900, 0]], rarityComposition: { Normal: 4, Magic: 0, mechanism: 'fixed' }, packLife: 1680 },
    { wave: 2, enemyArchetype: 'melee-grunt', count: 3, spawnIntervalSec: 0.7, delayBeforeWaveSec: 2, spawnPoints: [[0, -900, 0]], spawnOrder: 'leader first', rarityComposition: { Normal: 2, Magic: 1 } },
  ], variation: { axes: [{ id: 'axis-wave2-edge', combinations: 4, edges: { N: { leader: [0, 900, 0], escorts: [[450, 780, 0]] } } }] } } },
  Balance: { balance: { derivedThreatScore: 95.1, tierTarget: 100, tierThreatNorm: 0.12, wave1Threat: 4, wave2Threat: 4.771, hazardPressure: 2.638, shearPressure: 0, measurementStatus: 'Analytic.', enemyLife: { wave2ByRoll: { a: 1575, b: 2016 } } } },
};
const ctx = (s: Record<string, Json>): RecordCtx => ({
  game: {} as RecordCtx['game'], catalogs: new Set(), catalogId: 'combat-map', data: {}, step: (label) => s[label],
  entity: { id: 'arena-x', catalogId: 'combat-map', name: 'X' } as RecordCtx['entity'],
});

describe('an arena read from its written design', () => {
  const a = arenaOf(ctx(steps));
  it('is a valid model in metres', () => {
    expect(ArenaSchema.safeParse(a).success).toBe(true);
    expect(a?.sideM).toBe(20);
    expect(a?.cover).toEqual([{ at: [8.5, 8.5], wideM: 1.2 }]);
    expect(a?.holds).toEqual([[7.2, 8.5]]);
    expect(a?.hazards[0].radii).toEqual([4, 6.2]);
  });
  it('gives each wave its own seconds, sides and share of the floor', () => {
    expect(a?.waves.map((w) => [w.count, w.everyS, w.delayS])).toEqual([[4, 0.5, 0], [3, 0.7, 2]]);
    expect(a?.waves[1].leads).toBe(true);
    expect(a?.waves[1].sides?.[0]).toEqual({ key: 'N', label: 'North', spots: [[0, 9], [4.5, 7.8]] });
    expect(a?.waves.map((w) => w.floorTaken)).toEqual([0.13, 0.3]);
    expect([a?.waves[1].life, a?.waves[1].lifeTo]).toEqual([1575, 2016]);
  });
  it('splits the threat score into parts that add up to it, inside its band', () => {
    const sum = a?.budget?.parts.reduce((n, p) => n + p.value, 0) ?? 0;
    expect(Math.abs(sum - 95.1)).toBeLessThan(0.2);
    expect([a?.budget?.low, a?.budget?.high]).toEqual([90, 110]);
    expect(a?.budget?.parts.map((p) => p.label)).not.toContain('Falling cover');
    expect(a?.budget?.basis).toContain('No fight has been run');
  });
  it('says lengths in metres and keeps machine settings out of the introduction', () => {
    expect(introOf(ctx(steps))).toBe('A drill-yard with a 4 m fire.');
  });
  it('leaves out what no step wrote, and draws no arena without a layout', () => {
    const bare = arenaOf(ctx({ 'Encounter Layout': layout }));
    expect(bare?.waves).toEqual([]);
    expect(bare).not.toHaveProperty('budget');
    expect(bare).not.toHaveProperty('win');
    expect(arenaOf(ctx({}))).toBeUndefined();
  });
  it('puts the clock of every wave on one scale', () => {
    if (!a) throw new Error('no arena');
    expect(arrivals(a.waves[1])).toEqual([2, 2.7, 3.4]);
    expect(growth(a, a.waves[1], 1)).toEqual({ from: 2, to: 6, full: 17, radius: 6.2, before: 4 });
    expect(growth(a, a.waves[0], 0)).toBeUndefined();
    expect(clockLength(a)).toBe(17);
  });
});

describe('plan geometry', () => {
  it('draws north up and to scale', () => {
    const xy = place(20);
    expect(xy([0, 10])[1]).toBeLessThan(xy([0, -10])[1]);
    expect(xy([10, 0])[0] - xy([-10, 0])[0]).toBe(ROOM);
    expect(length(20)(5)).toBe(ROOM / 4);
  });
  it('covers the whole range with round ticks', () => expect(ticks(190, 350)).toEqual([150, 200, 250, 300, 350]));
});

describe('an unstarted step', () => {
  it('says what it decides, and only then', () => {
    const [a, b, c] = withPurpose([{ name: 'Hazards', state: 'missing', reason: 'Not started.' }, { name: 'Hazards', state: 'done', reason: 'Passed.' }, { name: 'Something new', state: 'missing', reason: 'Not started.' }]);
    expect(a.reason).toContain('This step decides');
    expect(b.reason).toBe('Passed.');
    expect(c.reason).toBe('Not started.');
  });
});
