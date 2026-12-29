import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

it('queues the requested screenshot while an unselected concept still needs a screen', () => {
  const out = makeTempDir('concept-queue-');
  const genre = 'mm-dnd-rpg';
  const selected = 'the-last-seat-home';
  const concepts = [
    selected,
    'the-hoard-beneath-bellkeep',
    'the-fifth-deposition',
    'the-marzipan-siege',
    'the-sunken-ticket-office',
  ].map((slug) => ({
    slug,
    title: slug.replaceAll('-', ' '),
    tagline: 'Explore a forgotten station.',
    pitch: 'Find a way out before the last train leaves.',
    coreLoop: 'Explore and face encounters.',
    twist: 'A ghost can open a hidden passage.',
    artDirection: 'A snowbound station.',
    palette: ['#142131', '#e4effa', '#b57c42', '#373b56'],
    pofFit: 'Track encounters and the station.',
    scopeNote: 'One short dungeon.',
    imagePrompt: 'A railway platform in the snow.',
  }));
  mkdirSync(path.join(out, 'concepts'));
  writeFileSync(path.join(out, 'concepts', genre + '.json'), JSON.stringify({ genre, concepts }));

  const result = spawnSync(process.execPath, [
    'scripts/showcase-concepts/queue.mjs', '--out', out, '--only', selected,
  ], { encoding: 'utf8' });
  if (result.error) throw result.error;
  const queue = path.join(out, 'queue.json');
  expect(existsSync(queue), result.stdout + result.stderr).toBe(true);
  const jobs = JSON.parse(readFileSync(queue, 'utf8')) as { name: string }[];
  expect(jobs.map((job) => job.name)).toEqual([`${genre}--${selected}`]);
});
