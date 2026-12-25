// @vitest-environment node
/**
 * Every script that costs money or starts agents, run in a child with no provider key, `fetch` replaced and every way
 * of starting a process replaced: without --yes nothing is reached. FAKES ONLY, with a yes too.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const top = makeTempDir('pof-consent-');
afterAll(() => { fs.rmSync(top, { recursive: true, force: true }); });

const PRELOAD = `
import cp from 'node:child_process';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
const note = (kind, args) => process.stderr.write(kind + ' ' + JSON.stringify(args) + '\\n');
globalThis.fetch = async (url) => { note('FETCH', [String(url)]); throw new Error('no network in this test'); };
cp.spawn = (cmd, args) => {
  note('SPAWN', [cmd, args]);
  const child = Object.assign(new EventEmitter(), { pid: 1, stdin: { on() {}, end() {} }, stdout: new EventEmitter(), stderr: new EventEmitter(), kill() {} });
  setImmediate(() => child.emit('close', 0));
  return child;
};
for (const name of ['spawnSync', 'execFileSync', 'execSync', 'execFile', 'exec']) cp[name] = (cmd, args) => { note('SPAWN', [cmd, args]); return { status: 0, stdout: '', stderr: '' }; };
syncBuiltinESMExports();
`;
const preload = path.join(top, 'preload.mjs');
fs.writeFileSync(preload, PRELOAD);

function run(script: string, args: string[]) {
  const dir = makeTempDir('pof-consent-run-');
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) if (/_KEY|TOKEN|^PATH$/i.test(k)) delete env[k];
  Object.assign(env, { PATH: dir, HOME: dir, USERPROFILE: dir, TEMP: dir, TMP: dir, TMPDIR: dir, POOF_SHOWCASE_ROOT: path.join(dir, 'showcase') });
  const file = (name: string, text: string) => { fs.writeFileSync(path.join(dir, name), text); return path.join(dir, name); };
  const filled = args.map((a) => a
    .replace('{brief}', () => file('BRIEF.md', 'build it'))
    .replace('{queue}', () => file('queue.json', JSON.stringify([{ name: 'one', prompt: 'a picture of a small harbour town' }])))
    .replace('{dir}', dir));
  // cwd is the empty folder, so that no script can read a key from a .env file.
  const r = spawnSync(process.execPath, ['--import', pathToFileURL(preload).href, path.resolve(script), ...filled], { encoding: 'utf8', cwd: dir, env, timeout: 60_000 });
  const reached = r.stderr.split(/\r?\n/).filter((l) => /^(FETCH|SPAWN) /.test(l));
  return { status: r.status, stdout: r.stdout, reached, dir };
}

const CASES: [string, string[], RegExp[]][] = [
  ['scripts/visual-gen/pof_leonardo.mjs', ['--prompt', 'p', '--output', '{dir}/o.png'], [/1 picture from Leonardo/, /credits/]],
  ['shots/leo_video_gen.mjs', ['--prompt', 'p', '--mode', 'i2v'], [/hailuo-2_3-fast/, /start picture/, /128/]],
  ['shots/veo_gen.mjs', [], [/veo-3\.0-fast/]],
  ['scripts/showcase-concepts/codex-draw.mjs', ['--queue', '{queue}', '--out', '{dir}/img'], [/draw 1 pictures/]],
  ['scripts/showcase-concepts/concepts.mjs', ['--out', '{dir}/out', '--only', 'jrpg,hex-tbs'], [/start 2 Codex agents/]],
  ['scripts/showcase-build/lane.mjs', ['--cwd', '{dir}', '--brief', '{brief}', '--hours', '3'], [/start 1 Codex agent/, /3 hours/]],
  ['scripts/showcase-build/run.mjs', ['--only', 'jrpg,hex-tbs', '--hours', '5'], [/start 2 Codex agents/, /5 hours/]],
  ['scripts/showcase-build/starters.mjs', ['--only', 'racing,horror', '--root', '{dir}/starters'], [/start 2 Codex agents/]],
];

describe('without --yes', () => {
  it.each(CASES)('%s says what it would do and reaches nothing', (script, args, said) => {
    const r = run(script, args);
    expect(r.status).toBe(4);
    expect(r.stdout).toContain(`POF_NEEDS_YES ${script}`);
    expect(r.stdout).toContain('--yes');
    for (const line of said) expect(r.stdout).toMatch(line);
    expect(r.reached).toEqual([]);
    for (const made of ['img', 'out', 'starters', 'showcase', 'lane-run']) expect(fs.existsSync(path.join(r.dir, made))).toBe(false);
  });
});

describe('with --yes', () => {
  it.each([
    ['scripts/showcase-concepts/codex-draw.mjs', ['--queue', '{queue}', '--out', '{dir}/img', '--yes']],
    ['scripts/showcase-concepts/concepts.mjs', ['--out', '{dir}/out', '--only', 'jrpg', '--yes']],
  ])('%s goes on to start Codex', (script, args) => {
    const r = run(script, args);
    expect(r.stdout).not.toContain('POF_NEEDS_YES');
    expect(r.reached.some((l) => l.startsWith('SPAWN ["codex"'))).toBe(true);
  });

  it('starters.mjs hands the yes on to each lane it starts', () => {
    const r = run('scripts/showcase-build/starters.mjs', ['--only', 'racing', '--root', '{dir}/starters', '--yes']);
    const lanes = r.reached.filter((l) => l.includes('lane.mjs'));
    expect(lanes).toHaveLength(1);
    expect(lanes[0]).toContain('"--yes"');
  });

  it('starters.mjs --prep-only needs no yes and starts no lane', () => {
    const r = run('scripts/showcase-build/starters.mjs', ['--only', 'racing', '--root', '{dir}/starters', '--prep-only']);
    expect(r.status).toBe(0);
    expect(r.reached.filter((l) => l.includes('lane.mjs'))).toEqual([]);
  });
});
