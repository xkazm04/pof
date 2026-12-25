import { describe, it, expect } from 'vitest';
import { STATUS_TOKENS } from '@/lib/status-token';
import {
  STATUS_SUCCESS,
  STATUS_WARNING,
  STATUS_ERROR,
  statusBg,
  statusBorder,
} from '@/lib/chart-colors';

// These tests guard the colorblind-safe contract: every status level must carry
// a non-color cue (a distinct glyph and its own word) so meaning never rests
// on hue alone (WCAG 1.4.1), and all consumers read the same token.
describe('STATUS_TOKENS', () => {
  it('maps the three ramp levels to the shared status hues', () => {
    expect(STATUS_TOKENS.ok.color).toBe(STATUS_SUCCESS);
    expect(STATUS_TOKENS.warn.color).toBe(STATUS_WARNING);
    expect(STATUS_TOKENS.bad.color).toBe(STATUS_ERROR);
  });

  it('derives bg/border from the color via the shared helpers', () => {
    for (const token of Object.values(STATUS_TOKENS)) {
      expect(token.bg).toBe(statusBg(token.color));
      expect(token.border).toBe(statusBorder(token.color));
    }
  });

  it('pairs each level with a DISTINCT glyph — the icon is a non-color cue', () => {
    const icons = new Set(Object.values(STATUS_TOKENS).map(t => t.Icon));
    expect(icons.size).toBe(3);
  });

  it('keeps the default OVER/WARN/OK words and an accessible label per level', () => {
    expect(STATUS_TOKENS.ok.word).toBe('OK');
    expect(STATUS_TOKENS.warn.word).toBe('WARN');
    expect(STATUS_TOKENS.bad.word).toBe('OVER');
    for (const token of Object.values(STATUS_TOKENS)) {
      expect(token.label.length).toBeGreaterThan(0);
    }
  });
});
