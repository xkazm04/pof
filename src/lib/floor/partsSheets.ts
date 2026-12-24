/**
 * The rows of a table sheet that can be pointed at, by the area the sheet draws them in. The areas and the keys are the
 * ones the sheets mark their elements with (`components/floor/l2/table`). Pure.
 */
import type { Sheet } from '@/lib/floor/model/l2/tableSheets';
import type { MarkType } from './partKeys';

export interface SheetRows {
  area: string;
  /** What the page calls the list. */
  title: string;
  type: MarkType;
  rows: { key: string; detail: unknown }[];
}

const list = <T>(area: string, title: string, of: readonly T[] | undefined, key: (x: T) => string, type: MarkType = 'row'): SheetRows =>
  ({ area, title, type, rows: (of ?? []).map((x) => ({ key: key(x), detail: x })) });
const named = (x: { name: string }) => x.name;
const labelled = (x: { label: string }) => x.label;

export function sheetRows(x: Sheet): SheetRows[] {
  switch (x.type) {
    case 'affix': return [list('tiers', 'Tier ladder', x.tiers, named)];
    case 'loot': return [
      ...(x.sources ?? []).map((v) => list(`odds-${v.name}`, `Odds, ${v.name}`, v.odds, named)),
      list('odds-row', 'Odds, catalog row', x.base.odds, named),
      list('drops', 'What drops', x.drops, named),
      list('hour', 'An hour of killing them', x.perHour?.lines, named),
      list('kinds', 'Kinds of drop', x.classes, named),
    ];
    case 'recipe': return [
      list('ingredients', 'Ingredients', x.inputs, named, 'card'),
      list('output', 'What comes out', x.output ? [x.output] : [], named, 'card'),
      list('station', 'Where it is made', x.station ? [x.station] : [], named, 'card'),
    ];
    case 'currency': return [
      list('sources', 'Where it comes from', x.flow?.sources, named),
      list('sinks', 'Where it goes', x.flow?.sinks, named),
      list('orbs', 'Crafting orbs', x.orbs, named),
    ];
    case 'vendor': return [
      list('stock', 'On the shelf', x.stock, named),
      list('rules', 'Price rules', x.rules, labelled),
      list('standing', 'What standing is worth', x.standing, (t) => t.tier),
    ];
    case 'faction': return [
      list('ranks', 'Standing ladder', x.ladder, (t) => t.tier),
      list('moves', 'What moves it', x.moves, (m) => m.action),
      list('members', 'Who speaks for them', x.members, named),
    ];
    case 'status': return [
      list('does', 'What it does to the target', x.does, labelled),
      list('engine', 'Design against the engine', x.engine, labelled),
      list('resist', 'By target', x.resist, labelled),
      list('rivals', 'Other lasting wounds', x.rivals, named),
      list('checks', 'What its test will prove', x.checks, (c) => c),
    ];
  }
}
