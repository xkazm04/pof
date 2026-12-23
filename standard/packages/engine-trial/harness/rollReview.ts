import type { reviewData } from '../src/rollReviewNode.ts';

const $ = (id:string) => document.getElementById(id)!;
const seekBar = $('seek') as HTMLInputElement;
const { hz, centres, contact, beats, passed, count } = JSON.parse($('source').textContent!) as ReturnType<typeof reviewData>;
const cameras = [...document.querySelectorAll<HTMLButtonElement>('.angle')];
const films = cameras.map(node=>node.querySelector('video')!);
const rates = [...document.querySelectorAll<HTMLButtonElement>('[data-rate]')];
const last = centres.length-1, master = films[0];
let frame = -1, playing = false, focus = 0;
const views = ['gameplay','side','front'];

function link3D() {
  $('inspect').setAttribute('href','inspect.html#t='+frame+'&view='+views[focus]);
}
const clamp = (t:number)=>Math.max(0,Math.min(last,t));
const format = (t:number)=>String(t).padStart(3,'0');

$('summary').textContent = passed+' / '+count+' checks passed';
if (passed<count) $('summary').style.color='var(--gold)';
seekBar.max = String(last);
const path = centres.map(([height],i)=>[i*1000/last,55-46*height].join(' ')).join(' L ');
$('curve').setAttribute('d','M '+path);
$('fill').setAttribute('d','M 0 60 L '+path+' L 1000 60 Z');
$('ticks').setAttribute('d',centres.map((_,i)=>'M '+(i*1000/last)+' 60 v -'+(i%10 ? 5 : 14)).join(' '));

$('guides').setAttribute('d', beats.slice(1).map(([t])=>'M '+(t*1000/last)+' 0 v 60').join(' '));
const jumps = beats.map(([tick,label])=>{
  const button = document.createElement('button');
  const code = document.createElement('span');
  code.textContent = 'F'+format(tick);
  button.append(code,label);
  button.onclick = ()=>seek(tick);
  $('beats').append(button);
  return button;
});

function display(t:number) {
  if (frame===t) return;
  frame=t;
  link3D();
  $('frame').textContent = format(t);
  seekBar.value = String(t);
  $('needle').style.left = (100*t/last)+'%';
  $('time').textContent = (t/hz).toFixed(3)+' s';
  $('height').textContent = centres[t][0].toFixed(2)+' m';
  $('travel').textContent = (centres[t][1]-centres[0][1]).toFixed(2)+' m';
  $('patch').textContent = contact[t];
  jumps.forEach((button,i)=>button.setAttribute('aria-current',
    String(t>=beats[i][0] && (i+1===beats.length || t<beats[i+1][0]))));
}

// Pause all three decoders before seeking to the interior of a frame.
// The small positive offset avoids landing in the preceding frame.
function seek(t:number) {
  playing = false;
  const at = clamp(t);
  for (const film of films) {
    film.pause();
    film.currentTime = (at+.17)/hz;
  }
  $('play').textContent = 'Play';
  display(at);
}

function toggle() {
  if (playing) return seek(frame);
  playing=true;
  $('play').textContent='Pause';
  Promise.all(films.map(film=>film.play())).then(()=>{ $('message').textContent=''; },error=>{
    if (!playing || error.name==='AbortError') return;
    seek(frame);
    $('message').textContent='Open the film files directly if your browser blocks playback.';
  });
}

function update() {
  if (playing) {
    const time = master.currentTime;
    display(clamp(Math.floor(time*hz)));
    for (const film of films.slice(1)) {
      if (!film.seeking && Math.abs(film.currentTime-time)>1.5/hz) film.currentTime=time;
    }
  }
  requestAnimationFrame(update);
}

function select(i:number) {
  focus = i;
  link3D();
  cameras.forEach((button,j)=>button.setAttribute('aria-pressed',String(i===j)));
  $('open').setAttribute('href',films[i].getAttribute('src')!);
}
cameras.forEach((button,i)=>button.onclick=()=>i===focus ? toggle() : select(i));
rates.forEach(button=>button.onclick=()=>{
  for (const film of films) film.playbackRate = Number(button.dataset.rate);
  rates.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
});
seekBar.oninput = ()=>seek(Number(seekBar.value));
$('play').onclick = toggle;
$('back').onclick = ()=>seek(frame-1);
$('next').onclick = ()=>seek(frame+1);
document.addEventListener('keydown',e=>{
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key===' ') {
    if (!e.repeat) toggle();
  } else if (e.key==='ArrowRight') seek(frame+1);
  else if (e.key==='ArrowLeft') seek(frame-1);
  else if (e.key==='Home') seek(0);
  else if (e.key==='End') seek(last);
  else if (/^[123]$/.test(e.key)) select(Number(e.key)-1);
  else return;
  e.preventDefault();
});
document.addEventListener('visibilitychange',()=>{
  if (document.hidden && playing) seek(frame);
});
const query = new URLSearchParams(location.hash.slice(1));
const at = Number(query.get('t'));
select(Math.max(0,views.indexOf(query.get('view') ?? '')));
if (query.has('t') && Number.isFinite(at)) seek(Math.round(at));
else {
  display(0);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) toggle();
}
update();
