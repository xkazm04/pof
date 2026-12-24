#!/usr/bin/env node
/**
 * Fills a THROWAWAY Poof with a game of the owner's size (about 1,350 records), through the real write routes, so the
 * probes beside this file measure the plan under load. The names are made up; the pictures are real files of the game.
 *
 *   node scripts/perf/seed.mjs --root <game folder with pof.game.json> [--url http://localhost:3947] [--records 150]
 *
 * It refuses the port of the owner's own Poof (3001): start another one with POF_DB_PATH on a scratch file.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { appData, writeHeaders } from '../app.mjs';

const args = process.argv.slice(2), opt = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args[i + 1]; };
const base = opt('--url', 'http://localhost:3947').replace(/\/$/, ''), root = opt('--root'), PER = Number(opt('--records', '150'));
if (!root || new URL(base).port === '3001') { console.error('usage: node scripts/perf/seed.mjs --root <game folder> [--url <a throwaway Poof, never port 3001>] [--records 150]'); process.exit(2); }

const post = (url, body) => appData(`${base}${url}`, { method: 'POST', headers: writeHeaders(), body: JSON.stringify(body) });
const game = JSON.parse(fs.readFileSync(path.join(root, 'pof.game.json'), 'utf8')).id;
await post('/api/games', { root: path.resolve(root) });
const write = (op, fields) => post(`/api/games/${game}/status/write`, { op, by: 'perf seed', ...fields });

/** What the game keeps: its tracked files, or everything in a folder that is no repository of its own (`scripts/try.mjs` makes one). */
const files = fs.existsSync(path.join(root, '.git'))
  ? execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0')
  : fs.readdirSync(root, { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/'));
const pictures = files.filter((f) => /\.(png|webp)$/i.test(f) && !/["'#%?]/.test(f)), pic = (i) => pictures[(i * 37) % pictures.length];
const STATES = ['done', 'partial', 'todo', 'done', 'na'], state = (i) => STATES[i % STATES.length];
const words = (i) => `Entry ${i}: a sentence of ordinary length that says what this thing is for and how a player meets it in the game.`;

const COLLECTIONS = ['weapons', 'vehicles', 'enemies', 'districts', 'props', 'pickups', 'outfits', 'effects', 'signs'];
const PARTS = ['Concept', 'Model', 'Animation', 'Sound', 'In game'];
for (const [c, collection] of COLLECTIONS.entries()) {
  await write('setRecords', {
    collection, label: collection[0].toUpperCase() + collection.slice(1), group: ['World', 'Play', 'Look'][c % 3], parts: PARTS,
    records: Array.from({ length: PER }, (_, i) => ({
      id: `${collection}-${i}`, name: `${collection.slice(0, -1)} ${i}`, category: `class ${i % 7}`, tags: [`tier-${i % 4}`, `act-${i % 3}`], summary: words(i),
      image: pic(c * 1000 + i), files: [pic(c * 1000 + i), pic(c * 1000 + i + 1)], data: { damage: i % 40, cost: i * 5, weight: (i % 9) / 2, rarity: ['common', 'rare', 'unique'][i % 3] },
      links: [{ collection: COLLECTIONS[c === 0 ? 0 : c - 1], id: `${COLLECTIONS[c === 0 ? 0 : c - 1]}-${i}`, why: 'used with' }],
      parts: Object.fromEntries(PARTS.map((p, k) => [p, { state: state(i + k), note: words(k), ...(k === 0 ? { proof: pic(c * 1000 + i) } : {}) }])),
      source: `docs/${collection}.md`,
    })),
  });
}

const DECISIONS = ['vision.pitch', 'vision.feeling', 'vision.audience', 'vision.scope', 'play.genre', 'play.loop', 'play.verbs', 'play.camera', 'play.input', 'play.difficulty', 'story.setting', 'story.structure', 'story.cast', 'story.world', 'systems.combat', 'systems.economy', 'systems.ai', 'systems.save', 'look.art', 'look.ui', 'look.music', 'tech.engine', 'tech.platforms', 'tech.tests', 'ship.stores', 'ship.price', 'ship.milestones', 'rights.licenses'];
for (const [i, dimension] of DECISIONS.entries()) await write('writeDecision', { dimension, action: 'propose', proposal: `${words(i)} `.repeat(3).trim() });
for (let i = 0; i < 40; i++) await write('openProblem', { id: `perf-${i}`, kind: 'defect', dimension: DECISIONS[i % DECISIONS.length], severity: i % 5 ? 'attention' : 'blocked', title: `Problem ${i}`, detail: words(i) });
for (let i = 0; i < 20; i++) await write('recordMetric', { id: `metric-${i}`, label: `Metric ${i}`, kind: ['perf', 'size', 'quality'][i % 3], value: 10 + i, unit: 'ms', target: 20, better: 'lower' });
await write('setProduction', {
  acts: [1, 2, 3].map((n) => ({ id: `act-${n}`, label: `Act ${n}`, minutes: 90, beats: Array.from({ length: 12 }, (_, i) => ({ label: `Beat ${n}.${i}`, state: state(i) })) })),
  characters: Array.from({ length: 40 }, (_, i) => ({ id: `character-${i}`, name: `Character ${i}`, image: { path: pic(9000 + i) }, acts: [`act-${1 + (i % 3)}`], facets: Object.fromEntries(['visual', 'animation', 'sound'].map((f, k) => [f, { items: [{ label: 'Base', state: state(i + k) }, { label: 'Final', state: state(i + k + 1) }] }])) })),
  inventory: [], metrics: [],
});
const assets = [...new Set(Array.from({ length: 400 }, (_, i) => pic(20_000 + i)))].map((p) => ({ id: p, name: path.basename(p), category: 'picture', path: p, tool: 'perf seed' }));
await write('importAssets', { assets: assets.filter((a) => /^[A-Za-z0-9][A-Za-z0-9._\-/ ]{0,255}$/.test(a.id)) });
console.log(JSON.stringify({ game, records: COLLECTIONS.length * PER, collections: COLLECTIONS.length, decisions: DECISIONS.length, problems: 40, assets: assets.length }));
