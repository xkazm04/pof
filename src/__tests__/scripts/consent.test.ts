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
globalThis.fetch = async (url, init) => {
  const method = init?.method ?? 'GET';
  note('FETCH', [method, String(url)]);
  const fake = JSON.parse(process.env.FAKE_POOF ?? 'null');
  if (!fake) throw new Error('no network in this test');
  const data = method === 'GET' ? fake[String(url).split('/gtai/voice')[1]] ?? {} : { takes: [], voices: [], chars: 0 };
  return { status: 200, json: async () => ({ success: true, data }) };
};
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

function run(script: string, args: string[], extra: Record<string, string> = {}) {
  const dir = makeTempDir('pof-consent-run-');
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const k of Object.keys(env)) if (/_KEY|TOKEN|^PATH$/i.test(k)) delete env[k];
  Object.assign(env, { PATH: dir, HOME: dir, USERPROFILE: dir, TEMP: dir, TMP: dir, TMPDIR: dir, POOF_SHOWCASE_ROOT: path.join(dir, 'showcase'), ...extra });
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

describe('the paid commands of voice.mjs', () => {
  const VOICE = 'games/gtai/voice/voice.mjs';
  const FAKE = { FAKE_POOF: JSON.stringify({
    '': { queue: [{ questId: 'q1', lineId: 'l1', speaker: 'mara', text: 'x'.repeat(40) }] },
    '/voices': { voices: [{ id: 'v1', characterId: 'mara', status: 'cast', providerVoiceId: 'p', takeProfile: { model: 'eleven_multilingual_v2' } }] },
    '/casting?character=mara': { rounds: [{ round: { roundNo: 1, status: 'closed', sampleText: 'y'.repeat(120) } }] },
  }) };
  const round = '{"brief":"b","candidates":[{"label":"a","description":"d"},{"label":"c","description":"d"}]}';
  const roundFile = () => { const f = path.join(top, 'round.json'); fs.writeFileSync(f, round); return f; };
  const commands = (): [string, string[], RegExp[]][] => [
    ['takes', ['takes', '--line', 'l1', '--n', '3', '--direction', 'quiet'], [/3 take\(s\) of line l1 \(mara/, /eleven_multilingual_v2/, /40 characters of text x 3 = 120/]],
    ['design', ['design', '--character', 'mara'], [/one voice design for mara: 3 candidate/, /eleven_multilingual_ttv_v2/]],
    ['round', ['round', '--character', 'mara', '--file', roundFile()], [/design 2 voice\(s\) for mara/, /eleven_ttv_v3/, /120 characters of sample text x 2 = 240/]],
  ];

  it('without --yes each says what it would ask for and only reads from Poof', () => {
    for (const [, args, said] of commands()) {
      const r = run(VOICE, args, FAKE);
      expect(r.status).toBe(4);
      expect(r.stdout).toContain(`POF_NEEDS_YES ${VOICE}`);
      for (const line of said) expect(r.stdout).toMatch(line);
      expect(r.reached.filter((l) => !l.startsWith('FETCH ["GET"'))).toEqual([]);
    }
  });

  it('asks all the same when Poof does not answer, and calls what it can not count unknown', () => {
    const r = run(VOICE, ['takes', '--line', 'l1', '--n', '2']);
    expect(r.status).toBe(4);
    expect(r.stdout).toMatch(/characters unknown/);
  });

  it('with --yes each asks Poof for the work', () => {
    for (const [name, args] of commands()) {
      const posts = run(VOICE, [...args, '--yes'], FAKE).reached.filter((l) => l.startsWith('FETCH ["POST"'));
      expect(posts, name).toHaveLength(1);
    }
  });

  it('a free command needs no yes', () => {
    expect(run(VOICE, ['stock', '--character', 'mara', '--voice-id', 'p', '--name', 'n'], FAKE).stdout).not.toContain('POF_NEEDS_YES');
  });
});
