#!/usr/bin/env node
/**
 * Check a starter folder against the starter contract (poof/standard/starters/README.md).
 *   node tools/check.mjs game [--genre <id>]
 * Prints every problem and exits 1 if there is any.
 */
import fs from 'node:fs'; import path from 'node:path';
const a = process.argv.slice(2); const dir = path.resolve(a[0] ?? 'game');
const genre = (() => { const i = a.indexOf('--genre'); return i >= 0 ? a[i + 1] : null; })();
const problems = []; const need = (f) => { if (!fs.existsSync(path.join(dir, f))) problems.push(`missing ${f}`); };
['game.poof.json', 'index.html', 'main.ts', 'theme.json', 'SHAPE.md', 'README.md'].forEach(need);
const json = (f) => {
  try {
    const value = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) return value;
    problems.push(`${f} must be a JSON object`);
  } catch (e) {
    problems.push(`${f}: ${e.message}`);
  }
  return null;
};
const game = json('game.poof.json');
if (game) { if (game.format !== 'pof.engine-game/1') problems.push('game.poof.json format must be pof.engine-game/1'); if (genre && game.id !== genre) problems.push(`game.poof.json id must be ${genre}`); }
const theme = json('theme.json');
if (theme) {
  if (theme.format !== 'pof.starter-theme/1') problems.push('theme.json format must be pof.starter-theme/1');
  for (const k of ['palette', 'names', 'tuning']) if (!theme[k] || typeof theme[k] !== 'object' || Array.isArray(theme[k])) problems.push(`theme.json ${k} must be an object`);
  if (!Array.isArray(theme.variants)) problems.push('theme.json variants must be an array');
}
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name === '.git' || e.name === 'node_modules' ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = fs.existsSync(dir) ? walk(dir) : [];
for (const f of files.filter((x) => /\.(ts|js|mjs|html)$/.test(x))) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/(?:import|export)[^'"`]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s+['"]([^'"]+)['"]/g)) {
    const spec = m[1] ?? m[2] ?? m[3];
    if (!spec.startsWith('.') && !spec.startsWith('/') && !spec.startsWith('@pof-std/')) problems.push(`${path.relative(dir, f)} imports "${spec}" (only @pof-std/* and relative files)`);
  }
  if (/https?:\/\/(?!127\.0\.0\.1|localhost)[^\s'"`)]+/.test(src) && !/\.md$/.test(f)) {
    const hit = src.match(/https?:\/\/(?!127\.0\.0\.1|localhost)[^\s'"`)]+/)[0];
    if (!/w3\.org/.test(hit)) problems.push(`${path.relative(dir, f)} references ${hit} (no network)`);
  }
}
const art = files.filter((f) => f.split(path.sep).includes('art'));
const artBytes = art.reduce((s, f) => s + fs.statSync(f).size, 0);
const nonWebp = art.filter((f) => !/\.webp$/i.test(f));
if (artBytes > 1.5 * 1024 * 1024) problems.push(`art/ is ${(artBytes / 1048576).toFixed(2)} MB (max 1.5 MB)`);
if (nonWebp.length) problems.push(`art/ holds non-webp files: ${nonWebp.map((f) => path.basename(f)).join(', ')}`);
const total = files.reduce((s, f) => s + fs.statSync(f).size, 0);
console.log(`${path.basename(dir)}: ${files.length} files, ${(total / 1048576).toFixed(2)} MB, art ${(artBytes / 1048576).toFixed(2)} MB`);
if (problems.length) { console.log(`PROBLEMS (${problems.length}):\n- ${problems.join('\n- ')}`); process.exit(1); }
console.log('contract: ok');
