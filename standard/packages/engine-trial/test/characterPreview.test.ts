import { describe, expect, it } from 'vitest';
import { contactSheet, liftScenario, parsePreviewArgs, walkScenario } from '../src/characterPreview.ts';

describe('trial:character preview', () => {
  it('parses its arguments and refuses bad ones by name', () => {
    expect(parsePreviewArgs(['--scenario', 'walk', '--out', 'x'])).toEqual({ ok: true, scenario: 'walk', out: 'x' });
    expect(parsePreviewArgs(['--scenario', 'lift-blockout', '--out', 'y'])).toEqual({ ok: true, scenario: 'lift-blockout', out: 'y' });
    const bad = parsePreviewArgs(['--scenario', 'run', '--out', 'x']);
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.error).toMatch(/walk\|lift-blockout/);
    expect(parsePreviewArgs(['--scenario', 'walk']).ok).toBe(false);
    expect(parsePreviewArgs(['--frames']).ok).toBe(false);
  });

  it('the walk scenario stands, walks 6 m, turns, walks 2 m and stops on the path without a recovery step', () => {
    const run = walkScenario();
    expect(run.diagnostics).toEqual([]);
    // 30 fps from 60 Hz: one shot every second tick.
    expect(run.shots[1].tick - run.shots[0].tick).toBe(2);
    const last = run.shots[run.shots.length - 1];
    expect(Math.hypot(last.focus[0] - 2, last.focus[2] - 6)).toBeLessThanOrEqual(0.01);
    // Walking always has a foot on the ground: every shot marks at least one locked foot.
    expect(run.shots.every((s) => s.marks.length >= 1)).toBe(true);
  });

  it('the lift blockout keeps every joint inside its limits and reports what its hands cannot reach', () => {
    const run = liftScenario();
    expect(run.notes.some((n) => n === 'joints past their limits (worst): none')).toBe(true);
    for (const d of run.diagnostics) expect(['GRIP_UNREACHABLE', 'JOINT_LIMIT']).toContain(d.code);
    // A blockout that misses its grips by more than a few centimetres is not a lift.
    for (const d of run.diagnostics) expect(d.measured).toBeLessThan(0.04);
  });

  it('the contact sheet keeps every sixth frame and the last, eight to a row', () => {
    const frame = { width: 20, height: 10, rgba: new Uint8Array(20 * 10 * 4).fill(200) };
    const sheet = contactSheet(Array.from({ length: 14 }, () => frame));
    // Frames 0, 6, 12 and 13: four cells of 10 x 5 in one row of eight.
    expect(sheet.width).toBe(8 * 10);
    expect(sheet.height).toBe(5);
  });
});
