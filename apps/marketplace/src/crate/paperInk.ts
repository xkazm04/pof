/* Everything drawn by code: the floor plan, the crate's printed sides, the title letters, the browser window, the stamps,
   the canvas modules and their signs, the test boards, the gears, the jump arcs and the sound bars.
   Lifted from the Crate prototype's ink.js; behaviour unchanged, colours from @m/tokens. */
import { POOF_REPO_SHORT } from '@m/content/facts';
import { COLORS, INKS } from '@m/tokens';
import { D, H, NET, W } from './engine';

export const INK = COLORS.ink, PAPER = COLORS.paper, YEL = COLORS.yellow, RED = COLORS.red;

/** A title letter: the canvas plus its advance, cap height and height-to-cap ratio. */
export type LetterCanvas = HTMLCanvasElement & { adv: number; capH: number; ratio: number };

const cv = (w: number, h: number): HTMLCanvasElement => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
const ctx = (c: HTMLCanvasElement): CanvasRenderingContext2D => {
  const g = c.getContext('2d');
  if (!g) throw new Error('no 2d context');
  return g;
};

/* The plan is one drawing with three plates in its colour channels:
   red = construction lines, green = pencil and ink linework, blue = spot colour. The shader prints each plate when its room gets there. */
export function plan(ppu: number): HTMLCanvasElement {
  const c = cv(NET.w * ppu, NET.d * ppu), g = ctx(c);
  g.fillStyle = INKS['000']; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'lighter'; g.lineCap = 'butt'; g.lineJoin = 'miter';
  const X = (x: number) => (x + NET.w / 2) * ppu, Z = (z: number) => (z + NET.d / 2) * ppu, R = INKS.f00, G = INKS['0f0'], B = INKS['00f'];
  const line = (pts: number[][], w: number, col: string, dash?: number[]) => { g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Z(p[1]))); g.strokeStyle = col; g.lineWidth = w * ppu; g.setLineDash((dash || []).map((d) => d * ppu)); g.stroke(); g.setLineDash([]); };
  const arc = (x: number, z: number, r: number, a: number, b: number, w: number, col: string, dash?: number[]) => { g.beginPath(); g.arc(X(x), Z(z), r * ppu, a, b); g.strokeStyle = col; g.lineWidth = w * ppu; g.setLineDash((dash || []).map((d) => d * ppu)); g.stroke(); g.setLineDash([]); };
  const fill = (x0: number, z0: number, x1: number, z1: number, col: string) => { g.fillStyle = col; g.fillRect(X(x0), Z(z0), (x1 - x0) * ppu, (z1 - z0) * ppu); };
  const text = (s: string, x: number, z: number, size: number, col: string, al?: CanvasTextAlign, rot?: number) => { g.save(); g.translate(X(x), Z(z)); if (rot) g.rotate(rot); g.transform(1, 0, -.1, 1, 0, 0); g.font = `${size * ppu}px Anton, Impact, sans-serif`; g.textAlign = al || 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = col; g.fillText(s, 0, 0); g.restore(); };
  const hatch = (x0: number, z0: number, x1: number, z1: number, col: string, step: number) => { g.save(); g.beginPath(); g.rect(X(x0), Z(z0), (x1 - x0) * ppu, (z1 - z0) * ppu); g.clip(); for (let k = x0 - (z1 - z0); k < x1; k += step) line([[k, z1], [k + (z1 - z0), z0]], .008, col); g.restore(); };
  const wall = .05;
  const asks = (t: string, x: number, z: number, size: number) => { text(t, x, z, size, G, 'center'); };
  interface RoomOpts { door?: number; tx?: number; tz?: number; size?: number; al?: CanvasTextAlign }
  const room = (r: number[], name: string, o: RoomOpts = {}) => {
    const [x0, z0, x1, z1] = r, i = .06, a = x0 + i, b = z0 + i, c1 = x1 - i, d = z1 - i;
    /* construction: overshooting guides, centre lines, dimension ticks */
    for (const x of [a, c1]) line([[x, z0 + .01], [x, z1 - .01]], .007, R);
    for (const z of [b, d]) line([[x0 + .01, z], [x1 - .01, z]], .007, R);
    const mx = (a + c1) / 2, mz = (b + d) / 2;
    line([[mx, b], [mx, d]], .005, R, [.06, .02, .012, .02]); line([[a, mz], [c1, mz]], .005, R, [.06, .02, .012, .02]);
    line([[a, b], [c1, d]], .004, R); line([[c1, b], [a, d]], .004, R);
    for (let k = a + .1; k < c1; k += .1) line([[k, b], [k, b + .03]], .005, R);
    /* walls with a door */
    const dw = .32, dx = o.door === undefined ? a + .12 : o.door;
    line([[a, d], [a, b], [c1, b], [c1, d]], wall, G);
    line([[a - wall / 2, d], [dx, d]], wall, G); line([[dx + dw, d], [c1 + wall / 2, d]], wall, G);
    line([[dx, d], [dx, d - dw]], .014, G); arc(dx, d, dw, -Math.PI / 2, 0, .008, G);
    fill(x0 + .012, z0 + .012, x1 - .012, z0 + .04, B);
    if (name) text(name, o.tx === undefined ? c1 - .06 : o.tx, o.tz === undefined ? d - .07 : o.tz, o.size || .19, G, o.al || 'right');
  };
  const [hw, hd] = [W / 2, D / 2];
  room([-hw, -hd, hw, hd], '', { door: -hw + .14 });
  text('WHO IS THE HERO?', 0, -hd + .33, .235, G, 'center');
  line([[-.82, -hd + .385], [.80, -hd + .37]], .02, G);
  arc(0, .16, .52, 0, 6.3, .007, R); arc(0, .16, .60, 0, 6.3, .005, R, [.05, .03]);
  for (let i = 0; i < 24; i++) { const a = i / 24 * 6.2832; line([[Math.cos(a) * .6, .16 + Math.sin(a) * .6], [Math.cos(a) * .66, .16 + Math.sin(a) * .66]], .006, R); }

  room([-hw, -hd - H, hw, -hd], 'LORE', { door: -hw + .2, tx: -hw + .16, tz: -hd - H + .27, al: 'left', size: .17 });
  asks('WHAT SLEEPS BELOW?', .08, -hd - .12, .178);
  for (let i = 0; i < 6; i++) line([[-.16 - i * .03, -hd - .12 - i * .035], [.16 + i * .03, -hd - .12 - i * .035]], .01, G);
  for (let i = 1; i < 5; i++) arc(0, -hd - .1, .25 * i, Math.PI, 0, .006, R);

  room([-hw, hd, hw, hd + H], 'SHIP', { door: -hw + .2, tx: hw - .12 });
  line([[-.62, hd + .18], [.62, hd + .18], [.62, hd + .9], [-.62, hd + .9], [-.62, hd + .18]], .009, R, [.05, .03]);
  line([[-.62, hd + .32], [.62, hd + .32]], .008, R, [.05, .03]);

  room([-hw - H, -hd, -hw, hd], 'ART', { door: -hw - .46, tx: -hw - H + .14, tz: hd - .3, al: 'left', size: .17 });
  asks('HOW DOES IT LOOK?', -hw - H / 2 - .02, hd - .12, .118);
  for (let i = 0; i < 6; i++) { const x = -hw - H + .2 + i * .14; line([[x, -hd + .14], [x + .1, -hd + .14], [x + .1, -hd + .24], [x, -hd + .24], [x, -hd + .14]], .008, G); if (i % 2) hatch(x, -hd + .14, x + .1, -hd + .24, G, .022); else fill(x, -hd + .14, x + .1, -hd + .24, B); }
  arc(-hw - H / 2, .02, .42, 0, 6.3, .006, R);

  room([hw, -hd, hw + H, hd], 'SOUND', { door: hw + .76, tx: hw + .14, tz: hd - .3, al: 'left', size: .17 });
  asks('HOW DOES IT SOUND?', hw + H / 2 - .02, hd - .12, .112);
  for (let i = 1; i < 7; i++) arc(hw + H / 2, -.1, .085 * i, 0, 6.3, .006, R);
  line(Array.from({ length: 60 }, (_, i) => [hw + .2 + i * .0135, -hd + .19 + Math.sin(i * 1.7) * .06 * Math.sin(i / 59 * Math.PI)]), .01, G);

  room([-hw - H - hw, -hd, -hw - H, hd], 'VISION', { door: -3.05 });
  for (let i = 0; i < 5; i++) line([[-2.7, -.2], [-2.7 + Math.cos(-.2 - i * .22) * .5, -.2 + Math.sin(-.2 - i * .22) * .5]], .005, R);
  arc(-2.7, -.2, .36, 0, 6.3, .006, R);

  room([hw + H, -hd, hw + H + hw, hd], 'SYSTEMS', { door: hw + H + .6, tx: hw + H + .12, tz: hd - .3, al: 'left', size: .16 });
  asks('HOW DOES IT PLAY?', hw + H + .42, hd - .12, .11);
  for (const [x, z, r, n] of [[2.45, -hd + .34, .17, 12], [2.73, -hd + .27, .11, 9], [2.99, -hd + .36, .15, 12]]) { arc(x, z, r, 0, 6.3, .012, G); arc(x, z, r * .35, 0, 6.3, .01, G); for (let i = 0; i < n; i++) { const a = i / n * 6.2832; line([[x + Math.cos(a) * r, z + Math.sin(a) * r], [x + Math.cos(a) * (r + .035), z + Math.sin(a) * (r + .035)]], .03, G); } }
  arc(hw + H + .5, .12, .4, 0, 6.3, .006, R, [.05, .03]);
  return c;
}

/* crate sides: the drawn planks plus stencils */
export function crateSide(base: CanvasImageSource & { readonly height: number }, kind: 'front' | 'side', logo?: CanvasImageSource | null): HTMLCanvasElement {
  const ar = kind === 'front' ? W / H : D / H, h = Math.min(base.height, 900), c = cv(h * ar, h), g = ctx(c);
  g.drawImage(base, 0, 0, c.width, c.height);
  if (kind === 'front') {
    const w = c.width * .66, lh = w * 104 / 248; g.save(); g.translate(c.width * .5, c.height * .46); g.rotate(-.05); if (logo) g.drawImage(logo, -w / 2, -lh / 2, w, lh); g.restore();
    /* shipping label */
    const lw = c.width * .41, x = c.width * .49, y = c.height * .70; g.save(); g.translate(x, y); g.rotate(.02);
    g.fillStyle = INK; g.fillRect(5, 6, lw, h * .135); g.fillStyle = PAPER; g.fillRect(0, 0, lw, h * .135); g.strokeStyle = INK; g.lineWidth = h * .006; g.strokeRect(0, 0, lw, h * .135);
    g.fillStyle = RED; g.fillRect(0, 0, h * .06, h * .135);
    /* the repository address is longer than the old placeholder: a size that fits it (measured 2026-12-19, Chromium:
       520 px of text in a 525 px room at h = 900), and fillText's maxWidth as the guard for other fonts */
    const room = lw - h * .1;
    g.fillStyle = INK; g.font = `700 ${h * .037}px Space, Arial`; g.fillText(`FROM  ${POOF_REPO_SHORT}`, h * .08, h * .055, room); g.fillText('TO       YOUR AGENT', h * .08, h * .108, room); g.restore();
  } else {
    g.save(); g.translate(c.width * .5, c.height * .5); g.fillStyle = INK; g.globalAlpha = .92;
    for (const s of [-1, 1]) { g.save(); g.translate(s * c.width * .2, 0); const u = h * .1; g.beginPath(); g.moveTo(0, -1.9 * u); g.lineTo(1.05 * u, -.5 * u); g.lineTo(.42 * u, -.5 * u); g.lineTo(.42 * u, 1.1 * u); g.lineTo(-.42 * u, 1.1 * u); g.lineTo(-.42 * u, -.5 * u); g.lineTo(-1.05 * u, -.5 * u); g.fill(); g.restore(); }
    g.fillRect(-c.width * .32, h * .145, c.width * .64, h * .025);
    g.font = `${h * .1}px Anton, Impact`; g.textAlign = 'center'; g.fillText('THIS SIDE UP', 0, h * .29); g.restore();
  }
  return c;
}

/* a title letter: paper die-cut, ink contour, flat colour, printed dots at the foot */
export function letter(ch: string, col: string, size: number): LetterCanvas {
  const t = ctx(cv(8, 8)); t.font = `${size}px Anton, Impact`; const m = t.measureText(ch);
  const pad = size * .09, asc = m.actualBoundingBoxAscent, w = m.actualBoundingBoxRight + m.actualBoundingBoxLeft;
  const c = cv(w + pad * 2, asc + pad * 1.45), g = ctx(c), x = pad + m.actualBoundingBoxLeft, y = asc + pad;
  g.font = t.font; g.lineJoin = 'round';
  g.strokeStyle = PAPER; g.lineWidth = size * .15; g.strokeText(ch, x, y);
  g.strokeStyle = INK; g.lineWidth = size * .085; g.strokeText(ch, x, y);
  g.fillStyle = col; g.fillText(ch, x, y);
  const d = cv(c.width, c.height), q = ctx(d); q.font = t.font; q.fillText(ch, x, y); q.globalCompositeOperation = 'source-in';
  const s = size * .034, e = cv(c.width, c.height), k = ctx(e); k.fillStyle = INK;
  for (let r = 0, yy = y; yy > y - asc * .62; yy -= s * .5, r++) for (let xx = (r % 2) * s / 2; xx < c.width; xx += s) { const z = Math.max(0, 1 - (y - yy) / (asc * .62)); k.beginPath(); k.arc(xx, yy, s * .40 * Math.sqrt(z), 0, 7); k.fill(); }
  q.drawImage(e, 0, 0); if (col !== INK) g.drawImage(d, 0, 0);
  return Object.assign(c, { adv: m.width / size, capH: asc / size, ratio: c.height / asc });
}

/* the browser window: drawn, with a real hole in it */
export function browser(w: number): HTMLCanvasElement {
  const h = w * .66, c = cv(w, h), g = ctx(c), b = w * .012, bar = h * .155, r = w * .022;
  const rr = (x: number, y: number, ww: number, hh: number, rad: number | number[]) => { g.beginPath(); g.roundRect(x, y, ww, hh, rad); };
  g.fillStyle = PAPER; rr(0, 0, w, h, r * 1.3); g.fill();
  g.fillStyle = INK; rr(b * .5, b * .5, w - b, h - b, r); g.fill();
  g.fillStyle = PAPER; rr(b * 1.4, b * 1.4, w - b * 2.8, bar, [r * .7, r * .7, 0, 0]); g.fill();
  /* tab strip */
  g.fillStyle = INK; g.fillRect(b, b * 1.4 + bar * .52, w - b * 2, h * .006);
  const ty = b * 1.4 + bar * .10;
  [RED, YEL, PAPER].forEach((col, i) => { g.beginPath(); g.arc(w * (.04 + i * .03), b * 1.4 + bar * .28, w * .0095, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = w * .0035; g.strokeStyle = INK; g.stroke(); });
  g.beginPath(); g.moveTo(w * .135, b * 1.4 + bar * .54); g.lineTo(w * .15, ty); g.lineTo(w * .40, ty); g.lineTo(w * .415, b * 1.4 + bar * .54); g.closePath(); g.fillStyle = YEL; g.fill(); g.lineWidth = w * .0045; g.stroke();
  g.fillStyle = INK; g.font = `700 ${bar * .24}px Space, Arial`; g.textBaseline = 'middle'; g.fillText('YOUR GAME', w * .168, b * 1.4 + bar * .34);
  g.font = `700 ${bar * .34}px Space, Arial`; g.fillText('+', w * .427, b * 1.4 + bar * .30);
  /* address field */
  rr(w * .125, b * 1.4 + bar * .62, w * .72, bar * .29, bar * .15); g.fillStyle = INKS.fff; g.fill(); g.lineWidth = w * .003; g.stroke();
  g.fillStyle = INK; g.font = `500 ${bar * .19}px Space, Arial`; g.fillText('a browser tab, nothing to install', w * .145, b * 1.4 + bar * .775);
  g.beginPath(); g.arc(w * .085, b * 1.4 + bar * .765, bar * .09, .6, 5.6); g.lineWidth = w * .0045; g.stroke();
  /* the hole */
  g.globalCompositeOperation = 'destination-out'; g.fillRect(b * 1.9, b * 1.4 + bar + h * .012, w - b * 3.8, h - bar - b * 3.3 - h * .012); g.globalCompositeOperation = 'source-over';
  return c;
}

export function stamp(txt: string, size: number, col: string): HTMLCanvasElement {
  const c = cv(size * 2.1, size * .95), g = ctx(c); g.translate(c.width / 2, c.height / 2);
  g.strokeStyle = g.fillStyle = col; g.lineWidth = size * .055; g.strokeRect(-size * .93, -size * .36, size * 1.86, size * .72); g.lineWidth = size * .018; g.strokeRect(-size * .85, -size * .28, size * 1.7, size * .56);
  g.font = `${size * .42}px Anton, Impact`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 0, size * .03);
  g.globalCompositeOperation = 'destination-out'; let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 240; i++) { g.globalAlpha = .3 + rnd() * .6; g.beginPath(); g.arc((rnd() - .5) * c.width, (rnd() - .5) * c.height, rnd() * size * .022, 0, 7); g.fill(); }
  return c;
}

/* ---------- the canvas: modules, signs, test boards ---------- */
const dots = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cell: number, f: (x: number, y: number) => number, col: string) => { g.fillStyle = col; for (let r = 0, yy = y; yy < y + h; yy += cell * .5, r++) for (let xx = x + (r % 2) * cell / 2; xx < x + w; xx += cell) { const k = f((xx - x) / w, (yy - y) / h); if (k > .02) { g.beginPath(); g.arc(xx, yy, cell * .42 * Math.sqrt(k), 0, 7); g.fill(); } } };
export function board(w: number, hot: number): HTMLCanvasElement { /* 3.3 x 2.45 world units */
  const h = w * 2.45 / 3.3, c = cv(w, h), g = ctx(c), b = w * .009, u = w / 33;
  g.fillStyle = PAPER; g.fillRect(0, 0, w, h); g.fillStyle = INK; g.fillRect(b, b, w - b * 2, h - b * 2); g.fillStyle = hot ? YEL : PAPER; g.fillRect(b * 2.4, b * 2.4, w - b * 4.8, h - b * 4.8);
  g.strokeStyle = INK; g.globalAlpha = hot ? .30 : .20; g.lineWidth = w * .0016; g.beginPath(); for (let x = u; x < w; x += u) { g.moveTo(x, b * 3); g.lineTo(x, h - b * 3); } for (let y = u; y < h; y += u) { g.moveTo(b * 3, y); g.lineTo(w - b * 3, y); } g.stroke();
  g.globalAlpha = .85; g.strokeStyle = RED; g.lineWidth = w * .003; g.beginPath(); g.ellipse(w / 2, h * .5, w * .36, h * .33, 0, 0, 7); g.stroke(); g.setLineDash([w * .02, w * .012]); g.beginPath(); g.ellipse(w / 2, h * .5, w * .40, h * .38, 0, 0, 7); g.stroke(); g.setLineDash([]);
  g.beginPath(); g.moveTo(w * .04, h * .5); g.lineTo(w * .96, h * .5); g.moveTo(w * .5, h * .05); g.lineTo(w * .5, h * .95); g.stroke(); g.globalAlpha = 1;
  dots(g, b * 3, h * .62, w - b * 6, h * .36, w * .016, (x, y) => y * .35, INK);
  for (const x of [0, w]) { g.fillStyle = INK; g.beginPath(); g.arc(x, h * .5, w * .036, 0, 7); g.fill(); g.fillStyle = RED; g.beginPath(); g.arc(x, h * .5, w * .02, 0, 7); g.fill(); } /* ports */
  return c;
}
export function sign(n: number, txt: string, size: number, done: number): HTMLCanvasElement {
  const t = ctx(cv(8, 8)); t.font = `${size}px Anton, Impact`; const tw = t.measureText(txt).width, nw = size * 1.05, pad = size * .3, w = tw + nw + pad * 2.2, h = size * 1.5, c = cv(w + 12, h + 12), g = ctx(c);
  g.fillStyle = PAPER; g.fillRect(0, 0, w + 12, h + 12); g.fillStyle = INK; g.fillRect(4, 4, w + 4, h + 4); g.fillStyle = done ? YEL : PAPER; g.fillRect(4 + nw, 9, w - nw - 1, h - 6);
  g.font = t.font; g.textBaseline = 'middle'; g.fillStyle = YEL; g.textAlign = 'center'; g.fillText(String(n), 4 + nw / 2, h * .56 + 4); g.fillStyle = INK; g.textAlign = 'left'; g.fillText(txt, 4 + nw + pad, h * .56 + 4); return c;
}
export function tile(size: number, kind: string): HTMLCanvasElement {
  const c = cv(size, size), g = ctx(c), s = size; g.fillStyle = PAPER; g.fillRect(0, 0, s, s); g.fillStyle = INK; g.fillRect(s * .025, s * .025, s * .95, s * .95);
  const base = kind === 'pass' ? YEL : kind === 'fail' ? RED : PAPER; g.fillStyle = base; g.fillRect(s * .06, s * .06, s * .88, s * .88); g.strokeStyle = g.fillStyle = INK; g.lineWidth = s * .03; g.lineCap = 'round'; g.lineJoin = 'round';
  const P = (pts: number[][]) => { g.beginPath(); pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * s, y * s)); g.stroke(); };
  if (kind === 'pass') { dots(g, s * .06, s * .06, s * .88, s * .88, s * .05, (x, y) => Math.max(0, y - .45) * .5, INK); g.lineWidth = s * .13; P([[.26, .52], [.44, .70], [.76, .30]]); }
  if (kind === 'fail') { g.lineWidth = s * .12; P([[.30, .30], [.70, .70]]); P([[.70, .30], [.30, .70]]); }
  if (kind === 'fight') { P([[.22, .78], [.78, .22]]); P([[.22, .22], [.78, .78]]); P([[.20, .58], [.42, .80]]); P([[.80, .58], [.58, .80]]); }
  if (kind === 'story') { P([[.5, .80], [.5, .58], [.26, .40], [.26, .24]]); P([[.5, .58], [.74, .40], [.74, .24]]); for (const [x, y] of [[.5, .80], [.26, .22], [.74, .22], [.5, .57]]) { g.beginPath(); g.arc(x * s, y * s, s * .06, 0, 7); g.fill(); } }
  if (kind === 'coins') { for (const [x, y] of [[.36, .68], [.64, .68], [.5, .40]]) { g.beginPath(); g.arc(x * s, y * s, s * .13, 0, 7); g.fillStyle = YEL; g.fill(); g.stroke(); P([[x, y - .05], [x, y + .05]]); } }
  return c;
}
export function gear(size: number, teeth: number, col: string): HTMLCanvasElement {
  const c = cv(size, size), g = ctx(c), R = size * .44; g.translate(size / 2, size / 2); g.lineJoin = 'round';
  const path = () => { g.beginPath(); for (let i = 0; i < teeth; i++) for (const [a, r] of [[-.32, .86], [-.2, 1], [.2, 1], [.32, .86]]) { const t = (i + a) / teeth * Math.PI * 2; g.lineTo(Math.cos(t) * R * r, Math.sin(t) * R * r); } g.closePath(); };
  path(); g.strokeStyle = PAPER; g.lineWidth = size * .07; g.stroke(); g.strokeStyle = INK; g.lineWidth = size * .04; g.stroke(); g.fillStyle = col; g.fill();
  g.save(); path(); g.clip(); dots(g, -size / 2, -size / 2, size, size, size * .03, (x, y) => Math.max(0, x + y - .95) * .6, INK); g.restore();
  g.lineWidth = size * .018; g.beginPath(); g.arc(0, 0, R * .68, 0, 7); g.stroke();
  g.fillStyle = INK; for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; g.beginPath(); g.arc(Math.cos(a) * R * .46, Math.sin(a) * R * .46, R * .13, 0, 7); g.fill(); } g.beginPath(); g.arc(0, 0, R * .2, 0, 7); g.fill(); g.fillStyle = PAPER; g.beginPath(); g.arc(0, 0, R * .1, 0, 7); g.fill();
  return c;
}
export function bar(col: string): HTMLCanvasElement { const c = cv(48, 256), g = ctx(c); g.fillStyle = PAPER; g.fillRect(0, 0, 48, 256); g.fillStyle = INK; g.fillRect(5, 4, 38, 252); g.fillStyle = col; g.fillRect(10, 9, 28, 247); dots(g, 10, 120, 28, 136, 7, (x, y) => y * .6, INK); return c; }
/* a jump: 2 units wide, up to 1.5 high */
export function arc(k: number, w: number): HTMLCanvasElement { const h = w * .8, c = cv(w, h), g = ctx(c), p = () => { g.beginPath(); for (let i = 0; i <= 40; i++) { const t = i / 40; g.lineTo(w * (.06 + .88 * t), h * (.95 - 4 * t * (1 - t) * .86 * k)); } }; g.lineCap = 'round'; for (const [lw, col, d] of [[.05, PAPER], [.034, INK], [.016, YEL, 1]] as const) { p(); g.strokeStyle = col; g.lineWidth = w * lw; g.setLineDash(d ? [w * .03, w * .035] : []); g.stroke(); } return c; }
/* the sticker on the one you keep */
export function kept(size: number): HTMLCanvasElement { const c = cv(size * 1.75, size * .8), g = ctx(c), w = c.width, h = c.height, b = size * .03; g.fillStyle = PAPER; g.fillRect(0, 0, w, h); g.fillStyle = INK; g.fillRect(b, b, w - b * 2, h - b * 2); g.fillStyle = YEL; g.fillRect(b * 2.4, b * 2.4, w - b * 4.8, h - b * 4.8); g.fillStyle = INK; g.font = `${size * .56}px Anton, Impact`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('KEPT', w / 2, h * .55); return c; }
export function rope(): HTMLCanvasElement { const c = cv(24, 512), g = ctx(c); g.fillStyle = INK; g.fillRect(4, 0, 16, 512); g.fillStyle = PAPER; g.fillRect(8, 0, 8, 512); g.strokeStyle = INK; g.lineWidth = 2.5; for (let y = -10; y < 520; y += 11) { g.beginPath(); g.moveTo(7, y + 9); g.lineTo(17, y); g.stroke(); } return c; }
export function ring(s: number): HTMLCanvasElement { const c = cv(s, s), g = ctx(c); for (const [w, col] of [[.11, PAPER], [.075, INK], [.04, YEL]] as const) { g.beginPath(); g.arc(s / 2, s / 2, s * .42, -.95, .95); g.strokeStyle = col; g.lineWidth = s * w; g.lineCap = 'round'; g.stroke(); } return c; }
