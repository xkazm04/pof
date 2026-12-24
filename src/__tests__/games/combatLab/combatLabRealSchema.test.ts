import { describe, expect, it } from 'vitest';
import { GTAI_GAME } from '@/lib/games/gtai';
import { parseTable } from '@/lib/games/combatLab/parseTable';
import { ttkOf } from '@/lib/games/combatLab/parseSession';

/** The shapes the evening lanes actually wrote (gtai.arena-telemetry/1, gtai.weapons/1), trimmed. */
const TELEMETRY = {
  schema: 'gtai.arena-telemetry/1', ticks: 900, shots: 20, hits: 14, hit_rate: 0.7,
  ttk_s: { static_05m: [0.5, 0.7], strafe_10m: [1.5], approach_35m: [] },
  damage_taken: 12, input_latency_ticks: [2, 3], input_latency_mean_ticks: 2.5, turn_rate_peak_dps: 540, top_speed_mps: 5.1, knockdowns: 1,
};
const WEAPONS = {
  schema: 'gtai.weapons/1',
  weapons: [
    { id: 'pistol', damage: 100, rof_hz: 4, range_m: 40, speed_mps: 60, magazine: 12, reload_s: 1.1, enabled: true, doc: 'prose' },
    { id: 'smg', damage: 50, rof_hz: 10, range_m: 28, speed_mps: 50, magazine: 3, reload_s: 2, enabled: true },
    { id: 'shotgun', damage: 20, pellets: 6, rof_hz: 1, range_m: 8, enabled: true },
    { id: 'cannon', damage: 400, rof_hz: 1, range_m: 45, enabled: false },
    { id: 'odd', enabled: true },
  ],
};

describe('arena telemetry as the arena lane writes it', () => {
  it('reads ttk_s per spawn id: mean seconds per series and range, empty lists skipped', () => {
    expect(ttkOf(TELEMETRY)).toEqual([
      { weapon: 'static', rangeM: 5, seconds: 0.6, kills: 2 }, { weapon: 'strafe', rangeM: 10, seconds: 1.5, kills: 1 },
    ]);
  });
  it('names the weapon when the session says which it fired', () => {
    expect(ttkOf({ weapon: 'pistol', ttk_s: { static_05m: [1] } })[0].weapon).toBe('pistol · static');
  });
});

describe('weapon table columns', () => {
  it('leads with the columns a designer reads and puts doc prose last', () => {
    const t = parseTable('weapons', 'w.json', WEAPONS);
    expect(t.columns.slice(0, 3)).toEqual(['id', 'enabled', 'damage']);
    expect(t.columns[t.columns.length - 1]).toBe('doc');
  });
});

describe('where the arena lane leaves its telemetry', () => {
  it('the GTAI config reads evidence/arena in the arena lane worktree (the range-bot session)', () => {
    expect(GTAI_GAME.combatLab!.telemetryDirs).toContain('evidence/arena');
  });
});
