import type { Stage } from './stage.ts';
import { color } from './art.ts';
import type { Match, Signal } from './match.ts';

type Burst = Signal & { start: number; at: number; life: number; label?: HTMLElement };
const white = 0xfffcde;

/** Visual time is the same fixed clock as the turn playback. Nothing here
 * changes the board. Even a skipped fight or a tab switch is safe. */
export class Effects {
  bursts: Burst[] = [];
  private root = document.getElementById('effects')!;

  fire(signal: Signal, game: Match, s: Stage) {
    const { cue, at, text, fell } = signal;
    if (cue === 'undo' || cue === 'round' || cue === 'enemy') {
      this.root.replaceChildren();
      this.bursts.length = 0;
    }
    if (at === undefined) return;
    if (cue === 'hit') s.shock(fell ? 6 : 4, 0xffd49f);
    if (cue === 'win') s.shock(7, 0xffeebe);
    if (cue === 'pickup') s.shock(1.8, 0xffef99);
    const life = cue === 'win' ? 77 : cue === 'pickup' ? 65 : cue === 'hit' ? 44 : 19;
    const burst: Burst = { ...signal, at, start: game.clock, life };
    if (text) {
      const label = document.createElement('b');
      label.textContent = text;
      label.className = cue;
      this.root.append(label);
      burst.label = label;
    }
    this.bursts.push(burst);
  }

  draw(game: Match, s: Stage) {
    const { x, y, size } = s.view;
    const gold = color(game.b.rules.palette.accent);
    if (!s.reduced) ambient(s, game.clock, gold);
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      const age = game.clock - b.start;
      const t = age / b.life;
      if (t >= 1 || t < 0) {
        b.label?.remove();
        this.bursts.splice(i, 1);
        continue;
      }
      const px = x(b.at), py = y(b.at);
      const id = 'fx' + i + '-';
      const hit = b.cue === 'hit', win = b.cue === 'win';
      const tint = b.cue === 'miss' || hit ? 0xff754f : b.cue === 'move' ? 0xbcfaff : gold;
      if (b.label) {
        const half = hit ? 42 : 134;
        const left = Math.min(s.view.width - half, Math.max(half, px));
        const hover = y(b.at) < s.view.top + s.view.dy ? 34 : -5;
        const rise = s.reduced ? 52 : 12 + 67 * (1 - (1 - t) ** 3);
        const scale = s.reduced ? 1 : 1 + 0.3 * Math.sin(Math.min(1, age / 12) * Math.PI);
        b.label.style.transform = 'translate(' + left + 'px,' + (py + hover - rise) + 'px) translate(-50%,-50%) scale(' + scale + ')';
        b.label.style.opacity = String(Math.min(1, 4 * (1 - t)));
      }
      if (s.reduced) continue;
      const wave = Math.min(1, age / (win ? 36 : 17));
      const radius = size * (0.32 + (1 - (1 - wave) ** 2) * (win ? 3.8 : 0.85));
      if (b.cue !== 'loss') {
        s.sprite('sparks', id + 'ring', 'pulse', px, py, radius, 0, tint, (1 - wave) * 0.91);
      }
      if (!win && !hit && b.cue !== 'pickup') continue;
      s.sprite('sparks', id + 'light', 'glow', px, py, radius * 2.2, 0, tint, (1 - wave) * 0.92, 0, true);
      if (hit && age < 14) {
        const dir = b.target! % 2 ? 1 : -1;
        s.sprite('sparks', id + 'slash', 'slash', px, py, (size + age * 4) * dir, 0, white, 1 - wave, -0.22 * dir, true);
      }
      if (b.fell && age < 25) {
        const f = age / 25;
        s.sprite('team', 'fallen' + b.target, s.look.cast[b.target!], px, py - Math.sin(Math.PI * f) * 36,
          size * (1 - f * f), 0, white, 1 - f, f * 1.65);
      }

      const count = win ? 54 : b.fell ? 25 : 16;
      for (let j = 0; j < count; j++) {
        const f = t * (win ? 1 : 1.25) + j % 3 * t * 0.32;
        if (f >= 1) continue;
        const angle = j * 2.4 + (win ? 0.57 : 0);
        const amplitude = win ? 3.95 : b.fell ? 1.45 : 1;
        const r = (0.16 + 0.76 * (1 - (1 - f) ** 4)) * size * amplitude * (0.5 + j % 5 * 0.15);
        const gravity = hit ? f * f * size * 0.75 : -f * size * 0.5;
        const sx = px + Math.cos(angle) * r;
        const sy = py + Math.sin(angle) * r + gravity;
        const spark = j % 3 === 1;
        const hue = j % 3 === 0 ? white : j % 2 === 0 ? gold : tint;
        s.sprite('sparks', id + j, spark ? 'star' : 'bar', sx, sy,
          (spark ? 20 : 6) * (1 - f) * (win ? 1.8 : 1), spark ? 0 : 17 * (1 - f),
          hue, Math.min(1, 2 * (1 - f)), angle + f * 3);
      }
    }
  }
}

function ambient(s: Stage, clock: number, gold: number) {
  const { width, height, tall } = s.view;
  const time = clock / 60;
  for (let i = 0; i < 17; i++) {
    const phase = i * 19.23;
    const f = (time * 0.14 + i * 0.317) % 1;
    const px = width * ((i * 0.213 + f * 0.13) % 1);
    const py = height * ((i * 0.722 + 0.08) % 1) + 32 * Math.sin(phase + f * 3);
    const a = Math.sin(f * Math.PI) ** 2;
    s.sprite('sparks', 'mote' + i, 'glow', px, py, 8 + (i % 3) * 4, 0, gold, a * 0.7, 0, true);
  }
  if (!tall) for (let i = 0; i < 8; i++) {
    const f = Math.max(0, Math.sin(time * 2.3 + i * 37.2));
    const px = width * (0.915 + 0.059 * Math.sin(i * 35));
    const py = height * (i < 4 ? 0.23 + i * 0.047 : 0.32 + i * 0.065);
    s.sprite('sparks', 'water' + i, 'star', px, py, 16 * f, 13 * f, white, f ** 2, 0, true);
  }
}
