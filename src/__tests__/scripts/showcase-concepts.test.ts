import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { makeTempDir } from '../helpers/temp-dirs';

const scripts = path.join('scripts', 'showcase-concepts');
const genre = 'mm-dnd-rpg';
const selected = 'the-last-seat-home';
const missing = 'the-sunken-ticket-office';

function writeConcepts(out: string, slugs: string[]) {
  const dir = path.join(out, 'concepts');
  mkdirSync(dir, { recursive: true });
  const concepts = slugs.map((slug) => ({
    slug,
    title: slug.replaceAll('-', ' '),
    tagline: 'Catch the night train.',
    pitch: 'Find a way out before the last train leaves.',
    coreLoop: 'Explore and face encounters.',
    twist: 'A ghost can open a hidden passage.',
    palette: ['#142131', '#e4effa'],
    pofFit: 'Track encounters and the station.',
    scopeNote: 'One short dungeon.',
  }));
  writeFileSync(path.join(dir, `${genre}.json`), JSON.stringify({ genre, concepts }));
}

function run(script: string, args: string[], cwd = process.cwd()) {
  const result = spawnSync(process.execPath, [path.join(scripts, script), ...args], {
    cwd,
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  return { status: result.status, output: result.stdout + result.stderr };
}

it.each([0, 1, 50])('builds index.html with %i concepts from a checkout path containing a space', (count) => {
  const temp = makeTempDir('concept-review-');
  const checkout = path.join(temp, 'Poof checkout');
  cpSync(scripts, path.join(checkout, scripts), { recursive: true });
  const out = path.join(temp, 'review output');
  const slugs = Array.from({ length: count }, (_, i) => i === 0 ? selected : `concept-${i}`);
  writeConcepts(out, slugs);

  const { status, output } = run('build.mjs', ['--out', out], checkout);
  expect(status, output).toBe(0);
  const html = readFileSync(path.join(out, 'index.html'), 'utf8');
  expect(html.match(/<article class="row"/g) ?? []).toHaveLength(count);
  for (const slug of slugs) {
    expect(html).toContain(`data-id="${genre}--${slug}"`);
    expect(html).toContain(`<h3>${slug.replaceAll('-', ' ')} <em>`);
  }
});

it('queues the selected screenshot despite many unselected concepts missing screens', () => {
  const out = makeTempDir('concept-queue-');
  writeConcepts(out, [missing, selected, ...Array.from({ length: 50 }, (_, i) => `missing-screen-${i}`)]);

  const { status, output } = run('queue.mjs', ['--out', out, '--only', selected]);
  expect(status, output).toBe(0);
  const jobs = JSON.parse(readFileSync(path.join(out, 'queue.json'), 'utf8'));
  expect(jobs).toEqual([{ name: `${genre}--${selected}`, prompt: expect.stringContaining('CAMERA:') }]);
});

it.each([
  { mode: 'the full queue', args: [] },
  { mode: 'a targeted queue', args: ['--only', missing] },
])('rejects a missing screen in $mode', ({ args }) => {
  const out = makeTempDir('concept-queue-');
  writeConcepts(out, [selected, missing]);

  const { status, output } = run('queue.mjs', ['--out', out, ...args]);
  expect(status, output).toBe(1);
  expect(output).toContain(`${genre}/${missing}: no screen`);
  expect(existsSync(path.join(out, 'queue.json'))).toBe(false);
});

it('writes an empty queue when --only matches no concept', () => {
  const out = makeTempDir('concept-queue-');
  writeConcepts(out, [selected, missing]);

  const { status, output } = run('queue.mjs', ['--out', out, '--only', 'absent']);
  expect(status, output).toBe(0);
  expect(JSON.parse(readFileSync(path.join(out, 'queue.json'), 'utf8'))).toEqual([]);
});

it('rejects a selected screen whose look names its own slug instead of a registered look', () => {
  const checkout = makeTempDir('concept-queue-checkout-');
  cpSync(scripts, path.join(checkout, scripts), { recursive: true });
  appendFileSync(path.join(checkout, scripts, 'screens.mjs'),
    `\nSCREENS['${missing}'] = { look: '${missing}' };\n`);
  const out = path.join(checkout, 'out');
  writeConcepts(out, [selected, missing]);

  const skipped = run('queue.mjs', ['--out', out, '--only', selected], checkout);
  expect(skipped.status, skipped.output).toBe(0);

  const rejected = run('queue.mjs', ['--out', out, '--only', missing, '--file', 'invalid.json'], checkout);
  expect(rejected.status, rejected.output).toBe(1);
  expect(rejected.output).toContain(`${genre}/${missing}: unknown look ${missing}`);
  expect(existsSync(path.join(out, 'invalid.json'))).toBe(false);
});
