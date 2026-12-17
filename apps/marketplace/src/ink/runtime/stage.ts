// The picture at any scroll position: the prototype's draw(), unchanged in its poses, curves and timings. It is
// called with a position in scenes; poseOf() turns that into the prototype's pose, so the two added scenes (9,
// 10) hold the shield blueprint's pose while their boards take the desk, with the big shield faded by sideOf().
import { LAST_SCENE, poseOf, sideOf } from '../scenes';
import { clamp, mix, pi, round, sin, cos, smooth } from './math';
import { BOSSES, CASTLES, CLOUDS, PEN, WINGS, sample } from './poses';

export interface StageDom {
  root: HTMLElement;
  art: Record<string, HTMLElement>;
  byId: (id: string) => HTMLElement | SVGElement;
  silk: HTMLCanvasElement;
  bot: HTMLImageElement;
  orbit: SVGPathElement;
  run: HTMLElement;
  articles: HTMLElement[];
  starts: number[];
  caseEl: HTMLElement;
  machine: HTMLElement;
}

export interface StageState {
  frame: number;
  mouseX: number;
  mouseY: number;
  impactStart: number;
  dodgeStart: number;
  /** True while the cat's eyes are shut (the loop never sleeps mid-blink). */
  blinking: boolean;
}

const MODES = ['craft', 'hub', 'full'] as const;

export function createStage(dom: StageDom, st: StageState, opts: { reduced: () => boolean; phone: () => boolean; turn: (scene: number) => void }) {
  const { art, root, byId } = dom;
  const ctx = dom.silk.getContext('2d');
  const style = (id: string) => (byId(id) as HTMLElement).style;
  let lastSilk = -1000;
  let prevS = -1;

  // All cutouts use a 1000 x 800 registration box. The origin of the robot is the steel point of its nib.
  // The pen can pivot without lifting off its mark.
  function place(id: string, x: number, y: number, scale: number, angle: number, alpha = 1, ax = 500, ay = 400) {
    const layer = art[id]!;
    if (alpha <= 0.001) {
      if (!layer.hidden) layer.hidden = true;
      return;
    }
    if (layer.hidden) layer.hidden = false;
    const opacity = String(round(alpha));
    if (layer.style.opacity !== opacity) layer.style.opacity = opacity;
    const offset = id === 'artist' && scale < 0.5 ? 'translate(' + round(x / 10) + '%,' + round(y / 8) + '%)' : 'translate3d(' + round(x / 10) + '%,' + round(y / 8) + '%,0)';
    layer.style.transform = offset + ' rotate(' + round(angle) + 'deg) scale(' + round(scale) + ') translate(' + -ax / 10 + '%,' + -ay / 8 + '%)';
  }

  const length = dom.orbit.getTotalLength();
  const path = Array.from({ length: 501 }, (_, i) => dom.orbit.getPointAtLength((length * i) / 500));
  function onCurve(frac: number): [number, number] {
    const index = clamp(frac) * 500;
    const a = path[Math.floor(index)]!;
    const b = path[Math.ceil(index)]!;
    const t = index % 1;
    return [mix(a.x, b.x, t), mix(a.y, b.y, t)];
  }

  // Keep the metal chassis rigid. Animate only the two lengths of loose cloth.
  function cloth(t: number, breeze: number) {
    const bot = dom.bot;
    if (!ctx || !bot.naturalWidth || !bot.complete || opts.reduced() || t - lastSilk < 41) return;
    lastSilk = t;
    const k = bot.naturalWidth / 1402;
    ctx.clearRect(0, 0, 550, 495);
    const lift = (x: number) => ((sin(x * 0.013 - t * 0.0045) * 13 + sin(x * 0.007 - t * 0.003) * 7 - breeze * 15) * x * x) / 302500;
    for (let x = 0; x < 550; x += 10) {
      const offset = lift(x);
      const h = x < 228 ? 370 : x < 300 ? 370 - (x - 228) * 0.24 : 351 - (x - 300) * 0.24;
      ctx.setTransform(1, (lift(x + 10) - offset) / 10, 0, 1, x, offset + 30);
      ctx.drawImage(bot, (852 + x) * k, 0, 10.45 * k, h * k, 0, 0, 10.45, h);
    }
    ctx.resetTransform();
    art.artist!.classList.add('rigged');
  }

  // Cut the near wing behind the shoulder (a clone of the drawing, clipped and pivoted).
  const cuts: { body: HTMLElement; blade: HTMLElement }[] = [];
  function wing(name: 'dragon' | 'phoenix') {
    const spec = WINGS[name];
    const body = art.guardian!.querySelector<HTMLElement>('.' + name)!;
    const blade = body.cloneNode(true) as HTMLElement;
    blade.classList.add('wing');
    const outline = (points: readonly (readonly [number, number])[]) => 'polygon(' + points.map(([x, y]) => x / 10 + '% ' + y / 8 + '%').join(',') + ')';
    blade.style.clipPath = outline([...spec.overlap, [1000, 0]]);
    blade.style.transformOrigin = spec.pivot;
    body.style.clipPath = outline([[0, 0], ...spec.edge, [1000, 800], [0, 800]]);
    body.before(blade);
    cuts.push({ body, blade });
    return blade;
  }
  const dragonWing = wing('dragon');
  const phoenixWing = wing('phoenix');

  function draw(s: number, t: number, velocity: number) {
    const p = poseOf(s);
    const side = sideOf(s);
    const still = opts.reduced();
    const phone = opts.phone();
    const float = still ? 0 : sin(t * 0.0018);
    const nod = still ? 0 : cos(t * 0.002);
    const px = still ? 0 : st.mouseX;
    const py = still ? 0 : st.mouseY;
    const pulse = (k: number, w = 1) => smooth(0, w, w - Math.abs(p - k));
    const a = clamp(p);
    const arc = sin(pi * a);
    const unfold = clamp(p - 1);
    const b = clamp(p - 2);
    const flight = sin(pi * b);
    const blue = pulse(7) + pulse(8);
    const map = pulse(2);
    const mist = map + blue + pulse(10);
    const hero = pulse(0) + pulse(3) + pulse(9) + pulse(13);
    const mode = root.dataset.mode;
    const phoenix = root.dataset.beast === 'phoenix';
    const current = Math.round(s);
    if (st.frame !== current) opts.turn(current);
    const launch = clamp(p - 12);

    // From the nib to the crate, then around the towers.
    const pen = sample(PEN, p);
    let [x, y, size, angle] = pen;
    const alpha = pen[4];
    if (p < 1) {
      x += arc * 92 + (phone ? 38 * (1 - a) : 0);
      y -= arc * 58;
      size -= arc * 0.115 + (phone ? 0.047 * (1 - a) : 0);
      angle -= 20 * arc;
    }
    const ink = smooth(0.14, 0.89, unfold);
    if (p > 1 && p < 2) {
      const [cx, cy] = onCurve(ink);
      const touch = smooth(0, 0.15, unfold);
      x = mix(x, cx, touch);
      y = mix(y, cy, touch) + sin(pi * unfold) * 2;
      angle += sin(pi * unfold) * 11;
    }
    place('artist', x + 108 * flight, y + float * 5 * a - 182 * flight, size - 0.026 * flight, angle + nod * 0.8 + px * 1.14 + py * 0.78 + 21 * flight, smooth(0.15, 0.83, alpha), 7, 794);
    if (size >= 0.49) cloth(t, velocity);
    else art.artist!.classList.remove('rigged');
    const blink = (t + 2370) % 4700 < 112 || (t + 1020) % 11400 < 110;
    if (st.blinking !== blink) {
      style('blink').display = blink ? 'block' : 'none';
      st.blinking = blink;
    }

    // Pack the three instruments under the lid, then give each a different arc.
    const lift = smooth(0.04, 0.77, p);
    const boxX = mix(phone ? 785 : 799, 493, lift) + px * 9;
    const boxY = mix(638, 609, lift) + float * 7 + unfold * 211;
    const boxW = mix(phone ? 0.261 : 0.315, 0.513, lift);
    const boxA = mix(-9, 2, lift) + nod * 1.5;
    const off = smooth(0.07, 0.61, unfold);
    place('crate', boxX, boxY, boxW, boxA, 1 - off, 500, 227);
    place('lid', boxX + arc * 120 + lift * 55, boxY - lift * 932, boxW * 1.023, boxA + lift * 42, 1 - smooth(0.63, 0.91, lift), 500, 267);
    (['book', 'hub', 'studio'] as const).forEach((id, i) => {
      const open = smooth(0.12 + i * 0.054, 0.75 + i * 0.086, p);
      const selected = mode === MODES[i];
      const sx = [203, 467, 755][i]!;
      const sy = [333, 212, 340][i]!;
      const u = sin(pi * open);
      place(
        id,
        mix(boxX, sx, open) + u * (i - 1) * 109 + px * 10,
        mix(boxY - 55, sy, open) - u * 101 + float * 6 * (i === 1 ? -1 : 1) - off * 216,
        0.023 + (0.203 + (selected ? 0.045 : 0)) * open,
        [-13, 1, 13][i]! + (1 - open) * 55 + nod * 2 - off * 38,
        smooth(0.01, 0.19, open) * (1 - smooth(0.5, 0.91, off)),
        500,
        [529, 500, 478][i]!,
      );
    });
    place('die', (phone ? 894 : 910) + 120 * a - px * 13, 393 - 261 * a + nod * 9, 0.084 + 0.05 * a, 17 - a * 146 + float * 6, 1 - smooth(0, 0.51, a), 500, 515);
    place('well', (phone ? 120 : 77) - 151 * a - px * 13, 448 + 54 * a + py * 15 + float * 7, phone ? 0.093 : 0.103, -62 + a * 69 - nod * 3, 1 - smooth(0, 0.51, a), 500, 535);
    const controller = pulse(12) + pulse(13);
    if (p < 2) place('gamepad', 704 + 158 * a + px * 21, 114 + 376 * a + float * 6, 0.104, 6 + 96 * a + nod * 5, 1 - smooth(0.02, 0.53, a), 500, 455);
    else place('gamepad', 204 + px * 15 - 168 * launch, 592 + py * 13 + float * 9 - 164 * launch, 0.242 + 0.1 * launch, -14 + nod * 6 + 95 * launch, controller * (1 - smooth(0.06, 0.68, launch)), 500, 455);
    const page = smooth(0.04, 0.51, unfold);
    const peel = smooth(0.445, 0.83, unfold);
    place('concept', mix(phone ? 131 : 98, 418, page) - 300 * peel + px * 10 + arc * 57, mix(105 + 32 * a, 413, page) + 406 * peel + nod * 9, 0.158 + 0.5 * page - 0.25 * peel, -15 + 26 * page + 61 * peel + float * 4, 1 - smooth(0.48, 0.63, unfold), 500, 483);

    // The castle grows upwards through the drawing. The guardian emerges at the gate.
    const [ix, iy, is, ia, io] = sample(CASTLES, p);
    place('island', ix - px * 7, iy + py * 3 + float * 5 + 99 * (1 - io), is, ia, smooth(0.08, 0.72, io));
    const [gx, gy, gs, ga, go] = sample(BOSSES, p);
    const withdraw = smooth(3.21, 3.98, p) * (1 - smooth(4, 4.55, p));
    const retreat = smooth(9.03, 9.89, p) * (1 - smooth(10, 11, p));
    const wingBeat = still ? 0 : sin(t * 0.00245 - 0.6);
    const surge = Math.max(flight, sin(pi * clamp(p - 6)), sin(pi * clamp(p - 8)));
    const hot = pulse(9);
    const combat = still ? 1 : clamp((t - st.impactStart) / 1400);
    const strike = sin(pi * smooth(0.42, 0.64, combat));
    const recoil = sin(pi * smooth(0.51, 0.91, combat));
    place('guardian', gx + px * 9 + 45 * surge + hot * strike * 26 + withdraw * 320, gy + py * 6 + float * 6 - 99 * surge - hot * strike * 32 - withdraw * 390, gs * (phoenix ? 1.088 : 1) + surge * 0.066, ga + nod * 1.31 + strike * hot * 7 + withdraw * 18, smooth(0.04, 0.31, go), 500, phoenix ? 333 : 400);
    if (go > 0) {
      const flex = wingBeat * 3.1 + py * 1.2 - surge * 16 - strike * hot * 7;
      dragonWing.style.transform = 'rotate(' + round(flex) + 'deg) scale(1,' + round(1 - 0.12 * surge) + ')';
      phoenixWing.style.transform = 'rotate(' + round(flex * 1.2) + 'deg) scale(1,' + round(1 - 0.18 * surge) + ')';
    }
    const l = map + pulse(3);
    if (p < 5) place('treasure', 240 + 77 * b + float * 9, 237 - 95 * b + nod * 10, 0.267 - 0.204 * b, -13 + nod * 5 + 21 * b, smooth(0.18, 0.62, l * (1 - b)));
    else place('treasure', 177 + px * 13, 250 + nod * 12, 0.211, 11 + float * 7, pulse(13));
    const [fx, fy, fs, fa, fo] = sample(CLOUDS, p);
    place('cloudFront', fx + px * 19, fy + nod * 9, fs, fa, fo, 500, 166);
    place('cloudBack', 796 + px * 9, 481 + float * 9, 1.1 + 0.05 * nod, 3, Math.max(fo * 0.94, pulse(6), pulse(13)), 500, 164);

    // The cover of the record contains the creature that was cast.
    const sound = pulse(5);
    const disk = smooth(0.03, 0.81, sound);
    const cans = smooth(0.19, 0.92, sound);
    place('record', 642 + 407 * (1 - disk) + px * 11, 354 + py * 9 - 83 * (1 - disk), 0.41 + 0.196 * disk, 4 + 147 * (p - 5), smooth(0.01, 0.4, disk), 500, 500);
    place('phones', 377 - 187 * (1 - cans) + px * 22, 369 + float * 8 + 398 * (1 - cans), 0.184 + 0.332 * cans, -16 + nod * 3 + (p - 5) * 74, smooth(0.03, 0.35, cans), 500, 496);

    // Read the knight's motion on the trajectory. The impact is a tiny replayable vignette.
    const move = pulse(6);
    const dash = root.dataset.move === 'dash';
    const dodge = still ? 1 : clamp((t - st.dodgeStart) / 720);
    const leap = sin(pi * dodge);
    const sx = dash ? 645 : 568;
    const sy = dash ? 423 : 304;
    const over = clamp(p - 6);
    for (let i = 1; i <= 2; i++) place('echo' + i, sx - i * (dash ? 174 : 168) + leap * 34, sy + (dash ? 0 : i === 1 ? 138 : 44), 0.384 - 0.054 * i, (dash ? 25 : -7) + i * 6, move * (0.54 - 0.15 * i), 500, 500);
    if (p < 7) {
      place('knight', sx + (p - 6) * 415 + px * 12 - 388 * (1 - dodge), sy + float * 8 - 112 * over + 330 * (1 - move) * (1 - over) + (dash ? 0 : 185 * (1 - dodge) - leap * 142), 0.13 + move * 0.373, (dash ? 22 : -6) + nod * 2 - 33 * over, smooth(0.08, 0.39, move), 500, 500);
    } else {
      place('knight', 364 + px * 14 - 47 * recoil - 157 * (1 - hot), 463 + float * 7 + 12 * recoil + 198 * (1 - hot) - 226 * retreat, 0.173 + hot * 0.339, -6 + nod * 2 - 6 * recoil, smooth(0.11, 0.47, hot), 500, 500);
    }
    const equipment = pulse(8);
    if (p < 6) place('shield', 500 + 210 * (p - 4), 408, 0.32, 48 * (p - 4), sin(pi * smooth(3.26, 3.98, p)));
    else {
      const armed = clamp(p - 8);
      const forge = smooth(7.08, 7.86, p);
      // (port) the added quest and decision scenes fade the shield out: their boards take the middle.
      place('shield', 492 - 183 * armed + px * 14 - 47 * recoil, 396 + 140 * armed + float * 7 + 12 * recoil + 417 * (1 - forge) - 156 * retreat, (0.537 - 0.179 * armed) * forge * (1 - 0.83 * retreat), -10 + armed * 25 + nod * 2 - 6 * recoil - 42 * (1 - forge), smooth(0.06, 0.43, equipment + hot) * (1 - side));
    }
    const blast = 1 - smooth(0.6, 0.81, combat);
    style('hit').opacity = String(round(hot));
    style('flames').transform = 'translateX(' + round(129 * (1 - combat)) + 'px) scale(' + round(0.67 + blast * 0.35) + ')';
    style('bang').transform = 'scale(' + round((0.88 + 0.79 * strike + 0.039 * float) * smooth(0.28, 0.5, combat)) + ')';
    // The box turns on its spine and docks in the browser as the keyboard unfolds.
    const wrap = smooth(10.13, 10.96, p);
    const into = smooth(11.04, 11.86, p);
    const boot = smooth(11.1, 11.83, p);
    place('project', 440 + px * 27 - 203 * (1 - wrap) + 39 * into, 398 + py * 13 + float * 10 + 168 * (1 - wrap) - 117 * into, (0.24 + 0.618 * wrap) * (1 - 0.8 * into), -1 + nod * 1.5 + 23 * (p - 11), smooth(0, 0.27, wrap) * (1 - smooth(0.73, 0.97, into)));
    place('laptop', 483 + px * 10 + 154 * launch + 145 * (1 - boot), 424 + float * 6 + 133 * launch + 325 * (1 - boot), 0.323 + 0.444 * boot - 0.196 * launch, 5 + nod * 1.1 - 29 * (1 - boot) + launch * 6, smooth(0.01, 0.32, boot), 500, 333);
    const leapOut = smooth(0.055, 0.9, launch);
    place('player', 430 + px * 15 + 149 * (1 - leapOut), 370 + float * 10 - 64 * (1 - leapOut) - 91 * sin(pi * leapOut), 0.093 + leapOut * 0.7 + 0.087 * sin(pi * leapOut), -6 + nod * 1.8 - 23 * (1 - leapOut), smooth(0.01, 0.26, leapOut));

    if (s !== prevS) {
      if (p > 9.9) {
        dom.caseEl.style.transform = 'perspective(1040px) rotateY(' + round(-21 - 63 * (1 - wrap) + 94 * into) + 'deg) rotateZ(-5deg)';
        dom.machine.style.transform = 'perspective(1150px) rotateX(' + round(67 * (1 - boot)) + 'deg)';
      }
      const fold = 120 * smooth(0.42, 0.601, unfold);
      art.concept!.style.clipPath = fold === 0 ? 'none' : 'polygon(0 ' + (fold - 20) + '%,100% ' + fold + '%,100% 100%,0 100%)';
      const tool = smooth(0.04, 0.44, a);
      place('swipe', (phone ? 102 : 66) + 101 * tool, 665 + 103 * tool, (phone ? 0.98 : 1.142) + 0.35 * tool, -10 - 5 * tool, 1 - tool, 57, 201);
      const drops = byId('drops');
      drops.setAttribute('transform', 'translate(' + x + ' ' + y + ') scale(' + (1 - 0.57 * tool) + ')');
      drops.style.opacity = String(1 - smooth(0.03, 0.38, p));
      style('wires').opacity = String(smooth(0.42, 0.93, p) * (1 - smooth(1, 1.3, p)));
      style('orbit').strokeDashoffset = String(1 - ink);
      style('orbit2').strokeDashoffset = String(1 - ink);
      style('redpen').opacity = String(smooth(0.125, 0.22, unfold) * (1 - smooth(0.73, 0.97, unfold)));
      style('draft').opacity = String(mist * 0.71 + 0.31 * move);
      style('draft').transform = 'rotate(' + (-15 + mist * 15 + blue * 7) + 'deg) scale(' + (0.87 + mist * 0.13) + ')';
      style('burst').transform = 'rotate(' + round(p * 62) + 'deg) scale(' + round(0.88 + 0.125 * hero - 0.22 * blue + arc * 0.16 + surge * 0.28) + ')';
      style('shine').opacity = String(1 - mist);
      style('streaks').transform = 'scale(' + round(1 + 0.26 * mist - 0.12 * hot) + ') rotate(' + round(-11 * mist - 5 * p) + 'deg)';
      style('streaks').opacity = String(0.82 + 0.18 * hero - mist * 0.76);
      byId('pop').setAttribute('transform', 'translate(' + (phone ? 188 : 157) + ' 198) scale(' + (1 - lift) + ')');
      style('glints').opacity = String(1 - 0.78 * mist);
      style('glints').transform = 'translate(' + round(-20 * launch) + 'px,' + round(-60 * hot) + 'px)';
      style('arcs').opacity = String(move);
      style('trail').strokeDashoffset = String(round(0.88 * (1 - move)));
      byId('trail').setAttribute('d', dash ? 'M72 430H867' : 'M92 590 Q260 84 445 390 Q577 -65 873 455');
      byId('finish').setAttribute('transform', dash ? 'translate(867 430)' : 'translate(873 455) rotate(60)');
      const open = smooth(0.06, 0.91, unfold);
      const cut = 127 - 165 * open;
      art.island!.style.clipPath = open >= 1 ? 'none' : 'polygon(0 ' + cut + '%,8% ' + (cut + 5) + '%,36% ' + (cut - 17) + '%,32% ' + (cut - 10) + '%,55% ' + (cut - 23) + '%,51% ' + (cut - 13) + '%,100% ' + (cut - 24) + '%,100% 100%,0 100%)';
      const ch = Number(dom.articles[current]!.dataset.chapter);
      const n = (dom.starts[ch + 1] ?? LAST_SCENE + 1) - dom.starts[ch]!;
      dom.run.style.transform = 'scaleX(' + (ch + clamp((s - dom.starts[ch]! + 0.65) / n)) / 6 + ')';
      if (s === LAST_SCENE) dom.run.style.transform = 'scaleX(1)';
      prevS = s;
    }
  }

  return {
    draw,
    /** Forces the next draw to rewrite the slow-changing parts (after a choice or a resize). */
    invalidate() {
      prevS = -1;
    },
    /** Undoes what the stage wrote into the served markup (the wing cuts), for a clean remount. */
    dispose() {
      for (const { body, blade } of cuts) {
        blade.remove();
        body.style.clipPath = '';
      }
      cuts.length = 0;
    },
  };
}
