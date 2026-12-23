import type { Match } from './match.ts';
import { endTurn, on, order, ready, foes, allies, targets, type Battle, type Beat } from './battle.ts';
import type { Stage } from './stage.ts';
import type { Scenario } from './theme.ts';

const $ = <E extends HTMLElement = HTMLElement>(q: string) => document.querySelector<E>(q)!;
const img = (selector: string) => $<HTMLImageElement>(selector);
function text(el: HTMLElement, value: string) {
  if (el.textContent !== value) el.textContent = value;
}
// Fit custom names without forcing their neighbours into another row.
function fit(el: HTMLElement, width: number, size: number) {
  el.style.fontSize = size + 'px';
  if (el.scrollWidth > width) el.style.fontSize = Math.floor(size * width / el.scrollWidth) + 'px';
}
export function objective(s: Scenario) {
  return s.goal === 'capture' ? 'Capture the ' + s.names.banner : 'Defeat the ' + s.names.enemies;
}
function twist(s: Scenario) {
  const { extraMove, healing } = s.twist;
  return [extraMove ? 'move again' : '', healing ? 'heal ' + healing + ' HP' : ''].filter(Boolean).join(' and ');
}
function mission(s: Scenario) {
  return objective(s) + ' in ' + s.tuning.turns + (s.tuning.turns === 1 ? ' turn.' : ' turns.');
}

export class Hud {
  root = $('#ui');
  buttons: HTMLButtonElement[] = [];
  private dialog = '';
  record = '';
  private state = '';
  private board?: Match['b'];
  private forecastKey = '';

  theme(s: Stage, game: Match) {
    const { rules } = game.b;
    const source = (key: string) => s.art.portrait(key);
    document.title = rules.names.game;
    document.body.style.background = rules.palette.background;
    for (const [k, v] of Object.entries(rules.palette)) this.root.style.setProperty('--' + k, v);
    $('nav').setAttribute('aria-label', rules.names.allies);
    img('#crest').src = source(s.look.crest);
    img('#banner').src = source(rules.goal === 'capture' ? s.look.flag : s.look.cast[4]);
    text($('h1'), rules.names.game);
    text($('#mission b'), objective(rules));
    $('nav').replaceChildren();
    this.buttons = rules.squad.map((_, i) => {
      const btn = document.createElement('button');
      btn.innerHTML = '<div><img alt=""></div><b></b>';
      btn.className = 'portrait';
      btn.dataset.command = 'unit' + i;
      btn.querySelector('img')!.src = source(s.look.cast[i]);
      btn.title = game.b.units[i].name + ' (' + (i + 1) + ')';
      btn.setAttribute('aria-label', btn.title);
      $('nav').append(btn);
      return btn;
    });
    this.root.hidden = false;
    this.resize(s);
  }

  resize(s: Stage) {
    const { width, height, scale, top, bh, panel, tall } = s.view;
    const style = this.root.style;
    style.width = width + 'px';
    style.height = height + 'px';
    style.transform = 'scale(' + scale + ')';
    style.setProperty('--tap', 44 / scale + 'px');
    style.setProperty('--panel', panel + 'px');
    style.setProperty('--head', Math.max(0, (top - (tall ? 183 : 86)) * 0.6) + 'px');
    style.setProperty('--foot', Math.max(0, (height - top - bh - (tall ? 285 : 103)) * 0.5) + 'px');
    this.root.classList.toggle('tall', tall);
    fit($('h1'), tall ? 285 : (panel - 445) / 2 - 121, tall ? 38 : 41);
    fit($('#mission b'), tall ? 388 : 295, tall ? 32 : 24);
    this.state = '';
  }

  show(s: Stage, g: Match) {
    const { b, hero, mode, cursor, motion } = g;
    const event = motion?.beat.event;
    const key = [g.selected, mode, cursor, g.keyboard, g.notice, event?.kind, g.menu, g.primary, g.results].join('/');
    const turn = $('#turn');
    const foeTurn = mode === 'enemy';
    const intro = foeTurn && g.phaseFrames < 25;
    const showTurn = intro || (mode === 'orders' && g.turnFrames > 0);
    text(turn, showTurn ? (intro ? b.rules.names.enemies : b.turn === b.rules.tuning.turns ? 'Final turn' : 'Your turn') : '');
    if (showTurn) turn.style.opacity = String(intro ? 1 : Math.min(1, g.turnFrames / 18));
    if (this.board === b && this.state === key) return;
    this.state = key;
    this.board = b;
    const waiting = !ready(b).length;
    const title = mode === 'ending' ? (g.won ? 'Victory' : 'Defeat') : b.turn === b.rules.tuning.turns ? 'Final turn' : 'Your turn';
    text($('#round strong'), 'Turn ' + b.turn + ' / ' + b.rules.tuning.turns);
    text($('#round span'), foeTurn ? 'Enemy turn' : title);
    const target = on(b, cursor);
    const threatened = foeTurn && event?.kind === 'hit' ? b.units[event.victim] : undefined;
    const info = threatened ?? (target && g.available ? target : hero);
    text($('#unit strong'), info.name);
    text($('#unit > div:first-child span'), info.role);
    fit($('#unit strong'), Math.max(75, (s.view.tall ? 274 : 185) - $('#unit > div:first-child span').offsetWidth), s.view.tall ? 37 : 27);
    const values = [info.hp + '/' + info.max, info.move, info.power, info.reach];
    document.querySelectorAll<HTMLElement>('#stats b').forEach((el, i) => text(el, String(values[i])));
    this.buttons.forEach((button, i) => {
      const u = b.units[i];
      button.disabled = !u.hp || foeTurn;
      button.classList.toggle('defending', foeTurn && !!u.hp);
      button.classList.toggle('targeted', threatened === u);
      button.classList.toggle('selected', g.selected === i && !u.spent && !foeTurn);
      button.classList.toggle('used', u.spent);
      text(button.querySelector('b')!, !u.hp ? '×' : u.spent ? '✓' : String(i + 1));
    });
    $<HTMLButtonElement>('[data-command="undo"]').disabled = !g.history.length || mode === 'ending';
    const end = $<HTMLButtonElement>('[data-command="end"]');
    end.disabled = mode === 'ending';
    end.classList.toggle('prompt', !foeTurn && waiting);
    text(end.querySelector('span')!, foeTurn ? 'Skip' : 'End Turn');
    const step = g.available && cursor >= 0 ? order(b, { actor: hero.id, to: cursor }) : undefined;
    const preview = step ? endTurn(step.after) : g.forecast;
    const touch = matchMedia('(pointer:coarse)').matches;
    const hint = (a: string, detail: string) => {
      text($('#hint strong'), a);
      text($('#hint small'), detail);
    };
    if (mode === 'ending') hint(title, b.outcome === 'capture' ? hero.name + ' took the ' + b.rules.names.banner + '!' :
      g.won ? b.rules.names.enemies + ' defeated!' : b.outcome === 'timeout' ? 'You ran out of turns.' : 'Your last hero fell.');
    else if (foeTurn) {
      const action = event?.kind === 'hit'
        ? b.units[event.actor].name + ' attacks ' + b.units[event.victim].name + ' for ' + event.damage
        : b.rules.names.enemies + ' are moving';
      hint(action, touch ? 'Tap Skip to fast-forward' : 'Press E to skip');
    }
    else if (g.notice) hint(g.notice, touch ? 'Tap a portrait to switch heroes' : '1–4  Select hero     •     Z  Undo');
    else if (motion) hint(motion.beat.event.kind === 'move' ? hero.name + ' is moving' : hero.name + ' attacks', '');
    else if (target?.foe) {
      const strike = g.strikes.includes(target);
      const possible = g.forecast.find(({event: e}) => e.kind === 'hit' && e.actor === target.id)?.event;
      if (strike) {
        hint(hero.power >= target.hp ? 'Defeat ' + target.name : 'Hit ' + target.name + ' for ' + hero.power,
          'Attacking ends this hero’s turn');
      } else hint('Enemy attack range', possible?.kind === 'hit'
        ? 'Will hit ' + b.units[possible.victim].name + ' for ' + possible.damage
        : 'Reach ' + target.reach + '   •   No attack planned');
    } else if (waiting) hint('All heroes have acted', touch ? 'End your turn or undo an order' : 'E  End turn     •     Z  Undo');
    else if (cursor === b.flag && b.rules.goal === 'capture') hint(objective(b.rules), g.moves.has(cursor) ? 'Move here to win!' : 'Any hero can capture it');
    else if (b.acorns.includes(cursor)) hint(b.rules.names.pickup, 'Land here to ' + twist(b.rules));
    else if (step) {
      const count = targets(step.after, step.after.units[hero.id]).length;
      const final = preview.at(-1)?.after.units[hero.id];
      const risk = hero.hp - (final?.hp ?? hero.hp);
      hint(count ? 'Move here, then attack' : 'Move ' + hero.name + ' here', risk > 0
        ? risk === hero.hp ? 'Lethal if you end your turn here' : 'Incoming damage if you stop here  −' + risk
        : g.keyboard ? 'Enter  Move    •    Z  Undo' : touch ? 'Release to move or slide off to cancel' : 'Click to move    •    Z  Undo');
    } else if (hero.moved) hint('Attack a marked enemy', touch ? 'Tap a foe to attack' : 'Enter  Attack     •     Z  Undo');
    else if (g.strikes.length) hint('Move or attack a marked foe', touch ? 'Tap a lit tile or a marked enemy' : 'Arrows + Enter    •    Z  Undo');
    else if (target && target !== hero) hint(target.spent ? target.name + ' has acted' : 'Select ' + target.name,
      target.spent ? 'Pick a ready hero' : touch ? 'Release to switch heroes' : 'Click or press ' + (target.id + 1));
    else hint(touch ? 'Tap a lit tile to move' : 'Move to a highlighted tile', touch ? 'Hold to preview a move' : '1–4 Select   •   Arrows + Enter   •   Z Undo');

    this.badges(s, step?.after ?? b, g.available ? preview : []);
    this.modal(s, g);
    if (g.dialog) $('#actions').querySelectorAll('button').forEach(el => {
      el.classList.toggle('aimed', g.keyboard && el.classList.contains('gold') === g.primary);
    });
  }

  private badges(s: Stage, b: Battle, beats: Beat[]) {
    const damage = new Map<number, number>();
    for (const { event: e } of beats) {
      if (e.kind === 'hit') damage.set(e.victim, (damage.get(e.victim) || 0) + e.damage);
    }
    const items: string[] = [];
    for (const [id, value] of damage) {
      const { at, hp } = b.units[id];
      const { x, y, dx, dy } = s.view;
      items.push('<b class="' + (value >= hp ? 'lethal' : '') + '" style="left:' + (x(at) + dx * 0.33) +
        'px;top:' + (y(at) - dy * 0.34) + 'px">−' + value + '</b>');
    }
    const html = items.join('');
    if (this.forecastKey !== html) $('#forecast').innerHTML = this.forecastKey = html;
  }

  // The hero who secured the win stands by the squad's freshly raised flag.
  private parade(s: Stage, b: Battle) {
    const party = $('#party');
    const survivors = allies(b).filter(u => u.id !== b.winner);
    const left = Math.floor(survivors.length / 2);
    const place = (src: string, style: string) => {
      const el = new Image();
      el.src = src;
      el.className = style;
      el.style.animationDelay = party.childElementCount * 75 + 'ms';
      party.append(el);
    };
    const portrait = (id: number) => this.buttons[id].querySelector('img')!.src;
    party.replaceChildren();
    for (const u of survivors.slice(0, left)) place(portrait(u.id), '');
    place(portrait(b.winner!), 'leader');
    place(s.art.portrait(s.look.captured), 'standard');
    for (const u of survivors.slice(left)) place(portrait(u.id), 'right');
  }

  private modal(s: Stage, g: Match) {
    const kind = g.menu || (g.results ? g.b.outcome : '');
    if (kind === this.dialog) return;
    this.dialog = kind || '';
    $('#overlay').hidden = !kind;
    $('canvas').inert = $('header').inert = $('#controls').inert = !!kind;
    if (!kind) {
      $('#party').replaceChildren();
      $('#message').replaceChildren();
      $('#actions').replaceChildren();
      return;
    }
    const { b } = g, { rules } = b;
    const help = kind === 'help';
    const variant = kind === 'variant';
    const again = kind === 'restart';
    $('article').classList.toggle('triumph', g.won);
    $('article').classList.toggle('guide', help);
    if (g.won) this.parade(s, b);
    const title = help ? 'How to play' : variant ? g.nextScenario.label : again ? 'Restart battle?' : g.won ? 'Victory!' : 'Defeat';
    text($('#heading'), title);
    img('#medal').src = help || g.won || variant || again ? img('#crest').src : img('#banner').src;
    const message = $('#message'), actions = $('#actions');
    message.replaceChildren();
    actions.replaceChildren();
    function line(content: string, className = '') {
      const p = document.createElement('p');
      p.textContent = content;
      p.className = className;
      message.append(p);
    }
    function button(label: string, command: string, gold = false) {
      const el = document.createElement('button');
      el.textContent = label;
      el.className = gold ? 'gold' : 'secondary';
      el.dataset.command = command;
      actions.append(el);
    }
    function pickup(scenario: Scenario) {
      if (twist(scenario) && scenario.map.join('').includes('*')) {
        line(scenario.names.pickup + ' • Land here to ' + twist(scenario) + '.', 'pickup');
      }
    }
    if (help) {
      const touch = matchMedia('(pointer:coarse)').matches;
      line(mission(rules), 'task');
      line('Pick a hero. ' + (touch ? 'Tap' : 'Choose') + ' a lit tile to move, then a marked foe to hit. Attacking ends that hero’s turn.');
      if (touch) line('Hold a tile to preview. Slide off before lifting to cancel.');
      line('Red numbers predict damage if you end your turn. Undo any order before then.');
      pickup(rules);
      const legend = document.createElement('div');
      legend.id = 'legend';
      for (const item of document.querySelectorAll('#stats span')) {
        const label = document.createElement('span');
        label.append(item.querySelector('svg')!.cloneNode(true), item.getAttribute('title')!);
        legend.append(label);
      }
      message.append(legend);
      if (!touch) line('1–4 select   •   Arrows aim   •   Enter acts   •   Space cycles\nZ undoes   •   E ends turn or skips   •   R restarts', 'keys');
      if (g.hasVariants) button(g.nextScenario.label, 'variant');
      button('Resume', 'back', true);
    } else if (again || variant) {
      if (variant) {
        line(mission(g.nextScenario));
        pickup(g.nextScenario);
      }
      line('This will start a new battle.');
      button('Cancel', 'back');
      button(again ? 'Restart' : 'Play', kind, true);
    } else {
      const reason = g.won
        ? b.outcome === 'capture' ? b.units[b.winner!].name + ' took the ' + rules.names.banner + '!' : rules.names.enemies + ' defeated!'
        : b.outcome === 'defeat' ? 'Your last hero fell.' : 'You ran out of turns.';
      line(reason);
      const standing = allies(b).length, fallen = rules.tuning.enemies - foes(b).length;
      line('Turn ' + b.turn + '   •   ' + standing + (standing === 1 ? ' hero' : ' heroes') + ' standing   •   ' +
        fallen + (fallen === 1 ? ' foe' : ' foes') + ' down' + (this.record && '   •   ' + this.record), 'tally');
      if (!g.won) {
        const tip = b.outcome === 'defeat'
          ? 'Watch the red numbers. Undo a risky move or take out the attacker before ending your turn.'
          : rules.goal === 'rout' ? 'Pair attacks to finish off a foe before it strikes back.'
          : rules.twist.extraMove && b.acorns.length ? 'Land on a glowing pickup for an extra move. Any hero can slip past the guards and win.'
          : 'Send one hero to the ' + rules.names.banner + ' while the rest hold off the guards.';
        line(tip, 'keys');
      }
      if (g.hasVariants) button(g.nextScenario.label, 'variant');
      button('Play again', 'replay', true);
    }
  }
}
