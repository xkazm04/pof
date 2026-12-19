import { allies, coord, endTurn, on, order, paths, ready, start, targets, col, row, type Battle, type Beat, type Unit } from './battle.ts';
import { COLS, ROWS, initial, scenarios, terrain, type Scenario } from './theme.ts';

export type Mode = 'orders' | 'enemy' | 'ending';
export type Cue = 'select' | 'move' | 'hit' | 'pickup' | 'undo' | 'enemy' | 'round' | 'win' | 'loss' | 'miss';
export type Signal = { cue: Cue; at?: number; text?: string; target?: number; fell?: boolean };
export type Motion = { beat: Beat; age: number; frames: number; impact: number };
export type Command = number | 'end' | 'next' | 'undo' | 'help' | 'restart' | 'variant' | 'replay' | 'back' | `unit${number}`;
export type Menu = 'help' | 'restart' | 'variant';

function timing(beat: Beat, enemy: boolean): Motion {
  const e = beat.event;
  const frames = e.kind === 'move' ? (e.path.length - 1) * 7 + 4 : e.kind === 'hit' ? (enemy ? 40 : 25) : 1;
  const impact = e.kind === 'hit' ? frames - 13 : frames;
  return { beat, frames, impact, age: 0 };
}

/** The controller owns selection, history and playback. It never rolls damage or picks a route. */
export class Match {
  b: Battle;
  mode: Mode = 'orders';
  menu?: Menu;
  selected = 0;
  cursor = -1;
  keyboard = false;
  primary = true;
  notice = '';
  noticeFrames = 0;
  turnFrames = 0;
  phaseFrames = 0;
  clock = 0;
  motion?: Motion;
  pending: Beat[] = [];
  forecast: Beat[] = [];
  history: { board: Battle; selected: number }[] = [];
  moves = new Map<number, number[]>();
  strikes: Unit[] = [];
  signal: (s: Signal) => void = () => {};

  constructor(rules: Scenario = initial) {
    this.b = start(rules);
    this.focus(0);
  }

  get hero() { return this.b.units[this.selected]; }
  get available() { return this.mode === 'orders' && !this.menu && !this.motion; }
  get won() { return this.b.outcome === 'capture' || this.b.outcome === 'rout'; }
  get results() { return this.mode === 'ending' && this.phaseFrames >= 53; }
  get dialog() { return !!this.menu || this.results; }
  get hasVariants() { return scenarios.length > 1; }
  get nextScenario() { return scenarios[(scenarios.indexOf(this.b.rules) + 1) % scenarios.length]; }

  focus(id: number) {
    this.selected = id;
    this.moves = paths(this.b, this.hero);
    this.strikes = targets(this.b, this.hero);
    this.cursor = this.keyboard ? (this.hero.moved ? this.strikes[0]?.at : undefined) ?? this.hero.at : -1;
    this.forecast = endTurn(this.b);
    this.notice = '';
  }

  reset(rules = this.b.rules) {
    this.b = start(rules);
    this.mode = 'orders';
    this.menu = this.motion = undefined;
    this.primary = true;
    this.pending = [];
    this.history = [];
    this.phaseFrames = this.turnFrames = this.clock = 0;
    this.focus(0);
    this.signal({ cue: 'round', at: this.hero.at });
  }

  tell(text: string) {
    this.notice = text;
    this.noticeFrames = 135;
    this.signal({ cue: 'miss' });
  }

  private choose(id: number) {
    const u = this.b.units[id];
    if (!u || u.foe || !u.hp) return;
    if (u.spent && ready(this.b).length) {
      this.tell(u.name + ' has already acted.');
      return;
    }
    this.focus(id);
    this.signal({ cue: 'select', at: u.at });
  }

  point(at: number) {
    this.keyboard = false;
    if (this.dialog || this.mode !== 'orders') return;
    this.cursor = at;
    this.notice = '';
  }

  navigate(dx: number, dy: number) {
    if (this.dialog) {
      this.keyboard = true;
      this.primary = dx + dy > 0 || (!this.hasVariants && (this.results || this.menu === 'help'));
      return;
    }
    if (this.mode !== 'orders') return;
    this.turnFrames = 0;
    if (this.motion) this.finishMove();
    if (this.b.outcome) return;
    const at = this.keyboard && this.cursor >= 0 ? this.cursor : this.hero.at;
    this.keyboard = true;
    const x = Math.max(0, Math.min(COLS - 1, col(at) + dx));
    const y = Math.max(0, Math.min(ROWS - 1, row(at) + dy));
    this.cursor = y * COLS + x;
    this.notice = '';
  }

  confirm() {
    this.keyboard = true;
    if (this.dialog) {
      const accepting = this.menu === 'help' ? 'back' : this.menu ?? 'replay';
      const alternate = this.menu === 'help' || this.results ? 'variant' : 'back';
      this.command(this.primary ? accepting : alternate);
    }
    else if (this.mode === 'ending') return;
    else if (this.mode === 'enemy') this.command('end');
    else if (this.motion) {
      // Repeated confirm must never order a different hero onto the square
      // just vacated. Only buffer a strike on this hero's last six move frames.
      const m = this.motion;
      const strike = m.beat.event.kind === 'move' && m.frames - m.age <= 6;
      const id = this.selected;
      this.finishMove();
      if (strike && this.selected === id && this.hero.moved && this.strikes.length) this.command(this.strikes[0].at);
    }
    else if (!ready(this.b).length) this.command('end');
    else this.command(this.cursor < 0 ? this.hero.at : this.cursor);
  }

  command(c: Command) {
    if (this.menu) {
      this.primary = true;
      if (c === 'back' || c === 'help') this.menu = undefined;
      else if (c === 'restart' || c === 'variant') {
        if (this.menu === c) this.reset(c === 'variant' ? this.nextScenario : this.b.rules);
        else this.menu = c;
      }
      return;
    }
    if (this.mode === 'ending') {
      if (this.results && ['replay', 'restart', 'variant'].includes(String(c))) {
        this.reset(c === 'variant' ? this.nextScenario : this.b.rules);
      }
      return;
    }
    if (c === 'help' || c === 'restart' || c === 'variant') {
      this.primary = true;
      this.menu = c;
      return;
    }
    if (this.mode === 'enemy') {
      if (c === 'next' || c === 'end') this.skip();
      return;
    }
    this.turnFrames = 0;
    if (this.motion) this.finishMove();
    if (this.b.outcome) return;

    if (c === 'undo') {
      const prev = this.history.pop();
      if (!prev) return;
      this.b = prev.board;
      this.focus(prev.selected);
      this.signal({ cue: 'undo', at: this.hero.at });
    } else if (c === 'end') {
      this.history = [];
      this.mode = 'enemy';
      this.phaseFrames = 0;
      this.pending = this.forecast.slice();
      this.cursor = -1;
      this.notice = '';
      if (this.b.turn >= this.b.rules.tuning.turns) this.skip();
      else this.signal({ cue: 'enemy' });
    } else if (c === 'next') {
      const list = ready(this.b);
      if (list.length) this.choose((list.find(u => u.id > this.selected) ?? list[0]).id);
    } else if (typeof c === 'string') {
      if (c.startsWith('unit')) this.choose(+c.slice(4));
    } else if (c >= 0) {
      const there = on(this.b, c);
      if (there && !there.foe) return this.choose(there.id);
      const beat = order(this.b, { actor: this.selected, to: c });
      if (beat) {
        this.history.push({ board: this.b, selected: this.selected });
        this.motion = timing(beat, false);
        this.notice = '';
        this.cursor = -1;
        if (beat.event.kind === 'move') this.signal({ cue: 'move', at: c });
      } else if (there) {
        this.cursor = c;
        this.signal({ cue: 'select', at: c });
      } else if (!ready(this.b).length) this.tell('End your turn or undo an order.');
      else if (terrain[this.b.cells[c]]) this.signal({ cue: 'miss', at: c });
      else if (this.hero.moved) this.tell('Attack a marked enemy or switch heroes.');
      else this.tell('Choose a highlighted tile.');
    }
  }

  private impact(m: Motion) {
    const e = m.beat.event;
    this.b = m.beat.after;
    if (e.kind === 'hit') {
      const t = this.b.units[e.victim];
      this.signal({ cue: 'hit', at: t.at, target: t.id, fell: t.hp === 0, text: '−' + e.damage });
    } else if (e.kind === 'move' && e.pickup) {
      const heal = e.healing > 0 ? '+' + e.healing + ' HP' : '';
      this.signal({
        cue: 'pickup', at: this.b.units[e.actor].at,
        text: [this.b.rules.twist.extraMove ? 'Move again!' : '', heal].filter(Boolean).join('  ') || this.b.rules.names.pickup,
      });
    }
  }

  private finishMove() {
    const m = this.motion!;
    if (m.age < m.impact) this.impact(m);
    this.motion = undefined;
    if (this.b.outcome) return this.finish();
    if (this.mode === 'orders') {
      const next = ready(this.b);
      this.focus(this.hero.spent ? (next.find(u => u.id > this.selected) ?? next[0])?.id ?? this.selected : this.selected);
    } else if (m.beat.event.kind === 'round') this.newTurn();
  }

  private newTurn() {
    this.mode = 'orders';
    this.phaseFrames = 0;
    this.turnFrames = 48;
    this.focus(ready(this.b)[0].id);
    this.signal({ cue: 'round', at: this.hero.at });
  }

  private finish() {
    this.mode = 'ending';
    this.primary = true;
    this.phaseFrames = 0;
    this.pending = [];
    this.motion = undefined;
    this.history = [];
    this.moves.clear();
    this.strikes = [];
    this.forecast = [];
    this.cursor = -1;
    this.signal({ cue: this.won ? 'win' : 'loss', at: this.b.winner === undefined ? this.b.flag : this.b.units[this.b.winner].at });
  }

  private skip() {
    this.b = this.pending.at(-1)?.after ?? this.motion?.beat.after ?? this.b;
    this.pending = [];
    this.motion = undefined;
    if (this.b.outcome) this.finish();
    else this.newTurn();
  }

  tick() {
    if (this.menu) return;
    this.clock++;
    this.phaseFrames++;
    if (this.turnFrames > 0) this.turnFrames--;
    if (this.noticeFrames && !--this.noticeFrames) this.notice = '';
    if (this.mode === 'enemy' && !this.motion && this.pending.length && this.phaseFrames >= 25) {
      this.motion = timing(this.pending.shift()!, true);
    }
    const m = this.motion;
    if (!m) return;
    if (++m.age === m.impact) this.impact(m);
    if (m.age >= m.frames) this.finishMove();
  }

  snapshot() {
    const { b, hero } = this;
    return {
      phase: this.menu ?? this.mode, outcome: b.outcome ?? null, turn: b.turn, limit: b.rules.tuning.turns,
      selected: hero.name, cursor: this.cursor < 0 ? null : coord(this.cursor), flag: coord(b.flag), goal: b.rules.goal,
      ready: this.mode === 'orders' ? ready(b).map(u => u.name) : [], allies: allies(b).length,
      units: b.units.map(u => [u.name, coord(u.at), u.hp]), variant: b.rules.id,
      moving: this.motion?.beat.event.kind ?? false,
      moves: this.available ? [...this.moves.keys()].map(coord) : [],
      strikes: this.available ? this.strikes.map(u => coord(u.at)) : [],
      acorns: b.acorns.map(coord), undos: this.history.length,
    };
  }
}
