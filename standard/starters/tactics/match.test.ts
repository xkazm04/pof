/** Input, undo and playback tests. Run with Node 24. */
import { Match } from './match.ts';
import { endTurn } from './battle.ts';
import { scenarios, COLS, ROWS } from './theme.ts';
import { layout } from './layout.ts';

function equal(a: unknown, b: unknown, label: string) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(label + ' failed');
}
function tick(m: Match, count: number) {
  for (let i = 0; i < count; i++) m.tick();
}

const m = new Match(scenarios[0]);
const original = m.b;
m.point(31);
m.navigate(1, 0);
equal(m.cursor, 20, 'start keyboard path at selected hero');
m.navigate(1, 0);
m.confirm();
m.confirm();
equal(m.hero.at, 21, 'double confirm on acorn');
equal(m.motion, undefined, 'no second move');
m.command('undo');
equal(m.b, original, 'undo restores acorn');

m.command(21);
tick(m, 25);
const beforeStrike = m.b;
m.command(13);
tick(m, 13);
m.confirm();
tick(m, 30);
equal(m.b.units[4].hp, 2, 'buffered attack');
equal(m.selected, 1, 'selection advances');
m.command('undo');
m.command('undo');
equal(m.b, beforeStrike, 'undo order chain');
equal(m.selected, 0, 'undo restores hero');

m.command(13);
tick(m, 22);
m.command(14);
m.confirm();
equal(m.selected, 1, 'confirm during hit');
equal(m.hero.at, 9, 'double confirm does not move next hero');

const beforeEnemy = m.b;
const predicted = endTurn(m.b).at(-1)!.after;
m.command('end');
tick(m, 32);
const frame = m.clock;
m.command('help');
tick(m, 300);
equal(m.clock, frame, 'help freezes playback');
m.command('back');
m.command('next');
equal(m.b, predicted, 'skip matches forecast');
m.command('undo');
equal(m.b, predicted, 'end turn seals history');

const other = new Match(scenarios[0]);
other.b = beforeEnemy;
other.focus(1);
other.command('end');
tick(other, 400);
equal(other.b, predicted, 'watch matches skip');

m.command('restart');
m.navigate(-1, 0);
m.confirm();
equal(m.b, predicted, 'cancel leaves state intact');
m.command('restart');
m.confirm();
equal(m.b, original, 'restart returns to first turn');
m.command('help');
m.navigate(-1, 0);
m.confirm();
m.confirm();
equal(m.b.rules.id, 'dusk', 'keyboard variant');
m.reset(scenarios[0]);
for (let i = 0; i < original.rules.tuning.turns; i++) {
  m.command('end');
  if (m.mode === 'enemy') m.command('end');
}
m.confirm();
equal(m.b.outcome, 'timeout', 'result cannot be skipped');
tick(m, 60);
m.confirm();
equal(m.b, original, 'one-key replay');

// Two heroes in reach of one injured target. Only one can take the shot.
const pair = new Match({
  ...original.rules, raiders: original.rules.raiders.map((f, i) => i === 0 ? { ...f, hp: 2 } : f),
});
for (const command of [21, 13, 'unit1', 11, 14] as const) {
  pair.command(command);
  tick(pair, 30);
}
equal(pair.b.units[0].spent, true, 'teammate removed the only target');
equal(pair.snapshot().ready.length, 2, 'two heroes have orders left');
pair.command('undo');
pair.command('unit0');
equal(pair.snapshot().strikes, ['F2'], 'Undo restores the unspent attack');
equal(pair.moves.size, 0, 'Undo does not restore an extra move');

for (const [w, h] of [[320, 560], [390, 793], [800, 740], [844, 360], [1366, 738], [2560, 1080]]) {
  const view = layout(w, h);
  for (let at = 0; at < COLS * ROWS; at++) {
    equal(view.tile(view.x(at) * view.scale, view.y(at) * view.scale), at, 'projection at ' + w + 'px');
  }
  equal(view.tile(0, 0), -1, 'outside board');
}
console.log('Controller OK. Navigation, fast presses, undo, skip, pause, replay and projections.');
