// The build's last step drops the showcase games from the export (they are not hosted, owner decision 2026-12-19),
// from the folder this build wrote: out/ by default, $POOF_MARKET_DIST_DIR when a build has its own.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../scripts/strip-play.mjs', import.meta.url));

describe('strip-play', () => {
  let cwd = '';
  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'poof-strip-'));
  });
  afterEach(() => fs.rmSync(cwd, { recursive: true, force: true }));

  const exported = (dir: string) => {
    fs.mkdirSync(path.join(cwd, dir, 'play', 'jrpg'), { recursive: true });
    fs.writeFileSync(path.join(cwd, dir, 'play', 'jrpg', 'index.html'), '<!doctype html>');
    fs.writeFileSync(path.join(cwd, dir, 'index.html'), '<!doctype html>');
  };
  const run = (env: Record<string, string> = {}) => {
    const clean = { ...process.env, ...env };
    if (!('POOF_MARKET_DIST_DIR' in env)) delete clean.POOF_MARKET_DIST_DIR;
    if (!('SHOWCASE_PLAY' in env)) delete clean.SHOWCASE_PLAY;
    return spawnSync(process.execPath, [SCRIPT], { cwd, env: clean, encoding: 'utf8' });
  };
  const has = (p: string) => fs.existsSync(path.join(cwd, p));

  it('drops out/play and keeps the rest of the export', () => {
    exported('out');
    expect(run().status).toBe(0);
    expect(has('out/play')).toBe(false);
    expect(has('out/index.html')).toBe(true);
  });

  it('drops the games from a build that has its own directory', () => {
    exported('.build-shelf');
    expect(run({ POOF_MARKET_DIST_DIR: '.build-shelf' }).status).toBe(0);
    expect(has('.build-shelf/play')).toBe(false);
    expect(has('.build-shelf/index.html')).toBe(true);
  });

  it('keeps them when the build asks to (SHOWCASE_PLAY=1)', () => {
    exported('out');
    expect(run({ SHOWCASE_PLAY: '1' }).status).toBe(0);
    expect(has('out/play/jrpg/index.html')).toBe(true);
  });

  it('fails, instead of passing in silence, when there is no export to clean', () => {
    const r = run({ POOF_MARKET_DIST_DIR: '.build-typo' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('no export directory');
  });
});
