#!/usr/bin/env node
/**
 * gen-tokens - writes the Floor Plan's token CSS from `src/components/floor/tokens/tokens.ts` (port WP0).
 *
 *   node scripts/floor/gen-tokens.mjs                         write src/components/floor/tokens/tokens.generated.css
 *   node scripts/floor/gen-tokens.mjs --check                 exit 1 when the file on disk is stale
 *   node scripts/floor/gen-tokens.mjs --verify-prototype [d]  exit 1 unless every value is byte-equal to the
 *                                                             prototype (`d` = its app dir; default the keeper)
 *
 * The drift gate in CI is `src/__tests__/components/floor/tokens.test.ts` (it runs the same renderer); this script
 * is the writer. Node imports the `.ts` sources directly (type stripping, Node >= 22.18).
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';

// The app's package.json has no "type": importing a .ts module warns once per file; the warning is noise here.
const emitWarning = process.emitWarning.bind(process);
process.emitWarning = (w, ...rest) => (String(w).includes('Module type of file') ? undefined : emitWarning(w, ...rest));

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = path.join(ROOT, 'src', 'components', 'floor', 'tokens');
const OUT = path.join(DIR, 'tokens.generated.css');
const { renderTokensCss } = await import(pathToFileURL(path.join(DIR, 'renderCss.ts')).href);
const tokens = await import(pathToFileURL(path.join(DIR, 'tokens.ts')).href);
const args = process.argv.slice(2);

/** The `:root` declarations of a prototype stylesheet, comments dropped, values verbatim. */
function rootDecls(css) {
  const open = css.indexOf('{', css.indexOf(':root'));
  let depth = 0, end = open;
  for (let i = open; i < css.length; i++) { if (css[i] === '{') depth++; else if (css[i] === '}' && --depth === 0) { end = i; break; } }
  const body = css.slice(open + 1, end).replace(/\/\*[\s\S]*?\*\//g, '');
  const out = [];
  let buf = '', par = 0;
  for (const ch of body) {
    if (ch === '(') par++;
    if (ch === ')') par--;
    if (ch === ';' && par === 0) { if (buf.trim()) out.push(buf); buf = ''; } else buf += ch;
  }
  if (buf.trim()) out.push(buf);
  return out.map((d) => { const t = d.trimStart(); const i = t.indexOf(':'); return [t.slice(2, i).trim(), t.slice(i + 1).trim()]; });
}

function verifyPrototype(appDir) {
  const sandbox = { window: {}, document: { documentElement: { style: { setProperty() {} }, dataset: {} }, readyState: 'complete', body: null, images: [], addEventListener() {}, querySelector: () => null } };
  vm.runInNewContext(fs.readFileSync(path.join(appDir, 'themes.js'), 'utf8'), sandbox);
  const universal = sandbox.window.PoofThemes.THEMES.universal.tokens;
  const want = [...Object.entries(universal), ...rootDecls(fs.readFileSync(path.join(appDir, 'style.css'), 'utf8')), ...rootDecls(fs.readFileSync(path.join(appDir, 'common.css'), 'utf8'))];
  const have = [...Object.entries(tokens.UNIVERSAL_TOKENS), ...tokens.LAYER2_ROLES];
  const diffs = [];
  if (want.length !== have.length) diffs.push(`count: prototype ${want.length}, tokens.ts ${have.length}`);
  want.forEach(([k, v], i) => {
    const [hk, hv] = have[i] ?? [];
    if (hk === k && tokens.CONTRAST_CHANGES[k] === v) return;
    if (hk !== k || hv !== v) diffs.push(`#${i} prototype --${k}: ${JSON.stringify(v)}  tokens.ts --${hk}: ${JSON.stringify(hv)}`);
  });
  const style = fs.readFileSync(path.join(appDir, 'style.css'), 'utf8');
  for (const [wing, value] of tokens.WING_ROLES) if (!style.includes(`.w-${wing} { --wing: ${value}; }`)) diffs.push(`wing ${wing}: ${value} not in style.css`);
  for (const [name, value] of tokens.WING_DERIVED) if (!style.includes(`--${name}: ${value};`)) diffs.push(`--${name}: ${value} not in style.css`);
  return { diffs, count: have.length + tokens.WING_ROLES.length + tokens.WING_DERIVED.length };
}

const css = renderTokensCss();
if (args.includes('--verify-prototype')) {
  const i = args.indexOf('--verify-prototype');
  const appDir = args[i + 1] && !args[i + 1].startsWith('--') ? path.resolve(args[i + 1]) : path.join(ROOT, '.contest', 'prototypes', 'floorplan-v2-baseline', 'app');
  if (!fs.existsSync(appDir)) {
    process.stderr.write(`no prototype at ${appDir}: it was never in git. Name a copy after --verify-prototype.\n`);
    process.exit(1);
  }
  const { diffs, count } = verifyPrototype(appDir);
  if (diffs.length) { process.stderr.write(diffs.join('\n') + '\n'); process.exit(1); }
  process.stdout.write(`tokens.ts matches the prototype byte for byte (${count} values)\n`);
} else if (args.includes('--check')) {
  const onDisk = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (onDisk !== css) { process.stderr.write('tokens.generated.css is stale: run node scripts/floor/gen-tokens.mjs\n'); process.exit(1); }
  process.stdout.write('tokens.generated.css is current\n');
} else {
  fs.writeFileSync(OUT, css);
  process.stdout.write(`wrote ${path.relative(ROOT, OUT).replace(/\\/g, '/')} (${css.split('\n').length - 1} lines)\n`);
}
