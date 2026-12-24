// @vitest-environment node
/** scripts/genre-intel/clone.mjs over local repos: a clone that was cut off is never kept as evidence. No network. */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { readMarker } from '../../../scripts/storage/scratch.mjs';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const top = makeTempDir('poof-genre-');
afterAll(() => { fs.rmSync(top, { recursive: true, force: true }); });
const repo = path.join(top, 'src');
fs.mkdirSync(repo);
fs.writeFileSync(path.join(repo, 'game.js'), 'whole');
const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-C', repo, ...a], { stdio: 'pipe' });
git('init', '-q'); git('add', '.'); git('commit', '-q', '-m', 'one');

function clone(name: string, url: string, before?: (dir: string) => void): { code: number | null; dest: string; index: { fullName: string }[] } {
  const dest = path.join(top, name);
  const manifest = path.join(top, `${name}.json`);
  fs.writeFileSync(manifest, JSON.stringify({ genres: { jrpg: [{ fullName: 'a/b', url, size: 1 }] } }));
  before?.(path.join(dest, 'jrpg', 'a__b'));
  const r = spawnSync(process.execPath, ['scripts/genre-intel/clone.mjs', '--manifest', manifest, '--dest', dest], { encoding: 'utf8' });
  return { code: r.status, dest, index: JSON.parse(fs.readFileSync(path.join(dest, 'jrpg', '_index.json'), 'utf8')) };
}

describe('genre-intel clone', () => {
  it('starts over on a clone that was cut off, and marks the folder as scratch', () => {
    const r = clone('cut', pathToFileURL(repo).href, (dir) => fs.mkdirSync(path.join(dir, '.git'), { recursive: true }));
    expect(fs.existsSync(path.join(r.dest, 'jrpg', 'a__b', 'game.js'))).toBe(true);
    expect(readMarker(r.dest).ok).toBe(true);
    expect(r.code).toBe(0);
  });
  it('exits 1 and lists nothing for a repo it could not clone', () => {
    const r = clone('gone', pathToFileURL(path.join(top, 'nowhere')).href);
    expect(r.index).toEqual([]);
    expect(r.code).toBe(1);
  });
});
