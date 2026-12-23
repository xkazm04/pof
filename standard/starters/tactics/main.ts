import { advanceStepper, createStepper, FRAME_MS } from '@pof-std/engine-core';
import { connectHost } from '@pof-std/engine-host';
import manifest from './game.poof.json' with { type: 'json' };
import { bests } from './best.ts';
import { Match } from './match.ts';
import { Stage } from './stage.ts';
import { field } from './field.ts';
import { Hud } from './hud.ts';
import { controls } from './input.ts';
import { Effects } from './effects.ts';
import { initial, scenarios } from './theme.ts';
import { start } from './battle.ts';

function loadMatch() {
  try {
    const game = new Match(initial);
    // Surface invalid optional scenarios before a player switches mid-battle.
    for (const scenario of scenarios) if (scenario !== initial) start(scenario);
    return game;
  } catch (error) {
    const message = document.getElementById('setup')!;
    message.hidden = false;
    message.querySelector('p')!.textContent = error instanceof Error ? error.message : String(error);
    throw error;
  }
}

const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: '0.1.0' });
const welcome = host.hello();
const best = bests(host, manifest, welcome);
const game = loadMatch();
const stage = new Stage();
const hud = new Hud();
const effects = new Effects();
let rules = game.b.rules;
const probe = {
  ready: false,
  state: () => ({ ...game.snapshot(), best: best.of(game.b.rules.id), renderer: stage.renderer.stats() }),
};
Object.assign(window, { __game: probe });

await stage.init(rules);
hud.theme(stage, game);
const resetInput = controls(stage, game);
let stepper = createStepper(), lastTime = 0;
let hidden = document.hidden, blurred = false, paused = false;
let resting = false;
const pause = () => {
  lastTime = 0;
  resetInput();
};
document.addEventListener('visibilitychange', () => { hidden = document.hidden; pause(); });
window.addEventListener('blur', () => { blurred = true; pause(); });
window.addEventListener('focus', () => { blurred = false; pause(); });
host.onLifecycle(event => { paused = event === 'pause' || event === 'hidden'; pause(); });
window.addEventListener('resize', () => { resting = false; resetInput(); stage.resize(); hud.resize(stage); });
game.signal = signal => {
  if (signal.cue === 'win' || signal.cue === 'loss') {
    hud.record = best.result(game.b.rules.id, game.won ? game.b.turn : 0, n => n + (n === 1 ? ' turn' : ' turns'), line => { hud.record = line; });
  }
  effects.fire(signal, game, stage);
};

async function frame(now: number) {
  if (!hidden && !paused && !blurred) {
    if (rules !== game.b.rules) {
      rules = game.b.rules;
      await stage.theme(rules);
      hud.theme(stage, game);
    }
    const step = advanceStepper(stepper, lastTime ? now - lastTime : 0);
    stepper = step.stepper;
    lastTime = now;
    for (let i = 0; i < step.frames; i++) game.tick();
    // Keep menu input live without rebuilding the board under a still overlay.
    // Let the victory burst finish first. A resize invalidates the still frame.
    const still = !!game.menu || (game.results && game.phaseFrames > 90);
    if (!resting || !still) {
      field(stage, game);
      effects.draw(game, stage);
      stage.show(game.menu ? 0 : step.frames * FRAME_MS);
    }
    resting = still;
    hud.show(stage, game);
  }
  requestAnimationFrame(frame);
}

await frame(performance.now());
probe.ready = true;
void welcome.then(result => { if (result.ok) host.ready(); });
