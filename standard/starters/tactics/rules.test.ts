/** Run with Node 24, no test runner or external modules needed. */
import { allies, coord, distance, endTurn, foes, on, order, paths, start, targets, type Battle } from './battle.ts';
import { COLS, ROWS, scenarios, terrain } from './theme.ts';

function check(value: unknown, why: string): asserts value {
  if (!value) throw new Error(why);
}

const tile = (name: string) => name.charCodeAt(0) - 65 + (+name[1] - 1) * COLS;
function invariant(b: Battle) {
  check(b.turn > 0 && b.turn <= b.rules.tuning.turns, 'invalid turn');
  for (const u of b.units) {
    check(u.hp >= 0 && u.hp <= u.max, 'invalid health');
    if (!u.hp) continue;
    check(u.at >= 0 && u.at < COLS * ROWS && !terrain[b.cells[u.at]], 'invalid tile');
    check(on(b, u.at) === u, 'unit overlap');
    check(!b.acorns.includes(u.at), 'uncollected acorn');
    for (const [at, trail] of paths(b, u)) {
      check(!on(b, at) && trail.length <= u.move + 1, 'overreach');
      check(trail[0] === u.at && trail.at(-1) === at, 'wrong route');
      trail.slice(1).forEach((n, i) => {
        check(distance(n, trail[i]) === 1 && !terrain[b.cells[n]], 'illegal step to ' + coord(n));
        check(!on(b, n) || on(b, n)?.foe === u.foe, 'path through opponents');
      });
    }
  }
}

function advance(b: Battle) {
  const before = JSON.stringify(b);
  const preview = endTurn(b);
  check(JSON.stringify(endTurn(b)) === JSON.stringify(preview), 'forecast differs');
  check(JSON.stringify(b) === before, 'forecast modified input');
  let board = b;
  for (const { event, after } of preview) {
    if (event.kind === 'hit') {
      check(targets(board, board.units[event.actor]).some(t => t.id === event.victim), 'illegal hit');
    }
    if (event.kind === 'move') {
      check(paths(board, board.units[event.actor]).has(after.units[event.actor].at), 'illegal enemy move');
    }
    invariant(after);
    board = after;
  }
  return board;
}

function play(b: Battle, script: string) {
  for (const token of script.split(/\s+/)) {
    if (token === 'end') {
      b = advance(b);
      continue;
    }
    const before = JSON.stringify(b);
    const beat = order(b, { actor: Number(token[0]) - 1, to: tile(token.slice(1)) });
    check(beat, 'invalid order ' + token);
    check(JSON.stringify(b) === before, 'order modified input');
    b = beat.after;
    invariant(b);
  }
  return b;
}

const day = start(scenarios[0]);
invariant(day);
function invalid(patch: Partial<Battle['rules']>, message: string) {
  try {
    start({ ...day.rules, ...patch });
  } catch (error) {
    check(String(error).includes(message), 'unexpected validation error ' + error);
    return;
  }
  throw new Error('expected ' + message);
}
invalid({ tuning: { ...day.rules.tuning, enemies: 2.5 } }, '1–4 enemies');
invalid({ twist: { ...day.rules.twist, healing: -1 } }, 'healing');
invalid({ map: ['...T...b.', '2....aR.T', '.1.*B..RF', '..R.T..dB', '.3...*c..', '4..B...R.'] }, 'path to F');
const simple = start({ ...day.rules, twist: { extraMove: false, healing: 0 }, tuning: { ...day.rules.tuning, enemies: 1 } });
check(!simple.acorns.length && foes(simple).length === 1, 'one enemy, pickups disabled');
check(!order(day, { actor: 0, to: tile('A2') }), 'stack on ally');
check(!order(day, { actor: 0, to: tile('C4') }), 'walk on rock');
check(!order(day, { actor: 0, to: tile('F2') }), 'distant melee attack');
check(!order(day, { actor: 4, to: tile('F3') }), 'control enemy');
const rush = play(day, '1D3');
check(!rush.units[0].moved && !rush.acorns.includes(tile('D3')), 'acorn should renew movement');
const hit = play(rush, '1E2 1F2');
check(hit.units[4].hp === 2 && !order(hit, { actor: 0, to: tile('F2') }), 'single strike');
const won = play(hit, '2C2 2F2 3D5 4C5 end 1F1 1G1 2E2 2G1 3F5 3G5 3G4 4F5 4G4 end 3G3 3H3 4G4 4H3 2F2 2H3 end 3I3');
check(won.outcome === 'capture' && !foes(won).length && allies(won).length === 4, 'four-turn capture');
check(!endTurn(won).length && !order(won, { actor: 2, to: tile('I4') }), 'orders after ending');
const bypass = play(day, '4A4 3D5 1D3 end 2D2 4C3 4D2 3F5 3G5 3G4 1E2 end 2C2 4D3 1F1 1G1 end 2E2 3I5 4F2 end 3I3');
check(bypass.outcome === 'capture' && foes(bypass).length === 3 && bypass.winner === 2, 'bypass occupied defenses');
const night = start(scenarios.find(s => s.id === 'dusk')!);
const rout = play(night, '3D6 2D2 2E1 end 2F1 1C4 1D4 end 4C5 4D4 1E4 1E5 2E2 2E5 end 2H2 3E6 end 1G4 3E4 2H2 end 4C2 2H2');
check(rout.outcome === 'rout' && !foes(rout).length && allies(rout).length === 4, 'last-turn night win');
check(!rout.acorns.length && rout.turn === night.rules.tuning.turns, 'both night pickups collected');
for (const rule of scenarios) {
  let board = start(rule);
  while (!board.outcome) board = advance(board);
  check(['defeat', 'timeout'].includes(board.outcome), 'stall must lose');
}
let hard = start({ ...scenarios[0], tuning: { ...day.rules.tuning, turns: 20, enemyPower: 9 } });
while (!hard.outcome) hard = advance(hard);
check(hard.outcome === 'defeat', 'annihilation ends the game');
console.log('Rules OK. Movement, paths, combat, capture, rout, defeat, turn cap and deterministic forecasts.');
