/* Everything around the picture: loading, scroll, the words, the pinned labels, choices, phones, reduced motion.
   Lifted from the Crate prototype's story.js. Behaviour is unchanged; what changed for the port:
   - it runs inside a page that React mounts and unmounts, so startStory() returns a dispose() that cancels the
     frame loop and tweens, removes every listener, stops the tune and releases the WebGL context;
   - the art is loaded from webp files listed in artManifest.json, in the same two stages (boot, then rest);
   - the hand-over sheet is the shelf's agent dialog (openAgent), not a dialog of its own;
   - with no WebGL2 (or a failed boot) the page goes to Ink to Life instead of the prototype's still prints. */
import artManifest from './artManifest.json';
import { PANELS, Stage, type TexSource } from './engine';
import * as K from './paperInk';
import { END, HEROES, NEEDS, P, cl, createScenes, lerp, stageT, type PickKind } from './scenes';
import { createTune } from './tune';
import { ART_BY_CHAPTER, ART_CHAPTER, CHAPTER_BOUNDS, artSize, chapterAt, wantedChapter, type ArtSize } from './artPlan';
import { PHONE_PATH, takeProbe } from './deviceSplit';
import { budgetOf, createGovernor, pinnedTier, type Tier } from './fidelity';

interface ArtEntry { set: number; l: string; s: string; lw: number; lh: number; sw: number; sh: number }
const ART: Record<string, ArtEntry> = artManifest;

/* when each set of words is on, and where a jump lands */
const CUES: Record<string, [number, number]> = { title: [-1, 4.4], 1: [12.2, 20.4], m1: [22.8, 29.5], m2: [31.2, 38], m3: [39.8, 46.5], 2: [57.5, 66.6], lore: [68.2, 79.6], cast: [81.2, 93.9], art: [95.6, 108.6], aud: [110, 122.6], sys: [124, 136.6], 3: [146, 154.4], boss: [155.6, 198.6], sword: [204.2, 214], quest: [214.6, 224], choice: [224.6, 233.4], 4: [242.6, 264.8], web: [284, 297.2], steam: [305.5, 321.6], 6: [334.5, 346.2], end: [353, 361] };
const REST: Record<string, number> = { title: 1.5, 1: 18.4, m1: 27.6, m2: 36.2, m3: 44.6, 2: 64, lore: 78.3, cast: 92.9, art: 107, aud: 121, sys: 134.4, 3: 153.4, sword: 212.4, quest: 222.4, choice: 231.6, 4: 262, web: 292, steam: 318.4, 6: 344.4, end: END };
for (let i = 0; i < 6; i++) REST['boss' + i] = stageT(i) + 1.1; REST.boss = REST.boss0;
const CHAPTERS = CHAPTER_BOUNDS.slice(0, -1).map((a, i) => [a, CHAPTER_BOUNDS[i + 1]]);
const CHAPTER_REST = ['1', '2', '3', '4', 'web', '6', 'end'];
const STOPS = Object.entries(REST).filter(([k]) => k !== 'boss').map(([k, v]) => (k === 'cast' ? 90.6 : v)).sort((a, b) => a - b);
const STAGE_LINES = ['Why it lives in your world.', 'Rough shapes, many of them.', 'The drawing everyone builds from.', 'A model you can turn around.', 'It moves, frame by frame.', 'It finds its voice.'];
/** Classes and attributes the story puts on <html>; removed again on dispose. */
const HTML_CLASSES = ['tall', 'snug', 'short', 'calm', 'ready', 'full', 'warm', 'flat'];

/** The scroll stops of the story (exported for the port's tests and measurement scripts). */
export const STORY_STOPS: readonly number[] = STOPS;

export interface StoryOptions {
  /** The page's own wrapper (`.crate`): every caption, pin and control is looked up inside it. */
  root: HTMLElement;
  /** An empty element the WebGL canvas (`#picture`) is created in, so every mount gets a fresh context. */
  host: HTMLElement;
  /** Opens the shelf's agent dialog. */
  openAgent: () => void;
}

/** A per-element record of what was last written to it (the prototype kept these as expando fields). */
interface AtRec { el: HTMLElement; at: number; v?: boolean }
interface CapRec { el: HTMLElement; id: string; on?: boolean; at: AtRec[] | null }
interface PinRec { el: HTMLElement; pin: string; in: number[]; on?: boolean; w: number; h: number }

const DEAD = Symbol('disposed');

export function startStory({ root: scope, host, openAgent }: StoryOptions): () => void {
  const $ = <E extends Element = HTMLElement>(s: string, r: ParentNode = scope) => r.querySelector<E>(s), $$ = <E extends Element = HTMLElement>(s: string, r: ParentNode = scope) => [...r.querySelectorAll<E>(s)];
  const crate = createScenes();
  const { S, pose, buildKeys, NOMINAL, FIT, setKnots } = crate;
  const root = document.documentElement;
  const canvas = takeProbe() ?? document.createElement('canvas'); canvas.id = 'picture'; canvas.setAttribute('aria-hidden', 'true'); host.append(canvas);
  const tune = createTune();

  /* ---------- the port's teardown: every listener, frame and timer is registered here ---------- */
  let dead = false, raf = 0, jobRaf = 0;
  const offs: (() => void)[] = [], imgs: HTMLImageElement[] = [], timers: ReturnType<typeof setTimeout>[] = [];
  const on = <T extends EventTarget>(t: T, type: string, fn: (e: never) => void, o?: AddEventListenerOptions) => { const h = fn as EventListener; t.addEventListener(type, h, o); offs.push(() => t.removeEventListener(type, h, o)); };
  const alive = () => { if (dead) throw DEAD; };
  const frame = () => new Promise<void>((r) => { jobRaf = requestAnimationFrame(() => r()); });

  { const k: [number, string][] = []; for (const c of $$('.cap')) { const id = c.dataset.cap || '', [a, b] = CUES[id]; k.push([Math.max(0, a + (id === 'title' ? 1 : .6)), id], [Math.min(END, b - .6), id]); if (!NOMINAL[id]) NOMINAL[id] = [56, 440]; FIT[id] = [1, 0]; } setKnots(k.sort((a, b) => a[0] - b[0])); }

  function measure(h: number, full: number) {
    for (const c of $$('.cap')) {
      const id = c.dataset.cap || '', [a, b] = NOMINAL[id], top = h - parseFloat(getComputedStyle(c).bottom) - c.offsetHeight - 8, head = 56;
      FIT[id] = [cl((b - a) / 844 / Math.max(.16, (top - head) / full), .9, 2.1) * (h < 740 && /^(3|sword|quest|choice)$/.test(id) ? 1.12 : 1), ((a + b) / 844) - ((head + top) / full)];
    }
  }

  /* ---------- boot: the opening first, the rest of the art while you read it ---------- */
  const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); imgs.push(i); i.onload = () => (i.decode ? i.decode().then(() => ok(i), () => ok(i)) : ok(i)); i.onerror = no; i.src = src; });
  /* a drawing is decoded off the main thread (createImageBitmap); an image element is the fallback */
  type Pic = HTMLImageElement | ImageBitmap;
  const decode = async (src: string): Promise<Pic> => {
    if (typeof createImageBitmap === 'function') {
      try { const r = await fetch(src); if (r.ok) return await createImageBitmap(await r.blob(), { premultiplyAlpha: 'premultiply' }); } catch { /* the element path below tells the truth about a real failure */ }
    }
    return load(src);
  };
  /* the size of drawing this screen is worth: by the pixels it really renders, never by the window alone */
  let artSz: ArtSize = 'l';
  const url = (n: string) => (artSz === 's' ? ART[n].s : ART[n].l);
  const artCache = new Map<string, Promise<Pic>>();
  const fetchArt = (n: string): Promise<Pic> => {
    let p = artCache.get(n);
    if (!p) { p = decode(url(n)); artCache.set(n, p); p.catch(() => undefined); } /* awaited where it is used; this only keeps an early failure from reading as unhandled */
    return p;
  };
  /* frames just after a texture went up are late for a reason no tier can fix, so they do not count toward the tier */
  let stage3d: Stage, loadedTo = -1, wantTo = 0, streaming = false, uploadFrames = 0;
  const hasArt = (n: string) => !!stage3d.tex[n], failed = new Set<string>();
  /* one drawing onto the GPU; the bitmap is released straight after (the GPU holds the copy) */
  function upload(n: string, p: Pic) {
    if (hasArt(n)) return;
    uploadFrames = 2; stage3d.texture(n, p);
    if (n === 'ship') S.shipAsp = stage3d.tex.ship.asp;
    if ('close' in p) p.close();
  }
  /* the next chapters' drawings, in story order, one texture per frame so the reader's scroll never stalls */
  async function stream() {
    if (streaming) return; streaming = true;
    try {
      while (loadedTo < wantTo) {
        const c = loadedTo + 1, names = ART_BY_CHAPTER[c];
        names.forEach(fetchArt);
        for (const n of names) { let p: Pic; try { p = await fetchArt(n); } catch { alive(); failed.add(n); continue; } alive(); if (!hasArt(n)) { upload(n, p); await frame(); alive(); } }
        loadedTo = c; dirty = true; kick();
      }
    } catch (e) { if (e !== DEAD && !dead) throw e; } finally { streaming = false; }
  }
  /** Asks for every chapter up to `c` (never fewer than already asked). */
  const want = (c: number) => { if (c > wantTo) wantTo = c; if (loadedTo >= 0 && loadedTo < wantTo) void stream(); };
  /** A drawing the picture needs right now that has not arrived: fetch it ahead of its chapter's turn. */
  function ensure(n: string) {
    if (hasArt(n)) return;
    want(ART_CHAPTER[n] ?? 0);
    void fetchArt(n).then((p) => { if (!dead) { upload(n, p); dirty = true; kick(); } }, (): void => { failed.add(n); });
  }
  /** The drawings in this frame that are not on the GPU yet (art only; the drawn textures are made at boot). */
  const missing = (f: { sprites: { img: string; h: number; alpha?: number }[] }) => { let m = false; for (const s of f.sprites) if (s.h > .012 && (s.alpha === undefined || s.alpha > .004) && ART[s.img] && !hasArt(s.img) && !failed.has(s.img)) { ensure(s.img); m = true; } return m; };
  const letter = (c: string, col: string, as: string, size: number) => { const l = K.letter(c, col, size); stage3d.texture('L' + as, l); S.adv[as] = l.adv; S.capH[as] = l.capH; S.ratio[as] = l.ratio; };

  async function boot() {
    S.small = Math.min(innerWidth, innerHeight) < 600; buildKeys();
    { const cw0 = innerWidth, ch0 = innerHeight, d0 = Math.min(devicePixelRatio || 1, 2, Math.sqrt(6.2e6 / (cw0 * ch0))); artSz = S.small ? 's' : artSize(Math.max(cw0, ch0) * d0, new URLSearchParams(location.search).get('art')); }
    S.shipAsp = artSz === 's' ? ART.ship.sw / ART.ship.sh : ART.ship.lw / ART.ship.lh;
    stage3d = new Stage(canvas);
    const first = ART_BY_CHAPTER[0], got0 = first.map(fetchArt);
    await Promise.all([document.fonts.load('40px Anton', 'WHAT'), document.fonts.load('700 20px Space', 'WHAT')]); alive();
    const logo = await load('/art/poof.svg').catch(() => null); alive();
    const got = await Promise.all(got0); alive();
    const crate = got[first.indexOf('crate')];
    first.forEach((n, i) => { if (n !== 'crate') upload(n, got[i]); });
    stage3d.texture('crate', crate);
    stage3d.texture('crateFront', K.crateSide(crate, 'front', logo)); stage3d.texture('crateSide', K.crateSide(crate, 'side'));
    if ('close' in crate) crate.close();
    loadedTo = 0;
    root.dataset.tier = String(tier); stage3d.lite = B.shader; S.ambient = B.ambient; thin(B.warm);
    stage3d.texture('plan', K.plan(planPpu()), { raw: true });
    S.adv = {}; S.capH = {}; S.ratio = {}; const size = S.small ? 260 : 620;
    for (const c of 'WHAT') letter(c, K.PAPER, c, size); for (const c of 'DOES') letter(c, K.YEL, c, size);
  }
  /* the drawn textures, one per frame so the opening never stutters; the chapters' drawings stream beside them */
  async function rest() {
    const sm = S.small, jobs: (() => void)[] = [], tex = (n: string, f: () => TexSource) => jobs.push(() => stage3d.texture(n, f()));
    for (const c of 'FRE') jobs.push(() => letter(c, K.PAPER, c === 'E' ? 'e' : c, sm ? 220 : 520));
    tex('window', () => K.browser(sm ? 900 : 1700)); tex('mark', () => K.stamp('CHECKED', sm ? 120 : 260, K.RED)); tex('kept', () => K.kept(sm ? 120 : 260));
    tex('mod0', () => K.board(sm ? 512 : 1100, 0)); tex('mod1', () => K.board(sm ? 512 : 1100, 1));
    for (let n = 0; n < 4; n++) (NEEDS[n].names || []).forEach((t, i) => tex('sg' + n + i, () => K.sign(i + 1, t, sm ? 64 : 120, 1)));
    for (const k of ['Fight', 'Story', 'Coins', 'Pass', 'Fail']) tex('t' + k, () => K.tile(sm ? 128 : 256, k.toLowerCase()));
    tex('gearY', () => K.gear(sm ? 256 : 512, 12, K.YEL)); tex('gearW', () => K.gear(sm ? 256 : 400, 9, K.PAPER)); tex('gearR', () => K.gear(sm ? 256 : 512, 12, K.RED));
    tex('barY', () => K.bar(K.YEL)); tex('barR', () => K.bar(K.RED)); tex('barW', () => K.bar(K.PAPER)); [.40, .70, 1].forEach((k, i) => tex('arc' + i, () => K.arc(k, sm ? 400 : 900)));
    tex('rope', () => K.rope()); tex('ring', () => K.ring(sm ? 128 : 300));
    const run = async (j: (() => void)[]) => { for (const f of j) { alive(); uploadFrames = 2; f(); await frame(); } };
    want(Math.max(1, wantedChapter(S.target))); /* the drawings stream in beside the drawn textures */
    await run(jobs);
    while (loadedTo < Math.min(1, wantTo)) { await new Promise<void>((r) => { timers.push(setTimeout(r, 40)); }); alive(); } /* chapters 1 and 2 are in before the story counts as ready */
    S.full = true; dirty = true;
    /* the browser also paints every set of words once, unseen, so no chapter opens with a hitch */
    root.classList.add('warm'); await new Promise<void>((r) => { timers.push(setTimeout(r, 120)); }); alive(); root.classList.remove('warm'); root.classList.add('full');
  }

  /* ---------- the words ---------- */
  const caps: CapRec[] = $$('.cap').map((el) => ({ el, id: el.dataset.cap || '', at: null }));
  const segs = $$('.rail [data-ch]').map((el) => ({ el, c: undefined as boolean | undefined }));
  const pins: PinRec[] = $$('[data-pin]').map((el) => ({ el, pin: el.dataset.pin || '', in: (el.dataset.in || '').split(',').map(Number), w: 0, h: 0 }));
  const roomTag = $('#room-tag'), chips = $$('.stages a').map((el) => ({ el, s: undefined as string | undefined })), line = $('#stage-line');
  let frameNow: string | null = null, stageNow = -1, roomTagS = '';
  function words(T: number) {
    let now: string | null = null;
    for (const c of caps) {
      const [a, b] = CUES[c.id], isOn = T >= a && T < b;
      if (isOn) now = c.id;
      if (c.on !== isOn) { c.on = isOn; c.el.classList.toggle('on', isOn); c.el.classList.toggle('past', T >= b); c.el.inert = !isOn; }
      if (isOn) for (const e of c.at || (c.at = $$('[data-at]', c.el).map((el): AtRec => ({ el, at: Number(el.dataset.at) })))) { const v = S.calm || T >= e.at; if (e.v !== v) { e.v = v; e.el.classList.toggle('in', v); } }
    }
    segs.forEach((s, i) => { const [a, b] = CHAPTERS[i], f = P(T, a, b), cur = T >= a && (T < b || i === 6); s.el.style.setProperty('--f', f.toFixed(4)); if (s.c !== cur) { s.c = cur; if (cur) s.el.setAttribute('aria-current', 'step'); else s.el.removeAttribute('aria-current'); } });
    if (now === 'boss') { let k = 0; while (k < 5 && T >= stageT(k + 1) - 3.4) k++; if (k !== stageNow) { stageNow = k; if (line) line.textContent = STAGE_LINES[k]; } chips.forEach((c, i) => { const st = i === k ? 'now' : T > stageT(i) + 3.4 ? 'done' : ''; if (c.s !== st) { c.s = st; c.el.className = st; } }); }
    const tone = T < 52 ? 'red' : T < 143 ? 'ink' : T < 238 ? 'paper' : T < 275 ? 'red' : T < 329 ? 'yellow' : T < 350 ? 'ink' : 'yellow'; if (root.dataset.tone !== tone) root.dataset.tone = tone;
    if (now !== frameNow) { frameNow = now; root.dataset.frame = now || 'between'; }
  }
  function labels(T: number, cw: number, ch: number) {
    for (const e of pins) {
      const q = S.pins[e.pin], isOn = !!q && T >= e.in[0] && T < e.in[1];
      if (e.on !== isOn) { e.on = isOn; e.el.classList.toggle('in', isOn); if (isOn) { e.w = e.el.offsetWidth / 2; e.h = e.el.offsetHeight; } }
      if (isOn) {
        const p = stage3d.project(q[0], q[1], q[2], cw, ch), say = e.el.classList.contains('say') || q[3], top = S.tall ? (innerHeight < 740 ? 46 : 62) : ch < 560 ? 34 : 84, left = S.tall || T > 52 ? 10 : cw * (ch < 560 ? .45 : .02);
        const qa = S.pins['art' + S.sel.art], a = e.pin.slice(0, 3) === 'art' && cw < 380 && qa ? stage3d.project(qa[0], qa[1], qa[2], cw, ch) : p;
        e.el.style.transform = `translate(${cl(a[0] + (p[0] - a[0]) * 1.7, e.w + left, (T > 57 && T < 137 && !S.tall ? cw * .665 : cw) - e.w - 10).toFixed(1)}px,${cl(p[1], say ? top + e.h + 14 : 0, ch).toFixed(1)}px) translate(-50%,${say ? '-100%' : '0'})`;
      }
    }
    const id = T > 56.5 && T < 67 ? S.hovId : null;
    if (id && roomTag) {
      const panel = PANELS.find((p) => p.id === id);
      if (!panel) return;
      const r = panel.r, p = stage3d.project((r[0] + r[2]) / 2, .1, r[1] + .1, cw, ch), st = id === 'vision' ? (T > 66.4 ? 'checked' : 'under way') : 'open';
      const s = `${id}|${st}`;
      if (roomTagS !== s) { roomTagS = s; const b = document.createElement('b'); b.textContent = id; roomTag.replaceChildren(b, ` ${st}`); }
      roomTag.classList.add('in'); roomTag.style.transform = `translate(${cl(p[0], 90, cw - 90).toFixed(1)}px,${cl(p[1], 70, ch - 60).toFixed(1)}px) translate(-50%,0)`;
    } else if (roomTag) roomTag.classList.remove('in');
  }

  /* ---------- scroll, resize, loop ---------- */
  const warm = [8, 16, 24, 32, 40, 60, 76, 92, 104, 118, 132, 152, 168, 184, 194, 212, 222, 231, 256, 280, 292, 316, 342, 358];
  let sharp = false, last = 0, restT = 0, dirty = true, cw = 1, ch = 1;
  /* fidelity tier: one ordinal, one budget table (./fidelity.ts); measured from the frames the reader gets, or pinned with ?tier= */
  const gov = createGovernor();
  const pin = pinnedTier(new URLSearchParams(location.search).get('tier'));
  let tier: Tier = pin ?? 0, B = budgetOf(tier);
  if (pin !== null) gov.pin(pin);
  const planPpu = () => Math.min(S.small ? 250 : B.planPpu, Math.floor((stage3d.gl.getParameter(stage3d.gl.MAX_TEXTURE_SIZE) as number) / 6.4));
  /** Keeps `n` of the warm-up frames, spread over the story. */
  const thin = (n: number) => { if (n >= warm.length) return; const all = warm.splice(0); for (let i = 0; i < n; i++) warm.push(all[Math.floor((i + .5) * all.length / n)]); };
  /** A new tier: every costly knob reads the budget again. The floor plan is re-drawn smaller or larger in place (same GL texture, swapped between two frames), so nothing flashes. */
  function applyTier(t: Tier) {
    tier = t; B = budgetOf(t); root.dataset.tier = String(t); stage3d.lite = B.shader; S.ambient = B.ambient; sharp = false; size();
    stage3d.texture('plan', K.plan(planPpu()), { raw: true }); if (warm.length > B.warm) thin(B.warm);
    /* resizing clears the canvas, so the new tier is printed in the same task: no blank frame between the two sizes */
    { const f = pose(S.T, S.intro, S.time, canvas.width / canvas.height); if (!missing(f)) stage3d.draw(f); }
    dirty = true; poke();
  }
  const track = () => Math.max(1, root.scrollHeight - innerHeight);
  /* with motion off, the scroll turns pages: every stop gets the same stretch */
  const toT = (f: number) => (S.calm ? STOPS[Math.min(STOPS.length - 1, Math.floor(f * STOPS.length))] : f * END);
  const toF = (T: number) => { if (!S.calm) return T / END; let i = 0; STOPS.forEach((v, k) => { if (Math.abs(v - T) < Math.abs(STOPS[i] - T)) i = k; }); return i === 0 ? 0 : i === STOPS.length - 1 ? 1 : (i + .5) / STOPS.length; };
  const read = () => { S.target = toT(cl(scrollY / track())); want(wantedChapter(S.target)); dirty = true; poke(); };
  function size() {
    cw = canvas.clientWidth; ch = canvas.clientHeight; const full = Math.min(devicePixelRatio || 1, B.dprCap, Math.sqrt(B.maxPixels / (cw * ch))), dpr = full * (sharp ? 1 : B.scale);
    const w = Math.max(2, Math.round(cw * dpr)), h = Math.max(2, Math.round(ch * dpr)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    S.tall = cw / ch < .85; root.classList.toggle('tall', S.tall); root.classList.toggle('snug', S.tall && innerHeight < 740); root.classList.toggle('short', !S.tall && innerHeight < 560); if (S.tall) measure(innerHeight, ch); S.ppx = dpr * cl(Math.min(cw, ch * 1.4) / 1250, .62, 2); pins.forEach((e) => (e.on = undefined)); dirty = true;
  }
  const ease = (o: Record<string, number>, k: string, g: number, rate: number, dt: number) => { const c = o[k] || 0; if (c === g) return; o[k] = S.calm ? g : Math.abs(g - c) < .01 ? g : c + (g - c) * (1 - Math.exp(-dt * rate)); dirty = true; };
  /* The picture rests when nothing is changing: after REST_AFTER seconds without input, once every glide has landed,
     the ambient motion (wings, notes, circling cut-outs) holds its last phase and the frame loop stops. Any input
     wakes it, and the ambient clock (S.time) carries on from where it stopped, so nothing jumps. */
  const REST_AFTER = 2.4;
  let idle = 0, started = false, stepping = false;
  function kick() { if (started && !stepping && !raf && !dead) { last = performance.now(); raf = requestAnimationFrame(loop); } }
  function poke() { idle = 0; kick(); }
  function loop(now: number) {
    raf = 0;
    if (dead) return;
    const dt0 = Math.min(.05, Math.max(0, now - last) / 1000);
    if (document.hidden) { last = now; return; } /* no frames while hidden; visibilitychange wakes it */
    stepping = true; let busy: boolean; try { busy = step(now); } finally { stepping = false; }
    idle += dt0;
    if (busy || idle < REST_AFTER) raf = requestAnimationFrame(loop);
  }
  /** One frame of the story; returns true while something is still changing (a glide, an intro, a pick, loading). */
  function step(now: number): boolean {
    let busy = !S.full;
    const t0 = S.T, raw = now - last; last = now; const dt = Math.min(.05, raw / 1000);
    const goal = S.target;
    if (S.T !== goal) busy = true;
    if (S.calm) { if (S.T !== goal) { S.T = goal; dirty = true; } } else { const d = goal - S.T; S.T = Math.abs(d) < .006 ? goal : S.T + d * (1 - Math.exp(-dt * (S.touch ? 15 : 8))); }
    if (S.introOn) { busy = true; S.intro += dt; if (S.calm || S.target > 1.2 || S.intro > 2.6) { S.intro = 9; S.introOn = false; } }
    S.time += dt; S.beat = tune.playing ? (S.beat || 0) + dt : 0; if (tune.playing && (S.T < 106 || S.T > 125)) tune.stop();
    if (tune.playing) busy = true;
    for (const k of Object.keys(S.sw) as PickKind[]) S.sw[k].forEach((v, i) => { const g = i === S.sel[k] ? 1 : 0; if (v !== g) { S.sw[k][i] = S.calm ? g : cl(v + Math.sign(g - v) * dt * 2.4); dirty = true; busy = true; } });
    for (const p of PANELS) { const c = S.hov[p.id] || 0; ease(S.hov, p.id, p.id === S.hovId ? 1 : 0, 12, dt); if (c !== (S.hov[p.id] || 0)) busy = true; }
    { const g = S.hxT === null ? (S.sel.hero - 1) * .61 : S.hxT; const hx = S.hx; S.hx = S.calm || Math.abs(g - hx) < .0005 ? g : hx + (g - hx) * (1 - Math.exp(-dt * 10)); if (S.hx !== hx) busy = true; if (S.tap < 1) { S.tap = Math.min(1, S.tap + dt * 2.6); dirty = true; busy = true; } }
    if (S.hop < 1) { S.hop = Math.min(1, S.hop + dt * 1.7); dirty = true; busy = true; }
    { const gx = S.calm ? 0 : S.mx, gy = S.calm ? 0 : S.my; const px = S.px, py = S.py; S.px = Math.abs(gx - px) < .0005 ? gx : px + (gx - px) * .06; S.py = Math.abs(gy - py) < .0005 ? gy : py + (gy - py) * .06; if (S.px !== px || S.py !== py) busy = true; }
    if (S.calm && !dirty) return busy;
    /* a weak machine moves in fewer pixels and, once the reader stops, gets one full-resolution print of the picture */
    if (B.scale < 1) {
      const moving = dirty || S.introOn || Math.abs(goal - S.T) > .02; restT = moving ? 0 : restT + dt;
      if (sharp && moving) { sharp = false; size(); }
      if (sharp) return busy;
      busy = true;
      if (!moving && restT > .22) { sharp = true; size(); }
    }
    dirty = false;
    /* every scene is drawn once behind the current one, so nothing stutters the first time it appears */
    if (S.full && !S.calm) { const i = warm.findIndex((w) => chapterAt(w) <= loadedTo); if (i >= 0) { busy = true; const f = pose(warm.splice(i, 1)[0], 9, S.time, canvas.width / canvas.height); if (!missing(f)) stage3d.draw(f); } }
    /* a drawing that has not arrived is never drawn as a hole: the picture (and its words) hold the last whole frame until it is in */
    const nowF = pose(S.T, S.intro, S.time, canvas.width / canvas.height);
    if (missing(nowF)) { dirty = true; return true; }
    stage3d.draw(nowF);
    words(S.T); labels(S.T, cw, ch);
    /* the tier follows the frames the reader gets while the picture moves: lighter quickly, back up slowly */
    if (uploadFrames > 0) uploadFrames--;
    else if (S.full && pin === null && (S.T !== t0 || S.T !== goal)) { const next = gov.frame(raw); if (next !== null) applyTier(next); }
    return busy;
  }

  let tween = 0;
  /** Says where a jump leads: the picture and the words change without the focus moving, so nothing else would. */
  const place = $('#place');
  const announce = (T: number) => { const c = caps.find(({ id }) => T >= CUES[id][0] && T < CUES[id][1]), h = c && $('h1,h2,h3', c.el); if (place && h) place.textContent = (h.textContent || '').replace(/\s+/g, ' ').trim(); };
  function go(T: number) {
    const y = toF(T) * track(); want(wantedChapter(T)); announce(T);
    if (S.calm) { scrollTo(0, y); return; }
    const from = scrollY, t0 = performance.now(), dur = 650 + Math.min(3400, Math.abs(y - from) / innerHeight * 330), id = ++tween;
    const step = (n: number) => { if (id !== tween || dead) return; const k = cl((n - t0) / dur); scrollTo(0, lerp(from, y, k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2)); if (k < 1) requestAnimationFrame(step); };
    step(t0);
  }
  const stopTween = () => { tween++; };

  const motion = $<HTMLButtonElement>('#motion');
  function setCalm(v: boolean) { poke(); const T = S.T; S.calm = v; root.classList.toggle('calm', v); if (motion) { motion.setAttribute('aria-pressed', String(!v)); const s = $('#motion-is'); if (s) s.textContent = v ? 'off' : 'on'; } caps.forEach((c) => { c.on = undefined; (c.at || []).forEach((e) => (e.v = undefined)); }); if (root.classList.contains('ready')) scrollTo(0, toF(T) * track()); read(); }

  const ANSWER: Record<PickKind, (i: number) => string> = { hero: (i) => `The ${HEROES[i]} is in. Look out for them in every chapter.`, art: (i) => `${['Codex', 'Higgsfield', 'Leonardo AI'][i]} stays. The others wait in the drawer.`, aud: (i) => `${['ElevenLabs', 'Codex'][i]} stays. Mix in the other any time.` };
  const picks = Object.fromEntries($$('.pick').map((p) => [p.dataset.kind || '', { b: $$('[role=radio]', p), a: $('.answer', p) }])) as Record<PickKind, { b: HTMLElement[]; a: HTMLElement | null }>;
  function choose(kind: PickKind, i: number, byHand: boolean) {
    S.sel[kind] = i; S.picked[kind] = S.picked[kind] || byHand; dirty = true; poke();
    const pk = picks[kind]; if (!pk) return;
    pk.b.forEach((b, j) => { b.setAttribute('aria-checked', String(j === i)); b.tabIndex = j === i ? 0 : -1; });
    if (!byHand || !pk.a) return; const st = $('.st', pk.a); pk.a.textContent = ANSWER[kind](i); if (st) pk.a.prepend(st);
    if (kind === 'hero') { S.tap = 0; if (S.T > 91) S.hop = 0; }
    if (kind === 'aud' && tune.playing) tune.play(i);
  }
  function listen() { const b = $<HTMLButtonElement>('#listen'); if (!b) return; const set = (v: boolean) => { b.classList.toggle('playing', v); b.textContent = v ? 'Stop the tune' : 'Play the tune'; }; tune.onstop = () => set(false); on(b, 'click', () => { if (tune.playing) tune.stop(); else { tune.play(S.sel.aud); set(true); } }); }

  function wire() {
    ['wheel', 'touchstart', 'touchmove', 'keydown', 'pointerdown', 'pointermove'].forEach((e) => on(window, e, poke, { passive: true }));
    on(document, 'visibilitychange', () => { if (!document.hidden) poke(); });
    on(window, 'scroll', read, { passive: true }); on(window, 'resize', () => { size(); read(); });
    ['wheel', 'touchstart', 'keydown'].forEach((e) => on(window, e, stopTween, { passive: true }));
    on(window, 'touchstart', () => { S.touch = true; S.mx = S.my = 0; }, { passive: true });
    on(window, 'keydown', (e: KeyboardEvent) => {
      if (S.introOn) S.intro = Math.max(S.intro, 1.6);
      const t = e.target instanceof Element ? e.target : null;
      if ((t && t.closest('input,textarea,dialog')) || e.ctrlKey || e.metaKey || e.altKey) return;
      if ('123456'.includes(e.key)) go(REST[CHAPTER_REST[Number(e.key) - 1]]);
      if (!(t && t.closest('[role=radio]')) && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); go(e.key === 'ArrowRight' ? STOPS.find((v) => v > S.target + 1) ?? END : [...STOPS].reverse().find((v) => v < S.target - 1) ?? 0); }
    });
    $$('[data-go]').forEach((s) => on(s, 'click', (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); go(REST[s.dataset.go || '']); }));
    $$('[data-top]').forEach((b) => on(b, 'click', (e: MouseEvent) => { e.preventDefault(); go(0); }));
    for (const k of Object.keys(picks) as PickKind[]) picks[k].b.forEach((b, i, all) => { on(b, 'click', () => choose(k, i, true)); on(b, 'keydown', (e: KeyboardEvent) => { const d = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]; if (d) { e.preventDefault(); const n = (i + d + all.length) % all.length; choose(k, n, true); all[n].focus(); } }); });
    listen();
    const where = (e: MouseEvent) => { const p = stage3d.floor(e.clientX, e.clientY, cw, ch); if (!p) return null; const q = PANELS.find(({ r }) => p[0] > r[0] && p[0] < r[2] && p[1] > r[1] && p[1] < r[3]); return q ? { id: q.id, x: p[0], z: p[1] } : null; };
    /* the nearest thing in the picture you can act on */
    const target = (e: MouseEvent) => { let best = null, bd = 1; for (const h of S.hits) { const p = stage3d.project(h.x, h.y, h.z, cw, ch), q = stage3d.project(h.x, h.y + h.r, h.z, cw, ch), r = Math.hypot(q[0] - p[0], q[1] - p[1]) * 1.25, d = Math.hypot(e.clientX - p[0], e.clientY - p[1]) / Math.max(20, r); if (d < bd) { bd = d; best = h; } } return best; };
    on(window, 'pointermove', (e: PointerEvent) => {
      if (e.pointerType === 'touch') return; S.mx = e.clientX / innerWidth * 2 - 1; S.my = e.clientY / innerHeight * 2 - 1; const onPic = e.target === canvas; let cur = ''; S.hovId = S.hxT = null;
      if (onPic && S.T > 56 && S.T < 95) { const w = where(e); if (S.T < 67) S.hovId = w ? w.id : null; else if (S.T > 81 && w && w.id === 'cast') { cur = 'pointer'; S.hxT = cl(w.x, -.85, .85); } }
      if (onPic && (target(e) || S.T < 3)) cur = 'pointer'; canvas.style.cursor = cur;
    });
    on(canvas, 'click', (e: MouseEvent) => {
      if (S.T > 81 && S.T < 95) { const w = where(e); if (w && w.id === 'cast') choose('hero', w.x < -.33 ? 0 : w.x > .33 ? 2 : 1, true); return; }
      if (S.T < 3) { go(REST[1]); return; }
      const h = target(e); if (!h) return;
      if (h.kind === 'hop') { if (S.hop >= 1 && !S.calm) S.hop = 0; } else if (h.kind === 'mod') { if (S.T < 204) go(REST['boss' + h.i]); } else choose(h.kind, h.i, true);
    });
    if (motion) on(motion, 'click', () => setCalm(!S.calm));
    const mq = matchMedia('(prefers-reduced-motion: reduce)'); setCalm(mq.matches); on(mq, 'change', () => setCalm(mq.matches));
    /* the hand-over: every "#agent" link opens the shelf's agent dialog */
    $$('a[href="#agent"]').forEach((a) => on(a, 'click', (e: MouseEvent) => { e.preventDefault(); openAgent(); }));
    on(canvas, 'webglcontextlost', (e: Event) => { e.preventDefault(); location.reload(); });
  }

  /** The part an address names (`#c5`, `#lore`, `#boss3`), as the phone page honours it: the chapter links write the same names. */
  const follow = (atOnce: boolean) => {
    const h = location.hash.slice(1);
    if (h === 'agent') { openAgent(); return; }
    const T = REST[$$('a[data-go]').find((a) => a.getAttribute('href') === '#' + h)?.dataset.go ?? ''];
    if (T === undefined) return;
    if (atOnce) { stopTween(); want(wantedChapter(T)); scrollTo(0, toF(T) * track()); read(); } else go(T);
  };
  on(window, 'hashchange', () => follow(false));

  /** The opening's own line: the picture is on its way, or it is here and scrolling opens it. */
  const setLoading = (v: boolean) => { const l = $('#loading'), c = $('#scroll-cue'); if (l) l.hidden = !v; if (c) c.hidden = v; };
  const start = () => { choose('hero', 0, false); setLoading(false); root.classList.add('ready'); started = true; last = performance.now(); raf = requestAnimationFrame(loop); };
  /* the words and every control work from the first moment; a jump made while the art loads is where the picture opens */
  setLoading(true); wire(); size(); words(0); follow(true);
  boot().then(() => { alive(); size(); read(); stage3d.draw(pose(0, 9, 0, 1.7)); S.T = S.target; start(); return rest(); })
    .catch((e: unknown) => {
      if (e === DEAD || dead) return;
      /* no WebGL2, or the art did not load: Ink to Life tells the same story (the prototype showed still prints) */
      if (!root.classList.contains('ready')) location.replace(PHONE_PATH + location.hash);
    });

  return function dispose() {
    dead = true; tween++;
    cancelAnimationFrame(raf); cancelAnimationFrame(jobRaf);
    timers.forEach(clearTimeout);
    offs.splice(0).forEach((off) => off());
    tune.dispose();
    for (const i of imgs) { i.onload = i.onerror = null; i.removeAttribute('src'); }
    try { if (stage3d) stage3d.dispose(); } catch { /* the context may already be gone */ }
    canvas.remove();
    root.classList.remove(...HTML_CLASSES);
    delete root.dataset.tone; delete root.dataset.frame; delete root.dataset.tier;
  };
}
