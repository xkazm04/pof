#!/usr/bin/env node
/**
 * Supervisor for the showcase build: one Codex session per lane (gpt-6.3-astra, xhigh), kept working until the deadline.
 *   node scripts/showcase-build/run.mjs --hours 4 [--only id,id] [--meter-stop 75] --yes
 * It starts agents: without --yes it only says what it would start (scripts/consent.mjs).
 * A lane is ONE session: the first turn gets the full brief, every later turn is `codex exec resume` with the time left and the next focus.
 * The freeze turn (last 25 minutes, or when the weekly meter passes --meter-stop) builds, verifies and writes REPORT.json.
 * `exec resume` silently drops to a read-only sandbox, so access is passed explicitly on every turn. Only PIDs started here are killed.
 * Live state: <root>/run/status.json. A note for a lane goes in <root>/run/<id>/director.md; it is sent with the next turn, once.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { LANES } from './lanes.mjs';
import { SHOWCASE as root } from './roots.mjs';
import { writeMarker } from '../storage/scratch.mjs';
import { needYes } from '../consent.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const hours = Number(opt('hours', 4));
const meterStop = Number(opt('meter-stop', 75));
const only = opt('only') ? opt('only').split(',') : null;
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const schema = path.join(here, 'report.schema.json').replace(/\\/g, '/');
const FREEZE_MIN = Math.min(25, hours * 60 * 0.3);
const start = Date.now();
const deadline = start + hours * 3600_000;
const freezeAt = deadline - FREEZE_MIN * 60_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clock = (t) => new Date(t).toTimeString().slice(0, 5);
const left = () => Math.max(0, Math.round((deadline - Date.now()) / 60_000));
// --tag keeps each run's logs apart (run/<tag>/); --resume <status.json> continues the lanes' earlier Codex sessions;
// --brief <json> maps lane id -> the first instruction of this run (replaces the build-from-scratch prompt).
const tag = opt('tag');
const runDir = tag ? path.join(root, 'run', tag) : path.join(root, 'run');
const chosen = LANES.filter((l) => !only || only.includes(l.id));
needYes('scripts/showcase-build/run.mjs', [
  `start ${chosen.length} Codex agents at once (gpt-6.3-astra, xhigh), one for each game, allowed to use the network`,
  `keep them working for ${hours} hours`,
  `use the weekly allowance of the Codex login, until it reaches ${meterStop} %`,
]);
fs.mkdirSync(runDir, { recursive: true });
// Storage rule: supervisor logs are scratch (status.json thread ids matter only while lanes may resume).
writeMarker(runDir, { owner: 'poof', purpose: `showcase lane supervisor logs${tag ? ` (${tag})` : ''}`, ttlDays: 14, createdBy: 'scripts/showcase-build/run.mjs' });
const previous = opt('resume') ? JSON.parse(fs.readFileSync(opt('resume'), 'utf8')).lanes : {};
const brief = opt('brief') ? JSON.parse(fs.readFileSync(opt('brief'), 'utf8')) : {};

const status = { startedAt: new Date(start).toISOString(), deadline: new Date(deadline).toISOString(), meterStart: null, meter: null, meterStopped: false, limitHit: false, lanes: {} };
const save = () => fs.writeFileSync(path.join(runDir, 'status.json'), JSON.stringify(status, null, 1));
const log = (m) => { const l = `${clock(Date.now())} ${m}`; console.log(l); fs.appendFileSync(path.join(runDir, 'run.log'), `${l}\n`); };

/** Weekly meter (percent) from the newest Codex session logs; null when unknown. */
function readMeter() {
  try {
    const files = [];
    for (const back of [0, 1]) {
      const d = new Date(Date.now() - back * 86400_000);
      const dir = path.join(os.homedir(), '.codex', 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'));
      if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); files.push([fs.statSync(p).mtimeMs, p]); }
    }
    files.sort((a, b) => b[0] - a[0]);
    const seen = [];
    for (const [, p] of files.slice(0, 12)) {
      const size = fs.statSync(p).size; const n = Math.min(size, 400_000); const fd = fs.openSync(p, 'r'); const buf = Buffer.alloc(n);
      fs.readSync(fd, buf, 0, n, size - n); fs.closeSync(fd);
      const m = [...buf.toString('utf8').matchAll(/"primary":\{"used_percent":([\d.]+)/g)].at(-1);
      if (m) seen.push(Number(m[1]));
    }
    return seen.length ? Math.max(...seen) : null;
  } catch { return null; }
}

const FOCUS = [
  'Playability and composition. Is the loop and the twist really playable by hand and by the bot? Does the play camera frame the scene like TARGET.png? Fix both before anything else.',
  'Models and materials. Replace every remaining primitive or bare surface in view with properly modelled, bevelled, textured assets. Check texture resolution at the play camera.',
  'Light and image. Key, fill, bounce, contact shadows, ambient occlusion, reflections, fog depth, exposure, tone mapping, colour grading. Compare histograms and contrast with TARGET.png by eye.',
  'Characters and motion. Animation quality, weight, transitions, foot contact, anticipation, hit reactions, secondary motion, camera motion.',
  'Effects and world life. Particles, trails, water, fire, snow, cloth, crowds, background motion, light cast by effects.',
  'HUD, typography, transitions, title and end screens, sound design. They must look like a finished commercial game.',
  'Performance and robustness. 60 fps at 1920x1080, no hitches, no leaks, restart works ten times, window resize works. Spend any headroom on fidelity.',
];

const firstPrompt = (_l) => `You are the sole developer and art director of one showcase game for Poof. Work autonomously; nobody will answer questions.

Read AGENTS.md first (rules, tools, contract), then CONCEPT.md and PLAYBOOK.md. The attached image is TARGET.png: the look the owner approved, drawn as a mock-up. Your job is a real, playable game in this genre that gets as close to that frame as real time allows.

TIME: the run started at ${clock(start)} and ends at ${clock(deadline)} local time (${hours} hours). Check the clock with a shell command. The owner wants the WHOLE window used: a good result at half time is the starting point for more fidelity, not the end. You are resumed with the time left whenever you stop.

Milestones:
1. Within about 40 minutes: the slice in CONCEPT.md is playable from start to finish with placeholder art, the window.__game contract works, autoplay runs 30 seconds, committed.
2. After that, grind visual fidelity: real models, materials, light, animation, effects, HUD, sound. Capture, look, compare with TARGET.png, fix the biggest gap, commit, repeat.

Plan the asset work early: decide what comes from Blender, what from image_gen textures, what from the free libraries, and get the hero assets in first. Keep STATE.md current. Start now.`;

const nextPrompt = (l, round, note) => `Time now ${clock(Date.now())}; ${left()} minutes left until ${clock(deadline)} (the freeze round starts at ${clock(freezeAt)}). Keep going: do not summarise, build.
${note ? `\nDIRECTOR NOTE (highest priority):\n${note}\n` : ''}
1. Re-read STATE.md. Capture fresh frames of the running game at three or more moments, open them, and open TARGET.png beside them.
2. Write in STATE.md the five largest visible gaps between your frames and the target, most damaging first, as a strict reviewer who has never seen the code.
3. Fix them in that order. Focus of this round: ${FOCUS[(round - 1) % FOCUS.length]}
Prefer one real upgrade over many small tweaks: a better hero model, a real animation set, baked lighting, a proper shader. If something has had three tweaks without visible gain, replace the approach.
Commit each working step and re-capture after it. Use the remaining time.`;

const freezePrompt = (l, why) => `FREEZE. ${why} You have about ${Math.max(8, Math.min(left(), FREEZE_MIN))} minutes. No new features.
1. If the working tree is broken, return to the last good commit. Fix only defects that stop play.
2. Run \`npm run build\`, serve dist with \`npx vite preview --port ${l.port} --strictPort --host 127.0.0.1\`, and verify the BUILT game with tools/shot.mjs: \`/?autoplay=1\` at 2,8,15,25 seconds without errors, and the normal start with real key or mouse input.
3. Put your 4 to 6 best frames, taken from real play, in report/ as PNG (1920x1080) and force-add them. Update ASSETS.md (every source and licence) and STATE.md. Stop your server. Commit.
4. Answer with the JSON report. Be strict and honest: matchScore is 0 to 100 for how close the running game is to TARGET.png; bestShots are paths relative to the game folder; overnightPlan is your ranked list of what another 8 hours should do, most valuable first, each item concrete; biggestBet is the one change that would lift this game most. Anything you did not check yourself goes in notVerified.`;

const briefPrompt = (text) => `NEW SESSION OF WORK. Time now ${clock(Date.now())}; this run ends at ${clock(deadline)}. The weekly usage limit may stop you at any moment without warning, so commit every working step.

${text}

Re-read STATE.md, capture fresh frames, then start with the most valuable item. Keep STATE.md current and use the whole window.`;

const killTree = (pid) => spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true });
const active = new Map();

function turn(l, st, prompt, { freeze = false } = {}) {
  const cwd = path.join(root, 'games', l.id);
  const dir = path.join(runDir, l.id);
  const n = st.turns++;
  const last = path.join(dir, `last-${n}.txt`).replace(/\\/g, '/');
  // cmd.exe eats inner quotes; codex reads an unquoted value as a literal string
  const common = ['-m', 'gpt-6.3-astra', '-c', 'model_reasoning_effort=xhigh', '-c', 'sandbox_workspace_write.network_access=true', '--skip-git-repo-check', '--json', '-o', `"${last}"`];
  const argv = st.thread
    ? ['exec', 'resume', st.thread, ...common, '-c', 'sandbox_mode=workspace-write', '-c', 'approval_policy=on-request', '-c', 'approvals_reviewer=auto_review', ...(freeze ? ['--output-schema', `"${schema}"`] : []), '-']
    : ['exec', ...common, '--approve-for-me', '-C', `"${cwd}"`, '-i', `"${cwd}/TARGET.png"`, '--', '-'];
  return new Promise((resolve) => {
    const out = fs.createWriteStream(path.join(dir, `turn-${n}.jsonl`));
    const t0 = Date.now();
    const p = spawn('codex', argv, { cwd, shell: true, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, PORT: String(l.port) } });
    active.set(l.id, p.pid);
    p.stdin.on('error', () => {});
    p.stdin.end(prompt);
    let tail = '';
    const onData = (d) => {
      out.write(d); tail = (tail + d.toString('utf8')).slice(-6000); st.lastEvent = new Date().toISOString();
      if (!st.thread) { const m = tail.match(/"thread_id":"([0-9a-f-]+)"/); if (m) { st.thread = m[1]; save(); } }
    };
    p.stdout.on('data', onData); p.stderr.on('data', onData);
    const limit = (freeze ? deadline + 10 * 60_000 : freezeAt) - Date.now();
    let timer = null; let poll = null; let killed = false;
    const stop = () => { if (!killed) { killed = true; killTree(p.pid); } };
    timer = setTimeout(stop, Math.max(60_000, limit));
    if (!freeze) poll = setInterval(() => { if (status.meterStopped) stop(); }, 5000);
    p.on('close', (code) => {
      clearTimeout(timer); clearInterval(poll); out.end(); active.delete(l.id);
      resolve({ code, killed, seconds: Math.round((Date.now() - t0) / 1000), tail });
    });
    p.on('error', () => resolve({ code: -1, killed, seconds: 0, tail }));
  });
}

async function lane(l, i) {
  fs.mkdirSync(path.join(runDir, l.id), { recursive: true });
  const st = status.lanes[l.id] = { slug: l.slug, port: l.port, thread: previous[l.id]?.thread ?? null, turns: 0, phase: 'starting', failures: 0 };
  let briefed = !brief[l.id];
  await sleep(i * 8000);
  let round = 0;
  while (Date.now() < freezeAt - 60_000 && !status.meterStopped && !status.limitHit) {
    const noteFile = path.join(runDir, l.id, 'director.md');
    const note = round > 0 && fs.existsSync(noteFile) ? fs.readFileSync(noteFile, 'utf8').trim() : '';
    if (note) fs.renameSync(noteFile, path.join(runDir, l.id, `director-sent-${round}.md`));
    st.phase = st.thread ? `round ${round}` : 'first build'; save();
    const prompt = !briefed ? briefPrompt(brief[l.id]) : st.thread ? nextPrompt(l, Math.max(1, round), note) : firstPrompt(l);
    briefed = true;
    const r = await turn(l, st, prompt);
    log(`${l.id}: ${st.phase} ended (code ${r.code}${r.killed ? ', stopped by the clock or meter' : ''}) after ${Math.round(r.seconds / 60)} min`);
    if (r.killed) break;
    if (r.code !== 0 || r.seconds < 45) {
      st.failures++; st.lastError = r.tail.replace(/\s+/g, ' ').slice(-400); save();
      if (/hit your usage limit|usage_limit_reached|usage limit reached/i.test(r.tail)) { log(`${l.id}: usage limit reported - lanes stop as their turns end; work is in each game's git history`); status.limitHit = true; break; }
      await sleep(Math.min(300_000, 20_000 * st.failures));
    } else { st.failures = 0; round++; }
  }
  if (status.limitHit) { st.phase = 'stopped by the usage limit'; save(); return; }
  st.phase = 'freeze'; save();
  const why = status.meterStopped ? 'The weekly usage guard was reached, so the run ends early.' : 'The time window is closing.';
  for (let k = 0; k < 2 && st.thread && Date.now() < deadline + 5 * 60_000; k++) {
    const r = await turn(l, st, freezePrompt(l, why), { freeze: true });
    log(`${l.id}: freeze turn ended (code ${r.code}) after ${Math.round(r.seconds / 60)} min`);
    try {
      const rep = JSON.parse(fs.readFileSync(path.join(runDir, l.id, `last-${st.turns - 1}.txt`), 'utf8'));
      fs.writeFileSync(path.join(runDir, l.id, 'REPORT.json'), JSON.stringify(rep, null, 1)); st.report = true; break;
    } catch { st.report = false; }
  }
  st.phase = 'done'; save();
}

status.meterStart = status.meter = readMeter(); save();
log(`start: ${hours} h, ends ${clock(deadline)}, freeze ${clock(freezeAt)}, meter ${status.meter} %, meter stop ${meterStop} %`);
const tick = setInterval(() => {
  const m = readMeter(); if (m !== null) status.meter = m;
  if (!status.meterStopped && status.meter !== null && status.meter >= meterStop) { status.meterStopped = true; log(`meter ${status.meter} % reached the ${meterStop} % guard: all lanes freeze`); }
  save();
}, 60_000);
await Promise.all(chosen.map(lane));
clearInterval(tick); status.meter = readMeter(); status.finishedAt = new Date().toISOString(); save();
log(`finished, meter ${status.meterStart} % -> ${status.meter} %`);
