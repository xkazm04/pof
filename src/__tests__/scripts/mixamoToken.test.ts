// @vitest-environment node
/** scripts/extract_mixamo_token.py over a made-up Chrome folder. LOCALAPPDATA points at it, so no real profile is read. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const TOKEN = `eyJ${'a'.repeat(20)}.${'b'.repeat(20)}.${'c'.repeat(20)}`;
const local = fs.mkdtempSync(path.join(os.tmpdir(), 'poof-chrome-'));
afterAll(() => { fs.rmSync(local, { recursive: true, force: true }); });
const db = path.join(local, 'Google', 'Chrome', 'User Data', 'Default', 'Local Storage', 'leveldb');
fs.mkdirSync(db, { recursive: true });
fs.writeFileSync(path.join(db, '1.log'), `https://www.mixamo.com access_token ${TOKEN}`);
const hasPython = spawnSync('python', ['--version']).status === 0;
const run = (...args: string[]) => spawnSync('python', ['-B', 'scripts/extract_mixamo_token.py', ...args], { encoding: 'utf8', env: { ...process.env, LOCALAPPDATA: local } }).stdout;

describe.skipIf(!hasPython)('extract_mixamo_token', () => {
  it('finds the token in the current user\'s Chrome folder without printing it', () => {
    const out = run();
    expect(out).toContain('PROFILE=Default');
    expect(out).not.toContain(TOKEN);
  });
  it('prints it when asked', () => {
    expect(run('--print-token')).toContain(`TOKEN=${TOKEN}`);
  });
});
