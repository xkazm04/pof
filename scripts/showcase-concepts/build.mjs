#!/usr/bin/env node
/**
 * showcase-concepts step 3: build the owner verdict page. One static html/css file, no server.
 *   node scripts/showcase-concepts/build.mjs --out <dir>   ->  <dir>/index.html   (images are referenced as img/<genre>--<slug>.png)
 * Layout follows the owner's review-page shape: a sticky roster sidebar of genres, one compact line per concept,
 * verdict toggles held locally (kept in localStorage), ONE batch submit that downloads verdicts.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { LOOKS } from './looks.mjs';
import { SCREENS } from './screens.mjs';
const args = process.argv.slice(2);
const oi = args.indexOf('--out');
const out = path.resolve(oi >= 0 ? args[oi + 1] : 'showcase-out');
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const genreMeta = JSON.parse(fs.readFileSync(path.join(here, 'genres.json'), 'utf8'));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Thumbnails: 720px jpgs (full PNGs are ~3.7 MB each). sharp is resolved from the CWD's node_modules, so run from the repo root;
// without it the page falls back to the full images.
let sharp = null;
try { sharp = createRequire(path.join(process.cwd(), 'package.json'))('sharp'); } catch { /* full images */ }
const thumbDir = path.join(out, 'img', 't');
async function thumb(id) {
  const src = path.join(out, 'img', `${id}.png`);
  const dst = path.join(thumbDir, `${id}.jpg`);
  if (!sharp || !fs.existsSync(src)) return false;
  fs.mkdirSync(thumbDir, { recursive: true });
  if (!fs.existsSync(dst) || fs.statSync(dst).mtimeMs < fs.statSync(src).mtimeMs) await sharp(src).resize(720).jpeg({ quality: 78 }).toFile(dst);
  return true;
}
const data = [];
for (const g of genreMeta) {
  const f = path.join(out, 'concepts', `${g.id}.json`);
  if (!fs.existsSync(f)) continue;
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  const concepts = [];
  for (const c of j.concepts) {
    const id = `${g.id}--${c.slug}`;
    concepts.push({ ...c, id, look: LOOKS[SCREENS[c.slug]?.look], hasImg: fs.existsSync(path.join(out, 'img', `${id}.png`)), hasThumb: await thumb(id) });
  }
  data.push({ ...g, concepts });
}
const nav = data.map((g, i) => `<a href="#${g.id}" class="nav"><b>${i + 1}</b> ${esc(g.name)}<span class="cnt" data-g="${g.id}">0/5</span></a>`).join('');
const rows = data.map((g) => `<section id="${g.id}"><h2>${esc(g.name)}<small>${esc(g.ref)}</small></h2>${g.concepts.map((c) => `
<article class="row" data-id="${c.id}">
 <div class="art">${c.hasImg ? `<a href="img/${c.id}.png" target="_blank" rel="noopener"><img loading="lazy" src="img/${c.hasThumb ? `t/${c.id}.jpg` : `${c.id}.png`}" alt="${esc(c.title)} gameplay screenshot"></a>` : '<div class="noimg">no art yet</div>'}</div>
 <div class="body">
  <h3>${esc(c.title)} <em>${esc(c.tagline)}</em></h3>
  <p>${esc(c.pitch)}</p>
  <dl><dt>Loop</dt><dd>${esc(c.coreLoop)}</dd><dt>Twist</dt><dd>${esc(c.twist)}</dd><dt>Poof shows</dt><dd>${esc(c.pofFit)}</dd>${c.look ? `<dt>Look</dt><dd><b>${esc(c.look.name)}.</b> ${esc(c.look.route)}</dd><dt>Budget</dt><dd>${esc(c.look.budget)} (target at 1080p60, not measured)</dd>` : ''}<dt>Scope</dt><dd>${esc(c.scopeNote)}</dd></dl>
  <div class="pal">${c.palette.map((p) => `<i style="background:${esc(p)}" title="${esc(p)}"></i>`).join('')}</div>
 </div>
 <div class="verdict" role="group" aria-label="Verdict for ${esc(c.title)}">
  <button type="button" data-v="build">Build</button><button type="button" data-v="maybe">Maybe</button><button type="button" data-v="drop">Drop</button>
  <input type="text" placeholder="note" aria-label="Note for ${esc(c.title)}">
 </div>
</article>`).join('')}</section>`).join('');
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Poof showcase concepts - verdict</title><style>
:root{--bg:#0f1115;--panel:#171a21;--line:#262b36;--tx:#e8eaf0;--mute:#9aa3b5;--acc:#7cc4ff;--ok:#6fdc8c;--warn:#ffc857;--bad:#ff7a7a}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:14px/1.45 system-ui,Segoe UI,sans-serif;display:grid;grid-template-columns:260px 1fr}
aside{position:sticky;top:0;height:100vh;overflow:auto;padding:16px;border-right:1px solid var(--line);background:var(--panel)}
aside h1{font-size:15px;margin:0 0 4px}aside p{color:var(--mute);margin:0 0 12px;font-size:12px}
.nav{display:flex;gap:6px;align-items:center;color:var(--tx);text-decoration:none;padding:6px 8px;border-radius:6px;font-size:13px}.nav:hover{background:var(--line)}
.nav b{color:var(--acc);width:18px}.cnt{margin-left:auto;color:var(--mute);font-size:11px}.nav.done .cnt{color:var(--ok)}
main{padding:20px 28px;max-width:1280px}section{margin-bottom:40px;scroll-margin-top:12px}
h2{font-size:18px;margin:0 0 12px;border-bottom:1px solid var(--line);padding-bottom:8px}h2 small{display:block;color:var(--mute);font-weight:400;font-size:12px;margin-top:2px}
.row{display:grid;grid-template-columns:480px 1fr 150px;gap:16px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--panel);margin-bottom:10px}
.art img,.noimg{width:480px;height:270px;object-fit:cover;border-radius:6px;display:block;background:#000}.noimg{display:grid;place-items:center;color:var(--mute)}
h3{margin:0 0 4px;font-size:16px}h3 em{color:var(--mute);font-weight:400;font-size:12px;margin-left:6px}p{margin:0 0 6px}
dl{margin:0;display:grid;grid-template-columns:72px 1fr;gap:2px 8px;font-size:12px}dt{color:var(--mute)}dd{margin:0}
.pal{display:flex;gap:4px;margin-top:6px}.pal i{width:22px;height:10px;border-radius:2px;border:1px solid var(--line)}
.verdict{display:flex;flex-direction:column;gap:6px}.verdict button{background:transparent;color:var(--tx);border:1px solid var(--line);border-radius:6px;padding:6px;cursor:pointer;font:inherit}
.verdict button:focus-visible,.verdict input:focus-visible,#submit:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.verdict button[aria-pressed=true][data-v=build]{background:var(--ok);color:#06120a;border-color:var(--ok)}
.verdict button[aria-pressed=true][data-v=maybe]{background:var(--warn);color:#161000;border-color:var(--warn)}
.verdict button[aria-pressed=true][data-v=drop]{background:var(--bad);color:#190606;border-color:var(--bad)}
.verdict input{background:var(--bg);border:1px solid var(--line);color:var(--tx);border-radius:6px;padding:6px;font:inherit}
.bar{position:sticky;bottom:0;display:flex;gap:10px;align-items:center;padding:12px;background:var(--panel);border-top:1px solid var(--line)}
.bar textarea{flex:1;background:var(--bg);border:1px solid var(--line);color:var(--tx);border-radius:6px;padding:6px;font:inherit;height:40px}
#submit{background:var(--acc);color:#04121f;border:0;border-radius:6px;padding:10px 18px;font:inherit;font-weight:600;cursor:pointer}
@media(max-width:1000px){body{grid-template-columns:1fr}aside{position:static;height:auto}.row{grid-template-columns:1fr}.art img,.noimg{width:100%;height:auto;aspect-ratio:16/9}}
</style></head><body>
<aside><h1>Poof showcase concepts</h1><p>${data.length} genres, ${data.reduce((n, g) => n + g.concepts.length, 0)} concepts, shown as target gameplay screenshots (generated mock-ups, not a running build). Mark each, then send the whole batch once.</p>${nav}</aside>
<main>${rows}<div class="bar"><textarea id="comment" placeholder="batch comment (optional)" aria-label="Batch comment"></textarea><span id="tally"></span><button id="submit" type="button">Send verdicts (download verdicts.json)</button></div></main>
<script>
const KEY='poof-showcase-verdicts-v1';const state=JSON.parse(localStorage.getItem(KEY)||'{}');
const rows=[...document.querySelectorAll('.row')];
function paint(){rows.forEach(r=>{const s=state[r.dataset.id]||{};r.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(s.v===b.dataset.v)));r.querySelector('input').value=s.note||''});
 document.querySelectorAll('.cnt').forEach(c=>{const g=c.dataset.g;const rs=rows.filter(r=>r.dataset.id.startsWith(g+'--'));const n=rs.filter(r=>state[r.dataset.id]?.v).length;c.textContent=n+'/'+rs.length;c.parentElement.classList.toggle('done',n===rs.length)});
 const all=rows.filter(r=>state[r.dataset.id]?.v).length;document.getElementById('tally').textContent=all+'/'+rows.length+' judged'}
rows.forEach(r=>{r.querySelectorAll('button').forEach(b=>b.onclick=()=>{const s=state[r.dataset.id]=state[r.dataset.id]||{};s.v=s.v===b.dataset.v?undefined:b.dataset.v;save()});
 r.querySelector('input').oninput=e=>{(state[r.dataset.id]=state[r.dataset.id]||{}).note=e.target.value;localStorage.setItem(KEY,JSON.stringify(state))}});
function save(){localStorage.setItem(KEY,JSON.stringify(state));paint()}
document.getElementById('submit').onclick=()=>{const out={submittedAt:new Date().toISOString(),comment:document.getElementById('comment').value,verdicts:rows.map(r=>({id:r.dataset.id,verdict:state[r.dataset.id]?.v||null,note:state[r.dataset.id]?.note||''}))};
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(out,null,2)],{type:'application/json'}));a.download='verdicts.json';a.click()};
paint();
</script></body></html>`;
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('wrote', path.join(out, 'index.html'), data.length, 'genres');
