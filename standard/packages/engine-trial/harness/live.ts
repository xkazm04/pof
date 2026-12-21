import { playback } from '../src/rollScore.ts';
import { Ground, type Course, type XZ } from '../src/liveGround.ts';
import { castFrom, type PackedCast } from '../src/kestrelPack.ts';
import { rowan, type Character } from '../src/liveRowan.ts';
import { player, record } from '../src/liveMotion.ts';
import { makeStage } from '../src/liveStage.ts';
import type { Body, Input, PoofTest, Setup } from '../src/liveContract.ts';

declare const __KESTREL__: boolean;
declare global {
  interface Window { poofTest: PoofTest }
}
const canvas = document.querySelector('canvas')!;
const help = document.querySelector('aside')!;
const source = document.getElementById('data')!;
const payload = JSON.parse(source.textContent!) as { course: Course; rows: number[][]; pack?: PackedCast };
source.remove();
const { course, rows } = payload;
const ground = new Ground(course.stations.flatMap(s => s.primitives));
const action = playback(rows);
let cast: Record<Body,Character>;
let manual = true;
let frame = 0;
let players: ReturnType<typeof player>[] = [];
let stage: Awaited<ReturnType<typeof makeStage>>;
let draw: ReturnType<typeof stage.reset>;

function reset(setup: Setup) {
  players = setup.actors.map(a => player(cast[a.body], ground, action, a));
  draw = stage.reset(setup);
  frame = 0;
}

function advance(inputs: Input[], capture: boolean) {
  const actors = players.map((p, i) => p.tick(inputs[i]));
  const lods = draw(actors);
  return { tick: ++frame, actors: capture ? actors.map((a,i)=>record(a,lods[i])) : [] };
}

const down = new Set<string>();
let roll = false, hit = false, aim: XZ | undefined;
let body: Body = 'A', station = 2;
const lanes = [0,60,120,180,240,297];

function restart() {
  const z = lanes[station];
  reset({
    actors: [{ body, position: [-2, ground.height(-2,z), z], facing: [1,0], speed:0 }],
    camera: { mode: 'gameplay', follow: 0 },
  });
  help.innerHTML = '<b>WASD / arrows</b> move &nbsp; <b>Mouse</b> aim &nbsp; <b>Space</b> roll &nbsp; <b>H</b> hit &nbsp; <b>1–6</b> course &nbsp; <b>B</b> body';
}

function controls() {
  document.addEventListener('keydown', e => {
    if (!manual || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    down.add(e.code);
    if (e.code === 'Space') roll = true;
    if (e.code === 'KeyH') hit = true;
    if (e.code === 'KeyB') { body = body === 'A' ? 'B' : 'A'; restart(); }
    if (/^[1-6]$/.test(e.key)) { station = Number(e.key) - 1; restart(); }
    if (e.code === 'KeyR') restart();
  });
  document.addEventListener('keyup', e => down.delete(e.code));
  window.addEventListener('blur', () => down.clear());
  canvas.addEventListener('pointermove', e => {
    const x = window.innerWidth / 2 - e.clientX, z = (window.innerHeight / 2 - e.clientY) / Math.sin(50*Math.PI/180);
    const d = Math.hypot(x,z);
    aim = d > 22 ? [x/d,z/d] : undefined;
  });
  const held = (a: string, b: string) => +(down.has(a) || down.has(b));
  let then = performance.now(), budget = 1;
  function play(now: number) {
    if (!manual) return;
    budget += Math.min(5, (now-then)*0.06);
    then = now;
    while (budget >= 1) {
      const x = held('KeyA','ArrowLeft') - held('KeyD','ArrowRight');
      const z = held('KeyW','ArrowUp') - held('KeyS','ArrowDown');
      const speed = down.has('ShiftLeft') ? 4.5 : 3.5;
      const k = speed / Math.max(1, Math.hypot(x,z));
      const stick: XZ = roll && aim ? [aim[0]*speed, aim[1]*speed] : [x*k,z*k];
      advance([{ stick, roll, hit: hit ? { from: aim ?? [0,1] } : null }], false);
      roll = hit = false;
      budget--;
    }
    requestAnimationFrame(play);
  }
  play(then);
}

async function begin() {
  cast = __KESTREL__ ? await castFrom(payload.pack!) : { A:rowan('A'), B:rowan('B') };
  delete payload.pack;
  stage = await makeStage(canvas,course,cast);
  restart();
  controls();
}

window.poofTest = {
  ready: begin().catch(error => {
    help.textContent = String(error);
    throw error;
  }),
  info: () => ({ runtime:'Poof', renderer:'webgl2', bodies:['A','B'], fixedHz:60 }),
  manifest: async body => cast[body].surface.manifest(),
  reset: async setup => {
    manual = false;
    help.hidden = true;
    reset(setup);
  },
  tick: async (inputs, options) => advance(inputs, options?.record !== false),
};
