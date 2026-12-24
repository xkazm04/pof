#!/usr/bin/env node
/**
 * A throwaway Poof to look at a change: its own port, its own database in the temp folder, filled with a made-up game.
 * It never touches the owner's Poof (port 3001, `~/.pof`). `npm run look` finds the newest one by itself.
 *
 *   npm run try -- start [--seed small|large|none] [--root <a real game's folder>] [--build]
 *   npm run try -- list
 *   npm run try -- stop [<id>]        without an id: every one started from this checkout
 *
 * `start` prints one line of JSON (`id`, `url`, `game`, `db`, `pid`, `log`) and leaves the server running. It is the dev server, so an
 * edit shows at once; `--build` serves a production build instead, for a measurement. `small` is about 70 records, `large` 1,350.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { writeMarker } from './storage/scratch.mjs';
import { mainCheckout } from './tool-path.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const TRY_DIR = path.join(os.tmpdir(), 'poof-try');
/** The owner's own Poof. */
export const OWNER_PORT = 3001;
const SEEDS = { small: '8', large: '150' };
const READY_MS = 120_000;

const listens = (port) => new Promise((done) => {
  const s = net.connect({ port, host: '127.0.0.1' });
  s.once('connect', () => { s.destroy(); done(true); });
  s.once('error', () => done(false));
});

/** A port nobody uses, as the system gives it. */
export async function freePort() {
  for (;;) {
    const port = await new Promise((done, fail) => {
      const s = net.createServer();
      s.once('error', fail);
      s.listen(0, () => { const { port: p } = /** @type {net.AddressInfo} */ (s.address()); s.close(() => done(p)); });
    });
    if (port !== OWNER_PORT) return port;
  }
}

/** Whether the process a note names is still that server: a number is given to another program after its first owner ended. */
function lives(t) {
  if (!Number.isInteger(t.pid) || t.pid < 2) return false;
  try { process.kill(t.pid, 0); } catch { return false; }
  const [cmd, args] = process.platform === 'win32'
    ? ['powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${t.pid}").CommandLine`]]
    : ['ps', ['-o', 'args=', '-p', String(t.pid)]];
  const line = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true }).stdout ?? '';
  return line.includes('next') && line.trim().endsWith(`-p ${new URL(t.url).port}`);
}

/** The throwaway Poofs of this computer, newest first; `running` when the process lives and its port answers. */
export async function tries(dir = TRY_DIR) {
  const ids = fs.existsSync(dir) ? fs.readdirSync(dir) : [], out = [];
  for (const id of ids) {
    try {
      const t = JSON.parse(fs.readFileSync(path.join(dir, id, 'try.json'), 'utf8'));
      if (t.id === id) out.push({ ...t, running: await listens(Number(new URL(t.url).port)) && lives(t) });
    } catch { /* a folder without its file is not one of ours to judge */ }
  }
  return out.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** A game nobody owns: a manifest and some of Poof's own drawings, so every record has a real picture. */
export function madeUpGame(dir) {
  const art = path.join(ROOT, 'public/floor/art');
  fs.mkdirSync(path.join(dir, 'art'), { recursive: true });
  for (const f of fs.readdirSync(art).filter((n) => n.endsWith('.webp')).slice(0, 60)) fs.copyFileSync(path.join(art, f), path.join(dir, 'art', f));
  fs.writeFileSync(path.join(dir, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: 'harbour', title: 'Harbour', engine: { kind: 'godot', version: '4.7.2' } }, null, 1));
  return dir;
}

const fail = (words) => { console.error(`try: ${words}`); process.exit(1); };

async function start(args) {
  const opt = (name, or) => { const i = args.indexOf(name); return i < 0 ? or : args[i + 1]; };
  const seed = opt('--seed', 'small'), given = opt('--root'), build = args.includes('--build');
  if (seed !== 'none' && !SEEDS[seed]) fail(`--seed is small, large or none, not ${seed}`);
  if (given && !fs.existsSync(path.join(given, 'pof.game.json'))) fail(`${given} holds no pof.game.json`);
  // Next runs one dev server in a checkout; a production build beside it is fine.
  const here = build ? undefined : (await tries()).find((t) => t.running && t.checkout === ROOT && t.mode === 'dev');
  if (here) fail(`one already runs in this checkout: ${here.url} (game ${here.game || 'none'}). Use it, or end it: npm run try -- stop ${here.id}`);
  // A build replaces the files a running production server reads, and the owner's Poof may run from the main checkout.
  if (build && !mainCheckout(ROOT) && await listens(OWNER_PORT)) fail('--build would replace the files the Poof on port 3001 runs from. Use a git worktree, or leave --build out.');
  const next = createRequire(path.join(ROOT, 'package.json')).resolve('next/dist/bin/next');
  if (build) {
    const r = spawnSync('npm run build --silent', { cwd: ROOT, shell: true, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26 });
    if (r.status !== 0) fail(`the build failed:\n${`${r.stdout}${r.stderr}`.trim().split('\n').slice(-30).join('\n')}`);
  }
  const id = `${Date.now().toString(36)}-${process.pid.toString(36)}`, dir = path.join(TRY_DIR, id), db = path.join(dir, 'db', 'pof.db'), log = path.join(dir, 'log.txt');
  fs.mkdirSync(path.dirname(db), { recursive: true });
  writeMarker(dir, { owner: 'poof', purpose: 'a throwaway Poof to look at a change', ttlDays: 2, createdBy: 'scripts/try.mjs' });
  const port = await freePort(), url = `http://localhost:${port}`, out = fs.openSync(log, 'a');
  const child = spawn(process.execPath, [next, build ? 'start' : 'dev', '-p', String(port)], { cwd: ROOT, detached: true, windowsHide: true, stdio: ['ignore', out, out], env: { ...process.env, POF_DB_PATH: db } });
  child.unref();
  const t = { id, url, game: '', db, pid: child.pid, log, checkout: ROOT, mode: build ? 'build' : 'dev', startedAt: new Date().toISOString() };
  const save = () => fs.writeFileSync(path.join(dir, 'try.json'), JSON.stringify(t, null, 1));
  save();
  /** Nothing half started stays behind; what the server said is the reason. */
  const giveUp = (words) => { const said = fs.readFileSync(log, 'utf8').trim().split('\n').slice(-15).join('\n'); end(t); fail(`${words}\n${said}`); };
  const until = Date.now() + READY_MS;
  for (;;) {
    if (child.exitCode !== null) giveUp('the server stopped');
    if (await fetch(`${url}/api/games`, { signal: AbortSignal.timeout(READY_MS) }).then((r) => r.ok, () => false)) break;
    if (Date.now() > until) giveUp(`no answer after ${READY_MS / 1000} s`);
    await new Promise((r) => setTimeout(r, 250));
  }
  if (seed !== 'none') {
    try {
      const said = execFileSync(process.execPath, [path.join(ROOT, 'scripts/perf/seed.mjs'), '--root', given ?? madeUpGame(path.join(dir, 'game')), '--url', url, '--records', SEEDS[seed]], { encoding: 'utf8', windowsHide: true, stdio: 'pipe' });
      t.game = JSON.parse(said.trim().split('\n').at(-1)).game;
    } catch (e) { giveUp(`the server runs, the seed failed: ${String(e.stderr || e.message).trim()}`); }
    save();
  }
  console.log(JSON.stringify({ id, url, game: t.game, db, pid: t.pid, log }));
}

/** Ends a server with everything it started, then removes its folder. */
function end(t) {
  if (lives(t)) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(t.pid), '/T', '/F'], { windowsHide: true });
    else try { process.kill(-t.pid); } catch { /* it ended by itself */ }
  }
  // Windows lets go of the database a moment after the process is gone.
  try { fs.rmSync(path.join(TRY_DIR, t.id), { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); } catch { console.error(`try: ${path.join(TRY_DIR, t.id)} is still in use; the storage sweep removes it in two days`); }
}

async function stop([id]) {
  const all = await tries(), mine = id ? all.filter((t) => t.id === id) : all.filter((t) => t.checkout === ROOT);
  if (id && !mine.length) fail(`no throwaway Poof ${id}: npm run try -- list`);
  for (const t of mine) end(t);
  console.log(`stopped ${mine.length}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [what, ...args] = process.argv.slice(2);
  if (what === 'start') await start(args);
  else if (what === 'stop') await stop(args);
  else if (what === 'list') for (const t of await tries()) console.log(`${t.id}  ${t.running ? 'running' : 'ended'}  ${t.url}  ${t.game || 'no game'}  ${t.mode}  ${t.checkout}`);
  else { console.error('usage: npm run try -- start [--seed small|large|none] [--root <game folder>] [--build] | list | stop [<id>]'); process.exit(2); }
}
