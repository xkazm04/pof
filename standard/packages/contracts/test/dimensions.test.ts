import { describe, expect, it } from 'vitest';
import {
  DIMENSION_RENAMES,
  RETIRED_DIMENSIONS,
  currentDimensionId,
  DEFAULT_DIMENSIONS,
  DIMENSIONS_FORMAT,
  DECISION_STATE_LABELS,
  DecisionStateSchema,
  extendDimensions,
  orderedDimensions,
  parseDimensions,
  type Dimension,
  type ParseResult,
} from '@pof-std/contracts';

const pathsOf = (r: ParseResult<unknown>) => (r.ok ? [] : r.issues.map((i) => i.path));

const extra = (over: Partial<Dimension> = {}): Dimension => ({
  id: 'systems.stealth', area: 'systems', label: 'Stealth', question: 'Can the player avoid being seen?',
  who: 'propose', applies: ['stealth'], minComplexity: 2, dependsOn: ['play.loop'], ...over,
});

describe('pof.dimensions/1', () => {
  it('the default set parses: 8 areas, 65 decisions', () => {
    const r = parseDimensions(DEFAULT_DIMENSIONS);
    expect(pathsOf(r)).toEqual([]);
    expect(DEFAULT_DIMENSIONS.format).toBe(DIMENSIONS_FORMAT);
    expect(DEFAULT_DIMENSIONS.areas.map((a) => a.id)).toEqual([
      'vision', 'play', 'story', 'systems', 'look', 'tech', 'ship', 'rights',
    ]);
    expect(DEFAULT_DIMENSIONS.dimensions).toHaveLength(65);
    expect(new Set(DEFAULT_DIMENSIONS.dimensions.map((d) => d.who))).toEqual(new Set(['ask', 'propose', 'derive']));
  });

  it('the state labels cover exactly the wire states', () => {
    expect(DECISION_STATE_LABELS.map((s) => s.id)).toEqual(DecisionStateSchema.options);
  });

  it('a pack extends the base set', () => {
    const r = extendDimensions(DEFAULT_DIMENSIONS, { dimensions: [extra()] });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.dimensions).toHaveLength(66);
  });

  it('a pack may add an area of its own', () => {
    const r = extendDimensions(DEFAULT_DIMENSIONS, {
      areas: [{ id: 'live', label: 'Live ops', purpose: 'Running it after launch.' }],
      dimensions: [extra({ id: 'live.events', area: 'live', dependsOn: [] })],
    });
    expect(pathsOf(r)).toEqual([]);
  });

  it('a pack cannot redefine a base decision or area', () => {
    expect(pathsOf(extendDimensions(DEFAULT_DIMENSIONS, { dimensions: [extra({ id: 'play.loop', area: 'play' })] }))).toEqual(['dimensions.0.id']);
    expect(pathsOf(extendDimensions(DEFAULT_DIMENSIONS, {
      areas: [{ id: 'ship', label: 'Ship', purpose: 'x' }], dimensions: [extra()],
    }))).toEqual(['areas.0.id']);
  });

  it('refuses an unknown area, an id outside its area, an unknown dependency, and duplicates', () => {
    expect(pathsOf(extendDimensions(DEFAULT_DIMENSIONS, { dimensions: [extra({ id: 'nowhere.thing', area: 'nowhere' })] })))
      .toEqual(['dimensions.65.area']);
    expect(pathsOf(extendDimensions(DEFAULT_DIMENSIONS, { dimensions: [extra({ id: 'look.stealth' })] })))
      .toEqual(['dimensions.65.id']);
    expect(pathsOf(extendDimensions(DEFAULT_DIMENSIONS, { dimensions: [extra({ dependsOn: ['play.ghost'] })] })))
      .toEqual(['dimensions.65.dependsOn.0']);
    expect(pathsOf(extendDimensions(DEFAULT_DIMENSIONS, { dimensions: [extra(), extra()] }))).toEqual(['dimensions.66.id']);
  });

  it('orders by area, then project size, then set order', () => {
    const vision = orderedDimensions(DEFAULT_DIMENSIONS).filter((d) => d.area === 'vision').map((d) => d.id);
    expect(vision).toEqual(['vision.pitch', 'vision.feeling', 'vision.audience', 'vision.scope', 'vision.goal', 'vision.references']);
  });

  it('every rename lands on a decision of the set, and retired ids resolve to nothing', () => {
    const ids = new Set(DEFAULT_DIMENSIONS.dimensions.map((d) => d.id));
    for (const [from, to] of Object.entries(DIMENSION_RENAMES)) {
      expect(ids.has(to), to).toBe(true);
      expect(ids.has(from), from).toBe(false);
      expect(currentDimensionId(from)).toBe(to);
    }
    for (const [gone, home] of Object.entries(RETIRED_DIMENSIONS)) {
      expect(ids.has(gone)).toBe(false);
      expect(ids.has(home)).toBe(true);
      expect(currentDimensionId(gone)).toBeUndefined();
    }
    expect(currentDimensionId('tech.engine')).toBe('tech.engine');
    expect(currentDimensionId('nope.nothing')).toBeUndefined();
  });
});
