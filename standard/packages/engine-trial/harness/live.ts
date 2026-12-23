import { playback } from '../src/rollScore.ts';
import { Ground, type Course, type XZ } from '../src/liveGround.ts';
import { castFrom, type PackedCast } from '../src/kestrelPack.ts';
import { rowan, type Character } from '../src/liveRowan.ts';
import { player, record } from '../src/liveMotion.ts';
import { makeStage } from '../src/liveStage.ts';
import { reasonOf, runFrames, showProblem } from '../src/liveLoop.ts';
import type { Body, Input, PoofTest, Setup } from '../src/liveContract.ts';

interface PlayCourse extends Course {
  stations: (Course['stations'][number] & { id: string; z: number })[];
}

declare const __KESTREL__: boolean;
declare global {
  interface Window { poofTest: PoofTest }
}
const canvas = document.querySelector('canvas')!;
const help = document.querySelector('aside')!;
const source = document.getElementById('data')!;
const payload = JSON.parse(source.textContent!) as { course: PlayCourse; rows: number[][]; pack?: PackedCast };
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
const camera: Setup['camera'] = { mode:'gameplay',follow:0 };
let slow = false;
const marker = document.getElementById('aim')!;
const terrain: Record<string,string> = {
  flat:'Flat', slope10:'10° slope', slope20:'20° slope', step:'15 cm step', rock:'Rocks', bank15:'15° ridge',
};

function clearAim() {
  marker.hidden = true;
  aim = undefined;
}

function restart() {
  const { z,id } = course.stations[station];
  roll = hit = false;
  reset({
    actors: [{ body, position: [-2, ground.height(-2,z), z], facing: [1,0], speed:0 }],
    camera,
  });
  document.getElementById('number')!.textContent = String(station+1).padStart(2,'0');
  document.getElementById('terrain')!.textContent = terrain[id] ?? id;
  document.getElementById('body')!.textContent = 'Body '+body;
}

function controls() {
  document.addEventListener('keydown', e => {
    if (!manual || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    down.add(e.code);
    if (e.code === 'Space') roll = true;
    if (e.code === 'KeyH') hit = true;
    if (e.code === 'KeyB') { body = body === 'A' ? 'B' : 'A'; restart(); }
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (digit && Number(digit[1])<=course.stations.length) { station = Number(digit[1])-1; restart(); }
    if (e.code === 'KeyR') restart();
    if (e.code === 'KeyC') {
      camera.mode = camera.mode==='gameplay' ? 'side' : 'gameplay';
      const side = camera.mode==='side';
      document.getElementById('side')!.hidden = !side;
      marker.classList.toggle('side',side);
    }
    if (e.code === 'KeyT') {
      slow = !slow;
      document.getElementById('slow')!.hidden = !slow;
    }
  });
  document.addEventListener('keyup', e => down.delete(e.code));
  window.addEventListener('blur', () => {
    down.clear();
    roll = hit = false;
    clearAim();
  });
  // Keep the stick directions and aim plane fixed when switching
  // to the side view to inspect contact.
  const sine = Math.sin(course.cameras.gameplay.pitchDownDeg*Math.PI/180);
  canvas.addEventListener('pointermove', e => {
    if (!manual) return;
    const rect = canvas.getBoundingClientRect();
    const h = Math.min(rect.height,rect.width*canvas.height/canvas.width);
    const x = rect.left+rect.width/2-e.clientX, y = rect.top+rect.height/2-e.clientY;
    if (Math.abs(x)>h*canvas.width/(2*canvas.height) || Math.abs(y)>h/2 || Math.hypot(x,y)<0.04*h) {
      clearAim();
      return;
    }
    const z = y/sine, d = Math.hypot(x,z);
    aim = [x/d,z/d];
    marker.style.transform = 'rotate('+Math.atan2(-y,-x)+'rad)';
    marker.hidden = false;
  });
  canvas.addEventListener('pointerleave',clearAim);
  window.addEventListener('resize',clearAim);
  const held = (a: string, b: string) => +(down.has(a) || down.has(b));
  let then = performance.now(), budget = 1;
  const play = runFrames(now => {
    if (!manual) return false;
    budget += Math.min(5, (now-then)*(slow ? 0.03 : 0.06));
    then = now;
    while (budget >= 1) {
      const x = held('KeyA','ArrowLeft') - held('KeyD','ArrowRight');
      const z = held('KeyW','ArrowUp') - held('KeyS','ArrowDown');
      const speed = held('ShiftLeft','ShiftRight') ? 4.5 : 3.5;
      const k = speed / Math.max(1, Math.hypot(x,z));
      const stick: XZ = roll && aim ? [aim[0]*speed, aim[1]*speed] : [x*k,z*k];
      advance([{ stick, roll, hit: hit ? { from: aim ?? [0,1] } : null }], false);
      roll = hit = false;
      budget--;
    }
    return true;
  }, why => {
    // The keys must not restart a course nothing can draw.
    manual = false;
    showProblem('The picture stopped: '+why+'. Reload the page to start again.');
  });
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
    showProblem('The course could not start: '+reasonOf(error));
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
