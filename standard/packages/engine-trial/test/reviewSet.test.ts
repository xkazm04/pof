import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { anchorsOf, parseReviewSet, pilotViews, REVIEW_GROUP_COUNTS, REVIEW_PLAYER_VIEWS_MIN, type ReviewSet } from '../src/reviewSet.ts';

const FILE = fileURLToPath(new URL('../../../trials/phase3/review-views.json', import.meta.url));
const raw = (): Record<string, any> => JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, any>;

function committed(): ReviewSet {
  const r = parseReviewSet(raw());
  if (!r.ok) throw new Error(r.errors.join('\n'));
  return r.value;
}

function errorsOf(patch: (s: Record<string, any>) => void): string {
  const s = raw();
  patch(s);
  const r = parseReviewSet(s);
  expect(r.ok).toBe(false);
  return r.ok ? '' : r.errors.join('\n');
}

describe('the committed review set', () => {
  it('holds twenty views in the fixed groups, at least ten at a player\'s height, and three sequences', () => {
    const set = committed();
    expect(set.views).toHaveLength(20);
    for (const [group, want] of Object.entries(REVIEW_GROUP_COUNTS)) {
      expect(set.views.filter((v) => v.group === group).length, group).toBe(want);
    }
    expect(set.views.filter((v) => v.height === 'player').length).toBeGreaterThanOrEqual(REVIEW_PLAYER_VIEWS_MIN);
    expect(set.sequences.map((q) => q.kind)).toEqual(['route', 'arc', 'arc']);
    expect(set.before).toEqual(['town-centre-eye', 'cliff-top-oblique', 'route-050']);
    expect(set.playerHeight).toBe(1.7);
  });

  it('names only declared anchors, and uses every anchor it declares', () => {
    const set = committed();
    const used = new Set([...set.views, ...set.sequences].flatMap(anchorsOf));
    expect([...used].filter((a) => !(a in set.anchors))).toEqual([]);
    expect(Object.keys(set.anchors).filter((a) => !used.has(a))).toEqual([]);
  });

  it('has a town view, a landscape-scale view and both character views inside the pilot region', () => {
    const set = committed();
    const inPilot = pilotViews(set);
    const groups = new Set(inPilot.map((v) => v.group));
    expect(groups.has('town')).toBe(true);
    expect(groups.has('river')).toBe(true);
    expect(groups.has('material')).toBe(true);
    expect(inPilot.filter((v) => v.group === 'character')).toHaveLength(2);
    // A view whose anchor lies outside the pilot is not a pilot view.
    expect(inPilot.map((v) => v.id)).not.toContain('land-cliff-valley');
  });
});

describe('parseReviewSet', () => {
  it('refuses a set whose shape changed', () => {
    expect(errorsOf((s) => { s.views.pop(); })).toMatch(/19 views/);
    expect(errorsOf((s) => { s.views[0].group = 'town'; })).toMatch(/group landscape holds 3/);
    expect(errorsOf((s) => { for (const v of s.views) v.height = 3; })).toMatch(/fewer than 10/);
    expect(errorsOf((s) => { s.sequences.pop(); })).toMatch(/2 sequences/);
    expect(errorsOf((s) => { s.format = 'pof.trial-review-set/2'; })).toMatch(/format/);
  });

  it('refuses an undeclared anchor, a repeated id and a malformed entry, naming each', () => {
    expect(errorsOf((s) => { s.views[3].anchor = 'nowhere'; })).toMatch(/view land-far-oblique: anchor "nowhere" is not declared/);
    expect(errorsOf((s) => { s.views[3].lookAt.anchor = 'nowhere'; })).toMatch(/lookAt: anchor "nowhere"/);
    expect(errorsOf((s) => { s.views[1].id = s.views[0].id; })).toMatch(/used twice/);
    expect(errorsOf((s) => { s.views[2].offset = [1]; })).toMatch(/offset must be \[right, forward\]/);
    expect(errorsOf((s) => { s.views[2].height = 0; })).toMatch(/height must be "player" or a positive number/);
    expect(errorsOf((s) => { s.views[2].tick = 1.5; })).toMatch(/tick/);
    expect(errorsOf((s) => { s.sequences[1].kind = 'spline'; })).toMatch(/kind must be "route" or "arc"/);
    expect(errorsOf((s) => { s.sequences[1].toDegrees = s.sequences[1].fromDegrees; })).toMatch(/two different numbers/);
    expect(errorsOf((s) => { s.anchors['cliff-top'].source = 'sky'; })).toMatch(/anchor cliff-top: source/);
    expect(parseReviewSet(null)).toEqual({ ok: false, errors: ['the review set is not an object'] });
  });
});
