import source from './theme.json' with { type: 'json' };

export const COLS = 9;
export const ROWS = 6;
export const terrain: Record<string, string> = { R: 'rock', T: 'stump', B: 'bush' };
export const cast = ['mouse', 'fox', 'badger', 'hare', 'bandit', 'crow', 'wolf', 'boar'];

type Palette = typeof source.palette;
type Tuning = typeof source.tuning;
type Twist = typeof source.twist;
export type Fighter = {
  name: string;
  role: string;
  art: string;
  hp: number;
  power: number;
  move: number;
  reach: number;
  guard?: boolean;
};
export type Scenario = {
  id: string;
  label: string;
  palette: Palette;
  names: typeof source.names;
  tuning: Tuning;
  goal: string;
  twist: Twist;
  map: string[];
  squad: Fighter[];
  raiders: Fighter[];
};

// A variant can be as small as a name and a single color. Keep this explicit
// so the JSON can hold an empty list or a mix of differently shaped overrides.
type Variant = Pick<Scenario, 'id' | 'label'> & Partial<Pick<Scenario, 'goal' | 'map' | 'squad' | 'raiders'>> & {
  palette?: Partial<Palette>;
  names?: Partial<Scenario['names']>;
  tuning?: Partial<Tuning>;
  twist?: Partial<Twist>;
};
const variants: Variant[] = source.variants;

export const scenarios: Scenario[] = [
  { ...source, id: 'day', label: source.names.field },
  ...variants.map(v => ({
    ...source, ...v,
    palette: { ...source.palette, ...v.palette },
    names: { ...source.names, ...v.names },
    tuning: { ...source.tuning, ...v.tuning },
    twist: { ...source.twist, ...v.twist },
  })),
];
export const initial = scenarios.find(s => s.id === source.variant) ?? scenarios[0];

export function validate(s: Scenario) {
  function check(condition: boolean, problem: string) {
    if (!condition) throw new Error('theme.json (' + s.label + ') — ' + problem);
  }
  check(!!s.id && !!s.label && scenarios.filter(r => r.id === s.id).length <= 1, 'each variant needs a unique id and a label');
  check(['capture', 'rout'].includes(s.goal), 'goal must be capture or rout');
  check(s.map.length === ROWS && s.map.every(r => r.length === COLS && /^[.FRTB*1234abcd]+$/.test(r)),
    'map needs 6 rows of 9 tiles. See SHAPE.md for symbols.');
  const tiles = s.map.join('');
  check(s.squad.length === 4 && Number.isInteger(s.tuning.enemies) &&
    s.tuning.enemies >= 1 && s.tuning.enemies <= Math.min(4, s.raiders.length), 'use 4 heroes and 1–4 enemies');
  for (const mark of '1234F' + 'abcd'.slice(0, s.tuning.enemies)) {
    check(tiles.indexOf(mark) >= 0 && tiles.indexOf(mark) === tiles.lastIndexOf(mark), 'map needs exactly one ' + mark);
  }
  check(Number.isInteger(s.tuning.turns) && s.tuning.turns > 0, 'use a positive turn limit');
  check(Number.isInteger(s.tuning.enemyPower), 'enemyPower must be a whole number');
  check(Number.isInteger(s.tuning.guardRadius) && s.tuning.guardRadius >= 0, 'guardRadius must be zero or a positive whole number');
  check(Number.isInteger(s.twist.healing) && s.twist.healing >= 0, 'healing must be zero or a positive whole number');
  check(typeof s.twist.extraMove === 'boolean', 'extraMove must be true or false');
  for (const f of [...s.squad, ...s.raiders]) {
    check(!!f.name && !!f.role, 'every fighter needs a name and role');
    check(cast.includes(f.art), 'unknown art ' + f.art);
    check([f.hp, f.move, f.reach, f.power].every(n => Number.isInteger(n) && n > 0), 'check stats for ' + f.name);
  }
  for (const code of Object.values(s.palette)) {
    check(/^#[0-9a-f]{6}$/i.test(code), 'expected #rrggbb, got ' + code);
  }
}
