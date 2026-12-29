import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

it('builds the review page from a checkout path containing spaces', () => {
  const temp = makeTempDir('concept-review-');
  const checkout = path.join(temp, 'Poof checkout');
  const scripts = path.join('scripts', 'showcase-concepts');
  cpSync(scripts, path.join(checkout, scripts), { recursive: true });

  const out = path.join(temp, 'review');
  mkdirSync(path.join(out, 'concepts'), { recursive: true });
  const title = 'The Last Seat Home';
  writeFileSync(path.join(out, 'concepts', 'mm-dnd-rpg.json'), JSON.stringify({
    genre: 'mm-dnd-rpg',
    concepts: [
      ['the-last-seat-home', title],
      ['the-hoard-beneath-bellkeep', 'The Hoard Beneath Bellkeep'],
      ['the-fifth-deposition', 'The Fifth Deposition'],
      ['the-marzipan-siege', 'The Marzipan Siege'],
      ['thunder-walks-twice', 'Thunder Walks Twice'],
    ].map(([slug, name]) => ({
      slug,
      title: name,
      tagline: 'Catch the night train.',
      pitch: 'Find a way aboard a train at a snowbound station.',
      coreLoop: 'Explore the station and face its conductors.',
      twist: 'A ghost in the party can open a hidden passage.',
      artDirection: 'A winter railway platform.',
      palette: ['#142131', '#e4effa', '#b57c42', '#373b56'],
      pofFit: 'Track the station, party and encounters.',
      scopeNote: 'One station platform.',
      imagePrompt: 'A snow-covered platform at night.',
    })),
  }));

  const result = spawnSync(process.execPath, [path.join(scripts, 'build.mjs'), '--out', out], {
    cwd: checkout,
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  const page = path.join(out, 'index.html');
  expect(existsSync(page), result.stdout + result.stderr).toBe(true);
  expect(readFileSync(page, 'utf8')).toContain(title);
});
