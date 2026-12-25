#!/usr/bin/env node
/**
 * One Codex lane (gpt-6.3-astra, xhigh) kept working on a brief until its deadline.
 *   node scripts/showcase-build/lane.mjs --cwd <dir> --brief <file> --hours 3 [--image <png>]... [--tag name] --yes
 * It starts an agent: without --yes it only says what it would start (scripts/consent.mjs).
 * Turn 1 sends the brief; later turns resume the same session with the time left; the last 20 minutes are a finish turn.
 * `exec resume` falls back to a read-only sandbox, so access is passed on every turn. Logs: <cwd>/lane-<tag>/.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { needYes } from '../consent.mjs';

const a = process.argv.slice(2);
const opt = (k, d) => { const i = a.indexOf(`--${k}`); return i >= 0 ? a[i + 1] : d; };
const all = (k) => a.flatMap((x, i) => (x === `--${k}` ? [a[i + 1]] : []));
const cwd = path.resolve(opt('cwd'));
const brief = fs.readFileSync(opt('brief'), 'utf8');
const hours = Number(opt('hours', 3));
const images = all('image');
const dir = path.join(cwd, `lane-${opt('tag', 'run')}`);
needYes('scripts/showcase-build/lane.mjs', [
  `start 1 Codex agent (gpt-6.3-astra, xhigh) in ${cwd}, allowed to use the network`,
  `keep it working for ${hours} hours (the finish turn may run 25 minutes over)`,
  'use the weekly allowance of the Codex login',
]);
fs.mkdirSync(dir, { recursive: true });
const start = Date.now(), deadline = start + hours * 3600_000, finishAt = deadline - 20 * 60_000;
const clock = (t) => new Date(t).toTimeString().slice(0, 5);
const log = (m) => { const l = `${clock(Date.now())} ${m}`; console.log(l); fs.appendFileSync(path.join(dir, 'lane.log'), `${l}\n`); };
// --thread continues an earlier session (it keeps what it learned); --deliver names the output the finish turn must produce.
let thread = opt('thread') || null, n = 0;
const deliver = opt('deliver', 'v2/poof-behind-the-build-v2.mp4');
const notes = path.posix.join(path.posix.dirname(deliver), 'NOTES.md');
// --continue / --finish: template files replacing the film prompts; {now} {left} {finishAt} {deliver} {notes} are filled in.
const tpl = (k) => (opt(k) ? fs.readFileSync(opt(k), 'utf8') : null);
const fill = (s) => s.replaceAll('{now}', clock(Date.now())).replaceAll('{left}', String(Math.round((deadline - Date.now()) / 60000)))
  .replaceAll('{finishAt}', clock(finishAt)).replaceAll('{deliver}', deliver).replaceAll('{notes}', notes);
const continueTpl = tpl('continue'), finishTpl = tpl('finish');

function turn(prompt, untilMs) {
  const last = path.join(dir, `last-${n}.txt`).replace(/\\/g, '/');
  const common = ['-m', 'gpt-6.3-astra', '-c', 'model_reasoning_effort=xhigh', '-c', 'sandbox_workspace_write.network_access=true', '--skip-git-repo-check', '--json', '-o', `"${last}"`];
  const argv = thread
    ? ['exec', 'resume', thread, ...common, '-c', 'sandbox_mode=workspace-write', '-c', 'approval_policy=on-request', '-c', 'approvals_reviewer=auto_review', '-']
    : ['exec', ...common, '--approve-for-me', '-C', `"${cwd}"`, ...images.flatMap((i) => ['-i', `"${i}"`]), '--', '-'];
  const out = fs.createWriteStream(path.join(dir, `turn-${n++}.jsonl`));
  return new Promise((resolve) => {
    const t0 = Date.now();
    const p = spawn('codex', argv, { cwd, shell: true, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    p.stdin.on('error', () => {}); p.stdin.end(prompt);
    let tail = '';
    const on = (d) => { out.write(d); tail = (tail + d).slice(-4000); if (!thread) { const m = tail.match(/"thread_id":"([0-9a-f-]+)"/); if (m) thread = m[1]; } };
    p.stdout.on('data', on); p.stderr.on('data', on);
    let killed = false;
    const timer = setTimeout(() => { killed = true; spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F']); }, Math.max(60_000, untilMs - Date.now()));
    p.on('close', (code) => { clearTimeout(timer); out.end(); resolve({ code, killed, min: Math.round((Date.now() - t0) / 60000), tail }); });
  });
}

log(`start, ends ${clock(deadline)}, finish turn from ${clock(finishAt)}`);
let r = await turn(`${thread ? 'NEW BRIEF for the same film, continue in this session:\n\n' : ''}${brief}\n\nTIME: you have until ${clock(deadline)} local time (${hours} h).${images.length ? ' The attached images show the current film.' : ''} Use the whole window: when the deliverable exists, keep improving it. Start now.`, finishAt);
log(`turn 1 ended code ${r.code} after ${r.min} min${r.killed ? ' (clock)' : ''}`);
let fails = 0;
while (Date.now() < finishAt - 120_000 && thread) {
  r = await turn(continueTpl ? fill(continueTpl) : `Time now ${clock(Date.now())}; ${Math.round((deadline - Date.now()) / 60000)} minutes left (finish turn at ${clock(finishAt)}). Keep improving, do not summarise. Render fresh stills of every scene, open them, write the three weakest moments in ${notes} as a strict art director would, fix them, render again, commit.`, finishAt);
  log(`turn ${n} ended code ${r.code} after ${r.min} min${r.killed ? ' (clock)' : ''}`);
  if (r.killed) break;
  if (r.code !== 0 || r.min < 1) { if (/usage limit/i.test(r.tail) || ++fails > 3) break; await new Promise((s) => setTimeout(s, 30_000 * fails)); } else fails = 0;
}
if (thread) {
  r = await turn(finishTpl ? fill(finishTpl) : `FINISH. Time now ${clock(Date.now())}. Render the final film to ${deliver} exactly as the brief specifies, check its duration and audio, update ${notes} (scenes, techniques, what you would do next), commit, stop any server you started. Then answer in 5 lines.`, deadline + 25 * 60_000);
  log(`finish turn ended code ${r.code} after ${r.min} min`);
}
// No session means Codex never answered the brief; a failed finish turn means the deliverable was not checked.
const ok = Boolean(thread) && r.code === 0;
log(ok ? 'done' : `stopped: ${thread ? `the finish turn ended with code ${r.code}` : 'no Codex session was started'}`);
if (!ok) process.exitCode = 1;
