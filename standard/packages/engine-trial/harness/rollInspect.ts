/** Interactive inspection of the same solved data and paint as the film.
 * One hardware presentation per frame, with the direct sun shadow.
 * The film's CPU floor lighting and multi-exposure readback stay offline. */
import { createPoofExecutor } from '@pof-std/engine-exec-poof';
import { emptyBatch, translateScale } from '@pof-std/engine-render3d';
import type { Vec3 } from '@pof-std/engine-motion';
import { viewProblem } from '../src/liveLoop.ts';
import { courierActor } from '../src/rollActor.ts';
import { course, DEG, playback } from '../src/rollScore.ts';
import { standing } from '../src/rollStanding.ts';
import { daylight, follow, stage, type Angle, type Camera } from '../src/rollStage.ts';
import type { InspectData } from '../src/rollReviewNode.ts';

const $ = (id:string)=>document.getElementById(id)!;
const canvas = document.querySelector('canvas')!;
const seek = $('seek') as HTMLInputElement;
const {rows,paint,colours,beats,contact,hz} = JSON.parse($('source').textContent!) as InspectData;
const keys = new Map(beats.map(([t,name])=>[name,t]));
const last = rows.length-1;
const clamp = (x:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,x));
const end = (t:number)=>clamp(Math.round(t),0,last);
const query = new URLSearchParams(location.hash.slice(1));
const requested = Number(query.get('t'));
let tick = query.has('t') && Number.isFinite(requested) ? end(requested) : -1;
const choices = ['gameplay','side','front','back'] as const;
type View = typeof choices[number];
let view:View = choices.find(a=>a===query.get('view')) ?? 'front';
const cameras = [...document.querySelectorAll<HTMLButtonElement>('[data-camera]')];
const jumps = [...document.querySelectorAll<HTMLButtonElement>('[data-key]')];
const rates = [...document.querySelectorAll<HTMLButtonElement>('[data-rate]')];

let yaw = 0, tilt = 0, zoom = 1;
let pan:Vec3 = [0,0,0];
let playing = false, speed = 1, start = 0, origin = 0;
let dirty = true;

function camera(): Camera {
  const name:Angle = view==='back' ? 'front' : view;
  const lens = follow(name,Math.max(0,tick));
  if (tick<0) {
    lens.centre = [0,.879,0];
    lens.span = 1.99;
  }
  lens.azimuth = (view==='back' ? 180 : lens.azimuth)+yaw;
  lens.elevation = clamp(lens.elevation+tilt,.25,87);
  for (let k=0;k<3;k++) lens.centre[k] += pan[k];
  lens.span *= zoom;
  return lens;
}

// Offset the target in camera space. For wheel zoom, hold the point
// under the cursor on the target plane fixed.
function translate(lens:Camera,dx:number,dy:number) {
  const a = lens.azimuth*DEG, b = lens.elevation*DEG;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  pan = [pan[0]+ca*dx-sa*sb*dy,pan[1]+cb*dy,pan[2]-sa*dx-ca*sb*dy];
  dirty = true;
}

function reset() {
  yaw = 0;
  tilt = 0;
  zoom = 1;
  pan = [0,0,0];
  dirty = true;
}

function pause(t:number) {
  playing = false;
  tick = t<0 ? -1 : end(t);
  dirty = true;
}

function play() {
  if (playing) return pause(tick);
  if (tick<0 || tick>=last) tick = 0;
  start = performance.now();
  origin = tick;
  playing = true;
  dirty = true;
}

function labels() {
  const frame = end(tick);
  ($('zoomIn') as HTMLButtonElement).disabled = zoom<=.135;
  ($('zoomOut') as HTMLButtonElement).disabled = zoom>=1.7;
  seek.value = String(frame);
  $('frame').textContent = tick<0 ? 'Standing' : 'F'+String(frame).padStart(3,'0')+' · '+contact[frame];
  $('play').textContent = playing ? 'Pause' : tick<=0 || tick>=last ? 'Play roll' : 'Play';
  $('films').setAttribute('href','review.html#t='+frame+'&view='+(view==='back'?'front':view));
  $('stand').setAttribute('aria-pressed',String(tick<0));
  for (const b of jumps) b.setAttribute('aria-pressed',String(tick>=0 && frame===keys.get(b.dataset.key!)));
  for (const b of cameras) b.setAttribute('aria-pressed',String(view===b.dataset.camera && !yaw && !tilt));
}

function controls() {
  for (const b of cameras) b.onclick = ()=>{
    view = b.dataset.camera as View;
    reset();
  };
  for (const b of jumps) b.onclick = ()=>pause(keys.get(b.dataset.key!)!);
  for (const b of rates) b.onclick = ()=>{
    origin = tick;
    start = performance.now();
    speed = Number(b.dataset.rate);
    for (const a of rates) a.setAttribute('aria-pressed',String(a===b));
  };
  $('reset').onclick = reset;
  $('zoomIn').onclick = ()=>{ zoom = Math.max(.135,zoom*.8); dirty = true; };
  $('zoomOut').onclick = ()=>{ zoom = Math.min(1.7,zoom*1.25); dirty = true; };
  $('stand').onclick = ()=>{ pause(-1); reset(); };
  $('play').onclick = play;
  const step = (d:number)=>pause(end(tick<0 ? 0 : Math.round(tick)+d));
  $('back').onclick = ()=>step(-1);
  $('next').onclick = ()=>step(1);
  seek.max = String(last);
  seek.oninput = ()=>pause(Number(seek.value));
  canvas.ondblclick = reset;
  let drag:{id:number;x:number;y:number} | undefined;
  canvas.onpointerdown = e=>{
    if (drag || e.button!==0) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id:e.pointerId,x:e.clientX,y:e.clientY };
  };
  canvas.onlostpointercapture = e=>{ if (drag?.id===e.pointerId) drag = undefined; };
  canvas.onpointermove = e=>{
    if (drag?.id!==e.pointerId) return;
    const dx = (e.clientX-drag.x)/canvas.clientHeight, dy = (e.clientY-drag.y)/canvas.clientHeight;
    drag.x = e.clientX;
    drag.y = e.clientY;
    const lens = camera();
    if (e.shiftKey) translate(lens,-dx*lens.span,dy*lens.span);
    else {
      yaw -= 190*dx;
      tilt += clamp(lens.elevation+135*dy,.25,87)-lens.elevation;
    }
    dirty = true;
  };
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();
    const lens = camera();
    const rect = canvas.getBoundingClientRect();
    const next = clamp(zoom*Math.exp(e.deltaY*(e.deltaMode===0 ? .0015 : .045)),.135,1.7);
    const scale = lens.span*(1-next/zoom)/rect.height;
    translate(lens,(e.clientX-rect.x-rect.width*.5)*scale,(rect.y+rect.height*.5-e.clientY)*scale);
    zoom = next;
  },{passive:false});
  document.addEventListener('keydown',e=>{
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key===' ') { if (!e.repeat) play(); }
    else if (e.key==='ArrowRight') step(1);
    else if (e.key==='ArrowLeft') step(-1);
    else if (e.key==='Home') pause(0);
    else if (e.key==='End') pause(last);
    else if (e.key==='r') reset();
    else return;
    e.preventDefault();
  });
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden && playing) pause(tick);
    dirty = true;
  });
}

async function loadPaint() {
  const blob = await (await fetch('data:image/png;base64,'+paint)).blob();
  const bitmap = await createImageBitmap(blob,{ colorSpaceConversion:'none' });
  const image = new OffscreenCanvas(bitmap.width,bitmap.height);
  const c = image.getContext('2d')!;
  c.drawImage(bitmap,0,0);
  bitmap.close();
  return c.getImageData(0,0,image.width,image.height);
}

const ex = createPoofExecutor();
let shown = false;
function failed(error:unknown) {
  $('message').textContent = viewProblem(error,shown);
  console.error(error);
  ex.destroy();
}

async function begin() {
  const viewport = { width:canvas.width,height:canvas.height };
  const init = await ex.init({ canvas, api:'webgl2', presentSamples:4, ...viewport });
  if (!init.ok) throw new Error(init.detail);
  const actor = courierActor(rows), animation = playback(rows);
  const baked = Uint8Array.from(atob(colours),c=>c.charCodeAt(0));
  const set = stage(actor,await loadPaint(),baked);
  const resources = await ex.applyResources({ seq:1,commands:set.commands });
  if (!resources.ok) throw new Error(JSON.stringify(resources));
  const created = ex.applyWorld(set.world);
  if (!created.ok) throw new Error(JSON.stringify(created));
  controls();
  const relaxed = standing();
  const handles = Uint32Array.of(set.handle);
  const jointCounts = Uint16Array.of(set.count);
  const boundsRadii = Float32Array.of(2.5);
  let frame = 0;
  function draw() {
    const pose = tick<0 ? relaxed : animation.pose(tick);
    const batch = emptyBatch(++frame+1);
    batch.transform = { handles,transforms:translateScale(...pose.root.position,1) };
    const placement = ex.applyWorld(batch);
    if (!placement.ok) throw new Error(JSON.stringify(placement));
    const matrices = actor.skin(pose,tick).slice(0,set.count*12);
    const result = ex.applyPoses!({ seq:frame,handles,jointCounts,matrices,boundsRadii });
    if (!result.ok) throw new Error(JSON.stringify(result));
    const f = daylight(camera(),viewport,frame,set.handle,'realistic-v1',tick<0 ? 0 : course(tick)[2]);
    if (!ex.render(f).drawn) throw new Error(ex.stats().lastRenderError?.message ?? 'the frame could not be drawn');
    labels();
    dirty = false;
  }
  function update(now:number) {
    if (playing) {
      tick = origin+Math.max(0,now-start)*hz*speed/1000;
      if (tick>=last) pause(last);
      dirty = true;
    }
    try { if (dirty) draw(); }
    catch (error) { failed(error); return; }
    requestAnimationFrame(update);
  }
  draw();
  shown = true;
  $('message').textContent = '';
  requestAnimationFrame(update);
  window.addEventListener('pagehide',e=>{ if (!e.persisted) ex.destroy(); });
}

begin().catch(failed);
