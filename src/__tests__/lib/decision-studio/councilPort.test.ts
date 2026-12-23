/** A blind round is only blind when the order of its options says nothing: the seats of a preset are drawn, not listed. */
import { describe, expect, it } from 'vitest';
import { presetSeats } from '@/lib/decision-studio/councilPort';
import { listPresets } from '@/lib/council/presets';

describe('the seats of a blind council round', () => {
  it('come in a drawn order: the first option is not always the first model of the preset', () => {
    const [preset] = listPresets();
    const firsts = new Set(Array.from({ length: 200 }, () => presetSeats(preset.id)?.[0].model));
    expect(firsts.size).toBe(preset.seats.length);
  });

  it('are still every seat of the preset once, with ids s1, s2 in the drawn order', () => {
    for (const preset of listPresets()) {
      const seats = presetSeats(preset.id) ?? [];
      expect(seats.map((s) => s.id)).toEqual(preset.seats.map((_, i) => `s${i + 1}`));
      expect(seats.map((s) => s.label).sort()).toEqual(preset.seats.map((s) => s.label).sort());
    }
    expect(presetSeats('no-such-preset')).toBeNull();
  });
});
