/**
 * contrast-audit - WCAG contrast of the Floor Plan's text and signal tokens, in the universal theme and in every game
 * theme given (default: the RTAI fixture theme).
 *
 *   node scripts/floor/contrast-audit.mjs [path/to/pof.theme.json ...]   exit 1 when a pair is under its floor
 *   node scripts/floor/contrast-audit.mjs --all                          print every pair, not only the failures
 *
 * Text needs 4.5:1 (WCAG 1.4.3), a signal mark 3:1 (1.4.11). The values come from `tokens.ts` through the same
 * `var()` / `calc()` / `color-mix(in srgb, ...)` rules a browser applies; `auditTheme` is pure (the test runs it).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const emitWarning = process.emitWarning.bind(process);
process.emitWarning = (w, ...rest) => (String(w).includes('Module type of file') ? undefined : emitWarning(w, ...rest));

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PAPERS = ['paper', 'ground', 'ground-2', 'surface', 'surface-raised', 'sky', 'sky-2', 'wash', 'tint', 'warm', 'thumb-bg'];
const LIGHT = ['paper', 'ground', 'surface', 'sky-2', 'wash'];

/** [text or signal, backgrounds, floor]. A pair is listed only when a surface draws it. `a/b` = the translucent a laid on b. */
export const PAIRS = [
  ['ink', PAPERS, 4.5], ['ink-2', PAPERS, 4.5], ['ink-3', PAPERS, 4.5],
  ['accent', LIGHT, 4.5], ['accent-2', LIGHT, 4.5],
  ['on-accent', ['accent', 'accent-2'], 4.5], ['hall-ink-2', ['accent', 'accent-2', 'hall-glass/accent-2'], 4.5],
  ['action-ink', ['action', 'action-hover'], 4.5], ['screen-label', ['screen'], 4.5],
  ['signal-bad-ink', LIGHT, 4.5], ['signal-ok', LIGHT, 4.5], ['partial-ink', LIGHT, 4.5], ['partial-ink', ['warm'], 4.5],
  ['signal-attn-ink', ['signal-attn'], 4.5], ['signal-demo-ink', ['signal-demo'], 4.5],
  ['st-decided-ink', ['st-decided-bg'], 4.5], ['ink-2', ['st-nosource-a', 'st-genre-bg'], 4.5], ['ink-3', ['st-nosource-a', 'st-genre-bg', 'st-decided-bg'], 4.5],
  ...['equipment', 'story', 'assets', 'gameplay', 'core'].flatMap((w) => [
    ['on-wing', [`wing-${w}`], 4.5], [`wing-ink:${w}`, ['paper', 'ground', `wing-pale:${w}`], 4.5], [`wing-${w}`, ['paper', 'ground'], 3],
  ]),
  ['signal-bad', LIGHT, 3], ['signal-partial', LIGHT, 3], ['signal-wait', LIGHT, 3], ['focus', LIGHT, 3], ['highlight', ['paper', 'ground'], 3],
  ['signal-live', ['accent'], 3], ['st-decided-edge', ['paper'], 3],
];

/* ---- a small evaluator for the CSS the tokens use ---- */
const split = (s) => { const out = []; let par = 0, buf = ''; for (const c of s) { if (c === '(') par++; if (c === ')') par--; if (c === ',' && par === 0) { out.push(buf); buf = ''; } else buf += c; } out.push(buf); return out.map((x) => x.trim()); };
const inner = (s) => s.slice(s.indexOf('(') + 1, s.lastIndexOf(')'));

function expand(v, env, depth = 0) {
  if (depth > 20) throw new Error(`cycle in ${v}`);
  return v.replace(/var\(--([a-z0-9-]+)\)/g, (_, n) => { if (!(n in env)) throw new Error(`--${n} is not defined`); return expand(env[n], env, depth + 1); });
}
/** A percentage, possibly `calc(...)` over percentages and numbers. */
function pct(t) {
  const e = t.replace(/^calc/, '').replace(/calc/g, '').replace(/%/g, '');
  if (!/^[-+*/(). \d]+$/.test(e)) throw new Error(`not a percentage: ${t}`);
  return arith(e);
}
function arith(src) {
  let i = 0; const s = src.replace(/\s+/g, '');
  const atom = () => { if (s[i] === '(') { i++; const v = sum(); i++; return v; } const m = /^[-+]?[\d.]+/.exec(s.slice(i)); i += m[0].length; return Number(m[0]); };
  const prod = () => { let v = atom(); while (s[i] === '*' || s[i] === '/') { const o = s[i++]; const w = atom(); v = o === '*' ? v * w : v / w; } return v; };
  const sum = () => { let v = prod(); while (s[i] === '+' || s[i] === '-') { const o = s[i++]; const w = prod(); v = o === '+' ? v + w : v - w; } return v; };
  return sum();
}
/** [r, g, b, a] of a colour the tokens can produce. */
export function colour(v) {
  const t = v.trim();
  if (t === 'transparent') return [0, 0, 0, 0];
  if (t.startsWith('#')) { const h = t.length === 4 ? [...t.slice(1)].map((c) => c + c).join('') : t.slice(1); return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16)).concat(h.length > 6 ? parseInt(h.slice(6, 8), 16) / 255 : 1); }
  if (/^rgba?\(/.test(t)) { const p = split(inner(t)).map((x) => arith(x.replace(/calc/g, ''))); return [p[0], p[1], p[2], p[3] ?? 1]; }
  if (t.startsWith('color-mix(')) {
    const [, a, b] = split(inner(t));
    const part = (x) => { const m = /^(#[0-9a-f]+|transparent|rgba?\(.*\)|color-mix\(.*\))\s*((?:calc\(.*\)|[\d.]+%))?$/i.exec(x); if (!m) throw new Error(`cannot read "${x}"`); return [colour(m[1]), m[2] === undefined ? null : pct(m[2])]; };
    const [ca, pa] = part(a), [cb, pb] = part(b);
    const wa = pa ?? (pb === null ? 50 : 100 - pb), wb = pb ?? 100 - wa, sum = wa + wb;
    const x = wa / sum, y = wb / sum, al = ca[3] * x + cb[3] * y;
    return [0, 1, 2].map((k) => (al ? (ca[k] * ca[3] * x + cb[k] * cb[3] * y) / al : 0)).concat(al * Math.min(1, sum / 100));
  }
  throw new Error(`cannot read colour "${t}"`);
}
const lum = (c) => { const f = c.slice(0, 3).map((x) => { const s = x / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** Every pair of one theme: `{ fg, bg, need, got, ok }`. `tokens` is the `tokens.ts` module, `over` a theme's layer-1 values. */
export function auditTheme(tokens, over = {}) {
  const env = { ...tokens.UNIVERSAL_TOKENS, ...over, ...Object.fromEntries(tokens.LAYER2_ROLES) };
  const derived = Object.fromEntries(tokens.WING_DERIVED);
  const value = (name) => {
    if (name.includes('/')) {
      const [over, under] = name.split('/').map(value);
      return [0, 1, 2].map((k) => over[k] * over[3] + under[k] * (1 - over[3])).concat(1);
    }
    const [n, wing] = name.split(':');
    return colour(expand(wing ? derived[n] : `var(--${n})`, wing ? { ...env, wing: `var(--wing-${wing})` } : env));
  };
  return PAIRS.flatMap(([fg, bgs, need]) => bgs.map((bg) => { const got = ratio(value(fg), value(bg)); return { fg, bg, need, got: Math.round(got * 100) / 100, ok: got >= need }; }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), all = args.includes('--all');
  const files = args.filter((a) => !a.startsWith('--'));
  const tokens = await import(pathToFileURL(path.join(ROOT, 'src', 'components', 'floor', 'tokens', 'tokens.ts')).href);
  const themes = [['universal', {}], ...(files.length ? files : [path.join(ROOT, 'src/lib/floor/fixtures/themes/rtai.theme.json')]).map((f) => { const t = JSON.parse(fs.readFileSync(f, 'utf8')); return [t.label ?? f, t.tokens]; })];
  let bad = 0;
  for (const [name, over] of themes) {
    const rows = auditTheme(tokens, over), fails = rows.filter((r) => !r.ok);
    bad += fails.length;
    process.stdout.write(`${name}: ${rows.length} pairs, ${fails.length} under the floor\n`);
    for (const r of all ? rows : fails) process.stdout.write(`  ${r.ok ? 'ok  ' : 'FAIL'} ${r.fg} on ${r.bg}: ${r.got} (needs ${r.need})\n`);
  }
  process.exit(bad ? 1 : 0);
}
