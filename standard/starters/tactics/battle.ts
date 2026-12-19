/** Deterministic skirmish rules. One cell number per tile, in reading order. */
import { COLS, ROWS, terrain, validate, type Fighter, type Scenario } from './theme.ts';

export type Unit = Fighter & {
  id: number;
  foe: boolean;
  at: number;
  max: number;
  moved: boolean;
  spent: boolean;
};
export type Outcome = 'capture' | 'rout' | 'defeat' | 'timeout';
export type Battle = {
  rules: Scenario;
  cells: string;
  flag: number;
  units: Unit[];
  acorns: number[];
  turn: number;
  outcome?: Outcome;
  winner?: number;
};

export type Order = { actor: number; to: number };
export type Event =
  | { kind: 'move'; actor: number; path: number[]; pickup: boolean; healing: number }
  | { kind: 'hit'; actor: number; victim: number; damage: number }
  | { kind: 'round' };
export type Beat = { event: Event; after: Battle };

export const col = (at: number) => at % COLS;
export const row = (at: number) => Math.floor(at / COLS);
export const distance = (a: number, b: number) => Math.abs(col(a) - col(b)) + Math.abs(row(a) - row(b));
export const coord = (at: number) => String.fromCharCode(65 + col(at)) + (row(at) + 1);
export const on = (b: Battle, at: number) => b.units.find(u => u.hp > 0 && u.at === at);
export const allies = (b: Battle) => b.units.filter(u => u.hp > 0 && !u.foe);
export const foes = (b: Battle) => b.units.filter(u => u.hp > 0 && u.foe);
export const ready = (b: Battle) => allies(b).filter(u => !u.spent);

export function start(rules: Scenario): Battle {
  validate(rules);
  const cells = rules.map.join('');
  const lineup = [...rules.squad, ...rules.raiders.slice(0, rules.tuning.enemies)];
  const units = lineup.map((f, id) => {
    const foe = id >= rules.squad.length;
    return {
      ...f, id, foe,
      name: !foe && Object.hasOwn(rules.names, f.name) ? rules.names[f.name as keyof typeof rules.names] : f.name,
      at: cells.indexOf('1234abcd'[id]),
      power: foe ? Math.max(1, f.power + rules.tuning.enemyPower) : f.power,
      moved: false, spent: false, max: f.hp,
    };
  });
  const acorns = [...cells].flatMap((t, i) => t === '*' && (rules.twist.extraMove || rules.twist.healing) ? [i] : []);
  const flag = cells.indexOf('F');
  if (rules.goal === 'capture') {
    // Test permanent terrain only. A unit in the way might move or fall later.
    const open = new Set([flag]);
    for (const at of open) for (const next of neighbors[at]) if (!terrain[cells[next]]) open.add(next);
    if (!units.some(u => !u.foe && open.has(u.at))) {
      throw new Error('theme.json (' + rules.label + ') — no hero has a path to F. Open a gap in the terrain.');
    }
  }
  return { rules, cells, flag, units, acorns, turn: 1 };
}

const neighbors = Array.from({ length: COLS * ROWS }, (_, at) =>
  [at + 1, at - 1, at - COLS, at + COLS].filter(n => n >= 0 && n < COLS * ROWS && distance(n, at) === 1));

// Breadth-first paths go through friendly units, but may only end on empty ground.
export function paths(b: Battle, u: Unit, steps = u.move): Map<number, number[]> {
  const result = new Map<number, number[]>();
  if (u.hp <= 0 || u.moved || u.spent || b.outcome) return result;
  const seen = new Set([u.at]);
  const queue = [[u.at]];
  for (const path of queue) {
    if (path.length > steps) continue;
    for (const n of neighbors[path[path.length - 1]]) {
      if (seen.has(n) || terrain[b.cells[n]]) continue;
      seen.add(n);
      const other = on(b, n);
      if (other && other.foe !== u.foe) continue;
      const trail = path.concat(n);
      queue.push(trail);
      if (other || (u.foe && (n === b.flag || b.acorns.includes(n)))) continue;
      if (u.foe && u.guard && distance(n, b.flag) > b.rules.tuning.guardRadius) continue;
      result.set(n, trail);
    }
  }
  return result;
}

export function targets(b: Battle, u: Unit, from = u.at): Unit[] {
  if (u.spent || u.hp <= 0 || b.outcome) return [];
  return b.units.filter(t => t.foe !== u.foe && t.hp > 0 && distance(from, t.at) <= u.reach);
}

function move(b: Battle, u: Unit, path: number[]): Beat {
  const at = path[path.length - 1];
  const pickup = !u.foe && b.acorns.includes(at);
  const healing = pickup ? Math.min(u.max - u.hp, b.rules.twist.healing) : 0;
  const next = { ...u, at, hp: u.hp + healing, moved: !(pickup && b.rules.twist.extraMove) };
  const after = { ...b, units: b.units.slice(), acorns: pickup ? b.acorns.filter(n => n !== at) : b.acorns };
  after.units[u.id] = next;
  next.spent = next.moved && !targets(after, next).length;
  if (!u.foe && at === b.flag && b.rules.goal === 'capture') {
    after.outcome = 'capture';
    after.winner = u.id;
  }
  return { event: { kind: 'move', actor: u.id, path, pickup, healing }, after };
}

function hit(b: Battle, u: Unit, t: Unit): Beat {
  const damage = u.power;
  const after = { ...b, units: b.units.slice() };
  after.units[u.id] = { ...u, spent: true };
  after.units[t.id] = { ...t, hp: Math.max(0, t.hp - damage) };
  // A teammate can finish the last target of a hero who has already moved.
  // Keep the previous snapshot intact so Undo restores that attack option.
  if (!u.foe && !after.units[t.id].hp) {
    for (const ally of ready(after)) {
      if (ally.moved && !targets(after, ally).length) after.units[ally.id] = { ...ally, spent: true };
    }
  }
  if (!allies(after).length) after.outcome = 'defeat';
  if (!foes(after).length && b.rules.goal === 'rout') {
    after.outcome = 'rout';
    after.winner = u.id;
  }
  return { event: { kind: 'hit', actor: u.id, victim: t.id, damage }, after };
}

/** A legal preview is also the complete outcome of the order. */
export function order(b: Battle, { actor, to }: Order): Beat | undefined {
  const u = b.units[actor];
  if (!u || u.foe || u.hp <= 0 || u.spent || b.outcome) return;
  const defender = targets(b, u).find(t => t.at === to);
  if (defender) return hit(b, u, defender);
  const path = paths(b, u).get(to);
  if (path) return move(b, u, path);
}

// Count steps to a firing position, including detours around fixed obstacles.
function approach(b: Battle, u: Unit, target: Unit) {
  const cost = Array(neighbors.length).fill(Infinity);
  const queue: number[] = [];
  function offer(at: number, d: number) {
    if (cost[at] <= d || terrain[b.cells[at]] || on(b, at)?.foe === false) return;
    if (u.move === 1 && (at === b.flag || b.acorns.includes(at))) return;
    cost[at] = d;
    queue.push(at);
  }
  for (let at = 0; at < cost.length; at++) {
    if (distance(at, target.at) <= u.reach) offer(at, 0);
  }
  for (const at of queue) for (const n of neighbors[at]) offer(n, cost[at] + 1);
  return cost;
}

// Compare legal landing tiles. Archers keep their distance, the captain holds
// the flag, and hunters close by the shortest walk even around a blind corner.
function plan(b: Battle, u: Unit) {
  const heroes = allies(b);
  const landings = paths(b, u);
  const field = heroes.map(hero => approach(b, u, hero));
  let best: { score: number; path?: number[]; target?: Unit } = { score: -Infinity };
  for (const at of [u.at, ...landings.keys()]) {
    const path = landings.get(at);
    const cost = path ? path.length - 1 : 0;
    for (const [i, hero] of heroes.entries()) {
      const gap = distance(at, hero.at);
      const inRange = gap <= u.reach;
      const urgency = Math.max(0, 5 - distance(hero.at, b.flag));
      let score: number;
      if (inRange) {
        score = 100 + (hero.hp <= u.power ? 14 : 0) + urgency * 3 + gap - cost * 0.6;
      } else if (u.guard) {
        score = -gap - distance(at, b.flag) * 2 - cost;
      } else {
        score = -field[i][at] * 5 + urgency - cost;
      }
      if (score > best.score) best = { score, path, target: inRange ? hero : undefined };
    }
  }
  return best;
}

/** Forecast the entire opposing turn. Play these exact snapshots in order. */
export function endTurn(b: Battle): Beat[] {
  if (b.outcome) return [];
  if (b.turn >= b.rules.tuning.turns) return [{ event: { kind: 'round' }, after: { ...b, outcome: 'timeout' } }];
  const beats: Beat[] = [];
  let board = b;
  for (const opponent of foes(b)) {
    const u = board.units[opponent.id];
    const { path, target } = plan(board, u);
    if (path) {
      const step = move(board, u, path);
      beats.push(step);
      board = step.after;
    }
    if (target) {
      const strike = hit(board, board.units[u.id], target);
      beats.push(strike);
      board = strike.after;
      if (board.outcome) return beats;
    }
  }
  beats.push({
    event: { kind: 'round' },
    after: { ...board, units: board.units.map(u => ({ ...u, moved: false, spent: false })), turn: b.turn + 1 },
  });
  return beats;
}
