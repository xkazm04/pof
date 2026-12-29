/**
 * Floor Plan v2 gates at zero (port plan section 7), over `src/components/floor/**` and the studies, including their readers:
 *  - every source file <= 400 lines (generated files and data fixtures excepted, by name);
 *  - no raw `keydown` listener or `onKeyDown` prop outside `components/floor/keys/` (one keymap with scopes);
 *  - no `JSON.parse` outside `src/lib/floor/door*.ts` (data crosses the boundary through zod, at the door);
 *  - in `*.module.css`: no px font size under 12 and no colour literal (tokens only).
 * The ESLint override in `eslint.config.mjs` covers `any`, hex literals and `console` in TS.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = path.resolve(__dirname, '../../..');
const ROOTS = ['components/floor', 'lib/floor', 'components/studies', 'lib/studies'].map((r) => path.join(SRC, r));

function walk(dir: string): string[] {
  let out: string[] = [];
  let names: string[] = [];
  try { names = readdirSync(dir); } catch { return out; }
  for (const n of names) {
    const p = path.join(dir, n);
    out = statSync(p).isDirectory() ? out.concat(walk(p)) : out.concat(p);
  }
  return out;
}

const rel = (p: string) => path.relative(SRC, p).replace(/\\/g, '/');
const files = ROOTS.flatMap(walk).filter((p) => /\.(tsx?|css)$/.test(p));
const read = (p: string) => readFileSync(p, 'utf8');
const strip = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

/** CSS named colours (CSS Color 4), plus currentcolor excluded on purpose (it is a token-safe keyword). */
const NAMED = 'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'.split(' ');
const COLOUR_FN = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
const HEX = /#[0-9a-f]{3,8}\b/i;
const NAMED_RE = new RegExp(`:\\s*[^;{}]*\\b(?:${NAMED.join('|')})\\b`, 'i');

/** Exempt from the line cap by name: generated token CSS and the generated JSON fixtures (data, not code). */
const LINE_CAP_EXEMPT = /(\.generated\.|\/fixtures\/[^/]+\.json$)/;

function violations() {
  const v: string[] = [];
  for (const f of files) {
    const r = rel(f);
    const text = read(f);
    const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
    if (!LINE_CAP_EXEMPT.test(r) && lines > 400) v.push(`${r}: ${lines} lines (cap 400)`);
    if (/\.tsx?$/.test(r)) {
      const code = strip(text);
      if (!r.startsWith('components/floor/keys/') && /['"`]keydown['"`]|\bonKeyDown\b/.test(code)) v.push(`${r}: raw keydown listener (use components/floor/keys)`);
      if (!/^lib\/floor\/door[^/]*\.ts$/.test(r) && /\bJSON\.parse\b/.test(code)) v.push(`${r}: JSON.parse outside lib/floor/door*.ts`);
    }
    if (r.endsWith('.module.css')) {
      const css = strip(text);
      for (const m of css.matchAll(/font(?:-size)?\s*:[^;{}]*?(\d+(?:\.\d+)?)px/g)) if (Number(m[1]) < 12) v.push(`${r}: font size ${m[1]}px under the 12px floor`);
      for (const decl of css.split(/[;{}]/)) {
        if (!decl.includes(':')) continue;
        if (HEX.test(decl) || COLOUR_FN.test(decl) || NAMED_RE.test(decl)) v.push(`${r}: colour literal in "${decl.trim()}" (use a token)`);
      }
    }
  }
  return v;
}

describe('Floor Plan v2 gates at zero', () => {
  it('scans the Floor Plan trees', () => {
    expect(files.length).toBeGreaterThan(10);
    expect(files.some((f) => f.endsWith('.module.css'))).toBe(true);
  });

  it('has no gate violation', () => {
    expect(violations()).toEqual([]);
  });
});
