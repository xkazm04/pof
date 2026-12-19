#!/usr/bin/env node
/**
 * The light start, end to end, the way a new user's agent does it:
 *   node standard/packages/start/scripts/light-smoke.mjs [--remote <url|path>] [--keep] [--port <n>]
 *
 * In a fresh temp dir: sparse, blobless, depth-1 clone of the remote (default https://github.com/xkazm04/pof),
 * `git sparse-checkout set standard docs/knowledge`, `npm install` inside standard/, a fixture `ready` starter
 * in a temp starters dir, then `poof-start` from the CLONE as a child process (port 4522), HTTP 200 on its URL,
 * and a headless Chromium load with no `pageerror` (skipped, with a note, when Playwright does not resolve).
 * Prints timings and sizes; kills only its own child; deletes the temp dir unless --keep.
 *
 * A local path remote becomes a file:// URL (git ignores --filter on a plain path) and its upload-pack is run
 * with uploadpack.allowFilter=true, so the clone is as light as a GitHub one.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HOST_REPO = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..', '..');
const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : def;
};
const remoteArg = opt('--remote', 'https://github.com/xkazm04/pof');
const keep = argv.includes('--keep');
const port = Number(opt('--port', '4522'));

const tmp = mkdtempSync(join(tmpdir(), 'poof-light-'));
const clone = join(tmp, 'poof');
const t0 = Date.now();
const timings = {};
const lap = (k, since) => (timings[k] = `${((Date.now() - since) / 1000).toFixed(1)} s`);
const log = (s) => process.stdout.write(`${s}\n`);
// The clone and the CLI's git run with no inherited repo location and an isolated identity.
const env = { ...process.env };
for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_COMMON_DIR', 'GIT_PREFIX']) delete env[k];
writeFileSync(join(tmp, 'gitconfig'), '[user]\n\tname = Poof Light Smoke\n\temail = poof-light-smoke@localhost\n');
env.GIT_CONFIG_GLOBAL = join(tmp, 'gitconfig');

function run(cmd, args, cwd, label) {
  // npm is npm.cmd on Windows and needs a shell; give the shell one fixed command string (no user input in it).
  const shell = process.platform === 'win32' && cmd === 'npm';
  const r = shell
    ? spawnSync([cmd, ...args].join(' '), { cwd, env, encoding: 'utf8', shell: true, windowsHide: true })
    : spawnSync(cmd, args, { cwd, env, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error(`${label} failed (exit ${r.status}):\n${r.stderr || r.stdout || r.error}`);
  return r;
}
function sizeOf(p) {
  let st;
  try {
    st = statSync(p, { throwIfNoEntry: false });
  } catch {
    return 0;
  }
  if (st === undefined) return 0;
  if (!st.isDirectory()) return st.size;
  return readdirSync(p).reduce((sum, n) => sum + sizeOf(join(p, n)), 0);
}
const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;

function writeFixture(dir) {
  const game = join(dir, 'platformer');
  mkdirSync(join(game, 'data'), { recursive: true });
  const j = (x) => `${JSON.stringify(x, null, 2)}\n`;
  writeFileSync(join(dir, 'index.json'), j({ format: 'pof.starters/1', starters: [{ genre: 'platformer', framework: 'web-action', dir: 'platformer', title: 'Platformer', pitch: 'Run and jump to the goal.', status: 'ready' }] }));
  writeFileSync(join(game, 'game.poof.json'), j({ format: 'pof.engine-game/1', id: 'platformer', title: 'Platformer', version: '0.1.0', data: ['data/level.json'], saves: { stores: ['local'] } }));
  writeFileSync(join(game, 'data', 'level.json'), j({ goal: 10 }));
  writeFileSync(join(game, 'theme.json'), j({ format: 'pof.starter-theme/1', palette: { background: '#101018' }, names: { game: 'Jump' }, tuning: { speed: 1 }, variants: [] }));
  writeFileSync(join(game, 'index.html'), '<!doctype html>\n<html><head><meta charset="utf-8"><title>Smoke</title></head><body><div id="t">loading</div><script type="module" src="./main.ts"></script></body></html>\n');
  // Imports a Standard package, so the @pof-std alias is proven for a game folder outside the clone.
  writeFileSync(join(game, 'main.ts'), "import { GAME_FORMAT } from '@pof-std/contracts';\nconst el = document.getElementById('t');\nif (el) el.textContent = `ready ${GAME_FORMAT}`;\n(window as unknown as { __game: unknown }).__game = { ready: true, state: () => ({}) };\n");
}

async function waitFor200(url, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await fetch(url);
      if (r.status === 200) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

/**
 * A launched headless Chromium from the host repo's Playwright, else the clone's. A Playwright whose browser
 * build is not downloaded on this machine is skipped for the next one.
 */
async function launchChromium() {
  const notes = [];
  // The host repo's first: Playwright refuses to load a second copy into one process, and the host's is the
  // one whose browsers this machine has downloaded; the clone's fresh install may want a newer build.
  for (const base of [join(HOST_REPO, 'package.json'), join(clone, 'standard', 'package.json')]) {
    let chromium;
    try {
      chromium = createRequire(base)('@playwright/test').chromium;
    } catch (e) {
      notes.push(`no @playwright/test from ${base}: ${String(e instanceof Error ? e.message : e).split('\n')[0]}`);
      continue;
    }
    try {
      return { browser: await chromium.launch({ headless: true }), from: base, notes };
    } catch (e) {
      notes.push(`Playwright from ${base} could not launch: ${String(e instanceof Error ? e.message : e).split('\n')[0]}`);
    }
  }
  return { browser: null, notes };
}

let child;
let failed = false;
try {
  const isPath = existsSync(remoteArg);
  const remote = isPath ? pathToFileURL(resolve(remoteArg)).href : remoteArg;
  const uploadPack = isPath ? ['--upload-pack', 'git -c uploadpack.allowFilter=true upload-pack'] : [];
  log(`remote: ${remote}\ntemp:   ${tmp}`);
  let t = Date.now();
  run('git', ['clone', '--depth', '1', '--filter=blob:none', '--sparse', ...uploadPack, remote, clone], tmp, 'git clone');
  run('git', ['sparse-checkout', 'set', 'standard', 'docs/knowledge'], clone, 'git sparse-checkout set');
  lap('clone + sparse checkout', t);
  const head = run('git', ['log', '-1', '--format=%h %s'], clone, 'git log').stdout.trim();
  log(`clone HEAD: ${head}`);

  t = Date.now();
  run('npm', ['install', '--no-audit', '--no-fund'], join(clone, 'standard'), 'npm install');
  lap('npm install (standard/)', t);

  const starters = join(tmp, 'starters');
  writeFixture(starters);
  const cli = join(clone, 'standard', 'packages', 'start', 'src', 'cli.ts');
  if (!existsSync(cli)) throw new Error(`the clone has no ${cli}: the remote does not carry poof-start yet`);
  const gameDir = join(tmp, 'games', 'smoke-run');
  t = Date.now();
  child = spawn(process.execPath, [cli, 'platformer', '--name', 'Smoke Run', '--starters', starters, '--dir', gameDir, '--port', String(port)], { cwd: join(clone, 'standard'), env, windowsHide: true });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  const url = await new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error(`no URL within 60 s; output:\n${out}`)), 60_000);
    const check = () => {
      const m = /play it:\s+(http:\/\/\S+)/.exec(out);
      if (m) {
        clearTimeout(timer);
        res(m[1]);
      }
    };
    child.stdout.on('data', check);
    child.on('exit', (code) => rej(new Error(`poof-start exited ${code}:\n${out}`)));
  });
  const ok = await waitFor200(url, 30_000);
  lap('poof-start to first HTTP 200', t);
  log(`\n--- poof-start output ---\n${out.trim()}\n---`);
  if (!ok) throw new Error(`${url} never answered 200`);
  log(`HTTP 200: ${url}`);

  const pw = await launchChromium();
  for (const n of pw.notes) log(`note: ${n}`);
  const browser = pw.browser;
  if (browser === null) log('browser step SKIPPED: no Playwright with a downloaded Chromium (see the notes above)');
  else {
    try {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(url, { waitUntil: 'load' });
      const end = Date.now() + 20_000;
      let ready = false;
      while (Date.now() < end && !ready) {
        const f = page.frames().find((fr) => fr.url().includes('/game/'));
        if (f) ready = await f.evaluate(() => window.__game?.ready === true).catch(() => false);
        if (!ready) await new Promise((r) => setTimeout(r, 250));
      }
      log(`browser (${pw.from}): game frame ready=${ready}, pageerrors=${errors.length}${errors.length ? `\n  ${errors.join('\n  ')}` : ''}`);
      if (!ready || errors.length > 0) failed = true;
    } finally {
      await browser.close();
    }
  }
  log(`\nsizes: checkout without node_modules ${mb(sizeOf(clone) - sizeOf(join(clone, 'standard', 'node_modules')) - sizeOf(join(clone, 'node_modules')))} (of which .git ${mb(sizeOf(join(clone, '.git')))}), standard/node_modules ${mb(sizeOf(join(clone, 'standard', 'node_modules')))}, new game ${mb(sizeOf(gameDir))}`);
} catch (e) {
  failed = true;
  log(`\nFAILED: ${e instanceof Error ? e.message : String(e)}`);
} finally {
  if (child && child.exitCode === null) child.kill();
  lap('total', t0);
  log(`timings: ${Object.entries(timings).map(([k, v]) => `${k} ${v}`).join(' | ')}`);
  await new Promise((r) => setTimeout(r, 500));
  if (keep) log(`kept: ${tmp}`);
  else rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  process.exitCode = failed ? 1 : 0;
}
