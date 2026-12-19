import type { Stage } from './stage.ts';
import { color } from './art.ts';
import { terrain } from './theme.ts';
import { col, row, on, distance, type Unit } from './battle.ts';
import type { Match } from './match.ts';

const white = 0xffffff;
const ease = (n: number) => n * n * (3 - 2 * n);

export function field(s: Stage, game: Match) {
  const { b, hero, cursor, motion } = game;
  const { palette: p } = b.rules;
  const { width, height, dx, dy, size, x, y } = s.view;
  const time = s.reduced ? 0 : game.clock / 60;
  const gold = color(p.accent), danger = color(p.enemies), move = color(p.move);
  const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);
  const selected = game.available && !hero.spent;
  const hover = on(b, cursor);
  const inspect = game.available && hover?.foe && !game.strikes.includes(hover) ? hover : undefined;
  const enemyPath = inspect && game.forecast.find(({event: e}) => e.kind === 'move' && e.actor === inspect.id)?.event;
  const route = enemyPath?.kind === 'move' ? enemyPath.path : undefined;
  const aimFrom = route?.at(-1) ?? cursor;

  const fieldWidth = s.view.tall ? width : Math.max(width, s.view.bw / 0.755);
  s.sprite('ground', 'glade', s.view.tall ? 'grove' : 'glade', width / 2, height / 2, fieldWidth + 14, height + 12, color(p.sky));
  for (let at = 0; at < b.cells.length; at++) {
    const tint = color((row(at) + col(at)) % 2 ? p.shade : p.meadow);
    s.sprite('grid', 'cell' + at, 'tile', x(at), y(at), dx, dy, tint, 0.74);
    const art = terrain[b.cells[at]];
    if (art) {
      s.sprite('shadows', 'blockShadow' + at, 'shadow', x(at), y(at) + size * 0.19, size * 0.88, size * 0.33);
      s.sprite('props', 'block' + at, art, x(at), y(at), size * 0.78, size * 0.54, color(p.sky));
    }
    if (selected && game.moves.has(at)) {
      s.sprite('range', 'step' + at, 'zone', x(at), y(at), dx - 1, dy - 1, move);
      if (!b.acorns.includes(at) && (b.rules.goal !== 'capture' || b.flag !== at)) {
        s.sprite('route', 'dot' + at, 'dot', x(at), y(at), dx * 0.17, 0, white, 0.89);
      }
    }
    if (inspect && distance(at, aimFrom) <= inspect.reach && !art) {
      s.sprite('range', 'danger' + at, 'zone', x(at), y(at), dx - 1, dy - 1, danger, 0.36, 0, false, -1);
    }
  }

  if (selected) {
    s.sprite('range', 'active', 'zone', x(hero.at), y(hero.at), dx, dy, color(p.allies));
    s.sprite('route', 'selection', 'rim', x(hero.at), y(hero.at), dx, dy, gold);
    s.sprite('focus', 'crown', 'marker', x(hero.at), y(hero.at) - size * 0.49 - 5 * pulse, size * 0.27);
    for (const t of game.strikes) {
      s.sprite('range', 'strike' + t.id, 'zone', x(t.at), y(t.at), dx, dy, danger, 0.78 + 0.22 * pulse);
      s.sprite('route', 'strikeRim' + t.id, 'rim', x(t.at), y(t.at), dx, dy, 0xff4a2d);
      s.sprite('focus', 'attack' + t.id, 'marker', x(t.at), y(t.at) - size * 0.49 - 5 * pulse, size * 0.25, 0, 0xff483a);
    }
  }
  if (game.available && cursor >= 0 && (cursor !== hero.at || game.keyboard)) {
    const trail = route ?? game.moves.get(cursor);
    if (route) s.sprite('route', 'foeStep', 'rim', x(aimFrom), y(aimFrom), dx - 2, dy - 2, danger);
    if (trail) {
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1], n = trail[i];
        for (let k = 1; k < 5; k++) {
          const t = k / 5;
          s.sprite('route', 'trail' + i + '-' + k, 'dot', x(a) * (1 - t) + x(n) * t,
            y(a) * (1 - t) + y(n) * t, (route ? 13 : 9) + 3 * Math.sin(time * 9 - k), 0, route ? danger : white);
        }
      }
    }
    if (game.keyboard || trail || hover || (cursor === b.flag && b.rules.goal === 'capture') || b.acorns.includes(cursor)) {
      s.sprite('route', 'cursor', 'rim', x(cursor), y(cursor), dx - 4, dy - 4, white, 0.93, 0, false, -2);
    }
  }

  for (const at of b.acorns) {
    const bob = Math.sin(time * 3 + at);
    // Let the pickup cast a wider pool of light as the sky darkens.
    const dusk = 1 - ((color(p.sky) >> 8) & 255) / 255;
    s.sprite('grid', 'pool' + at, 'glow', x(at), y(at), size * (2.5 + bob * 0.1), size * 2, gold, dusk * 0.58, 0, true, -1);
    s.sprite('shadows', 'seedshadow' + at, 'shadow', x(at), y(at) + 18, 54 + bob * 5, 16, white, 0.68);
    s.sprite('props', 'aura' + at, 'glow', x(at), y(at), size * 0.92, 0, gold, 0.88, 0, true, 1);
    s.sprite('props', 'nut' + at, 'acorn', x(at), y(at) - 5 + bob * 4, size * 0.44, 0, white, 1, bob * 0.08);
    s.sprite('focus', 'shine' + at, 'star', x(at) + size * 0.13, y(at) - size * 0.18 + bob * 4, 12 + bob * 7);
  }

  if (b.rules.goal === 'capture') {
    const at = b.flag, won = b.outcome === 'capture';
    s.sprite('range', 'goal', 'zone', x(at), y(at), dx, dy, won ? color(p.allies) : danger, 0.65);
    s.sprite('route', 'goalRim', 'rim', x(at), y(at), dx, dy, gold, 0.72 + 0.28 * pulse);
    s.sprite('shadows', 'goalShadow', 'shadow', x(at) - size * 0.16, y(at) + size * 0.25, size * 0.6, size * 0.18);
    const lift = won ? Math.min(1, game.phaseFrames / 24) : 0;
    s.sprite(won ? 'focus' : 'props', 'standard', won ? s.look.captured : s.look.flag, x(at) + lift * 37, y(at) - size * 0.14 - lift * 43,
      size * (0.78 + pulse * 0.03), size * 0.88, white, 1, -0.035 + pulse * 0.04);
  }

  for (const u of b.units) unit(s, game, u, time);
  if (motion?.beat.event.kind === 'hit' && motion.age < motion.impact) {
    const e = motion.beat.event;
    const a = b.units[e.actor], t = b.units[e.victim];
    const f = motion.age / motion.impact;
    const vx = x(t.at) - x(a.at), vy = y(t.at) - y(a.at);
    const dir = Math.atan2(vy, vx);
    const tint = a.foe ? danger : gold;
    s.sprite('range', 'warning', 'zone', x(t.at), y(t.at), dx, dy, tint, 0.6 + f * 0.4);
    s.sprite('focus', 'aim', 'bar', x(a.at) + vx / 2, y(a.at) + vy / 2, Math.hypot(vx, vy), 3, tint, 0.9, dir);
    s.sprite('focus', 'lock', 'pulse', x(t.at), y(t.at), size * (1.05 - f * 0.5), 0, tint, 1);
    if (a.reach > 1) {
      const travel = Math.max(0, 2 * f - 1);
      const px = x(a.at) + vx * travel, py = y(a.at) + vy * travel;
      s.sprite('focus', 'bolt', 'glow', px, py, 64, 0, a.foe ? 0xff531e : 0x27ecff, 1, 0, true);
      s.sprite('focus', 'arrow', 'star', px, py, 37, 17, white, 1, dir);
    }
  }
}

function unit(s: Stage, game: Match, u: Unit, time: number) {
  const { b, motion } = game;
  if (!u.hp) return;
  const { x, y, size, dy } = s.view;
  const id = String(u.id);
  const team = color(u.foe ? b.rules.palette.enemies : b.rules.palette.allies);
  const sprite = s.look.cast[u.id];
  const idle = Math.sin(time * 3 + u.id * 2.45);
  let px = x(u.at), py = y(u.at), lift = 0, angle = 0, stretch = 1;
  let facing = 1;
  const e = motion?.beat.event;
  if (motion && e && e.kind !== 'round') {
    if (e.actor === u.id && e.kind === 'move') {
      const progress = (e.path.length - 1) * motion.age / motion.frames;
      const i = Math.floor(progress);
      const a = e.path[i], n = e.path[i + 1] ?? a, k = ease(progress - i);
      const hop = Math.sin(Math.PI * (progress - i));
      px = x(a) + (x(n) - x(a)) * k;
      py = y(a) + (y(n) - y(a)) * k;
      if (x(n) !== x(a)) facing = Math.sign(x(n) - x(a)) * (u.foe ? -1 : 1);
      lift = s.reduced ? 0 : 12 * hop;
      angle = s.reduced ? 0 : (u.foe ? -1 : 1) * hop * 0.1;
    } else if (e.kind === 'hit' && !s.reduced) {
      const attacker = b.units[e.actor], target = b.units[e.victim];
      const dx = x(target.at) - x(attacker.at), dy = y(target.at) - y(attacker.at);
      const dir = Math.atan2(dy, dx);
      const after = motion.age - motion.impact;
      if (e.actor === u.id) {
        const f = Math.min(1, motion.age / motion.impact);
        const drive = f < 0.6 ? -f * 0.4 : 0.8 - 1.04 * ((1 - f) / 0.4);
        const lean = after <= 0 ? drive : 0.8 * (1 - ease(after / 13));
        if (dx) facing = Math.sign(dx) * (u.foe ? -1 : 1);
        px += Math.cos(dir) * lean * (u.reach > 1 ? 18 : 46);
        py += Math.sin(dir) * lean * (u.reach > 1 ? 18 : 46);
        angle = Math.cos(dir) * lean * 0.24;
      } else if (e.victim === u.id && after >= 0) {
        const shove = Math.sin(Math.PI * Math.sqrt(after / 13));
        px += Math.cos(dir) * shove * 15;
        py += Math.sin(dir) * shove * 15;
        stretch -= shove * 0.13;
      }
    }
  }
  const done = u.spent && !u.foe && game.mode === 'orders';
  const w = size * (u.art === 'boar' || u.art === 'badger' ? 1.04 : 0.98);
  const h = size * 0.675 * (1 + idle * 0.014) * stretch;
  const floor = py + dy * 0.311;
  s.sprite('shadows', 'shade' + id, 'shadow', px, floor - 2, w * 0.93, dy * 0.34);
  s.sprite('team', 'unit' + id, sprite, px, floor - lift - h / 2, w * facing, h, done ? 0xbfc4c1 : white, 1, angle);

  const full = Math.min(10, u.max);
  const length = size * 0.57, sy = floor + 1;
  s.sprite('meters', 'hp' + id, 'meter' + full, px, sy, length, size * 0.107, white, 1, 0, false, 1);
  const step = length * 0.9 / full;
  const projected = game.available && game.cursor === u.at && game.strikes.includes(u)
    ? Math.max(0, u.hp - game.hero.power) : u.hp;
  for (let i = 0; i < Math.ceil(u.hp * full / u.max); i++) {
    const sx = px - length * 0.45 + (i + 0.5) * step;
    const loss = i >= Math.ceil(projected * full / u.max);
    s.sprite('meters', 'hp' + id + '-' + i, 'bar', sx, sy, step - 1.3, size * 0.062,
      loss ? 0xffe6b2 : team, loss ? 0.68 + Math.sin(time * 9) * 0.28 : 1);
    s.sprite('meters', 'light' + id + '-' + i, 'bar', sx, sy - 1.5, step - 1.9, size * 0.016, white, 0.5, 0, false, -1);
  }
  if (done) s.sprite('focus', 'done' + id, 'check', px + 0.305 * size, sy - 2, size * 0.205);
}
