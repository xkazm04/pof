/**
 * `cli.ts phase3 <command>`: the commands of the 3D trial's phase 3 (two looks, locked replay, causal diagnostics).
 *
 * `review-set` reads `standard/trials/phase3/review-views.json`, checks it (`reviewSet.ts`) and lists the twenty
 * views and three sequences with the anchors each needs. Exit 1 when the file does not pass its checks.
 *
 * `shots --world <dir> [--views id,id | --pilot] [--only executor=<id>] [--apis webgl2,webgpu] [--out <dir>] [--size WxH]`
 * takes a picture of a cooked world at each review view, unlit (`phase3Shots.ts`). Exit 1 when a requested view was not
 * written or the review set does not pass its checks, 2 on bad arguments.
 *
 * Further commands arrive with their tasks (the streaming experiment, record and replay, the run); see
 * docs/superpowers/plans/2026-12-20-poof-3d-trial-phase3-looks.md.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SHOTS_USAGE, runShotsCommand } from './phase3Shots.ts';
import { anchorsOf, parseReviewSet, pilotViews, type ReviewSetResult } from './reviewSet.ts';

const USAGE = ['usage: cli.ts phase3 review-set', SHOTS_USAGE.replace(/^usage: /, '       ')].join('\n');
const REVIEW_SET = fileURLToPath(new URL('../../../trials/phase3/review-views.json', import.meta.url));

interface Io { log(s: string): void; error(s: string): void }

/** The committed review set, checked. */
export function loadReviewSet(): ReviewSetResult {
  return parseReviewSet(JSON.parse(readFileSync(REVIEW_SET, 'utf8')));
}

/** Runs one phase 3 command and returns the process exit code (0 done, 1 failed, 2 bad arguments). */
export async function runPhase3(argv: string[], io: Io): Promise<number> {
  const [command, ...rest] = argv;
  if (command === 'review-set' && rest.length === 0) return reviewSet(io);
  if (command === 'shots') {
    const parsed = loadReviewSet();
    if (!parsed.ok) {
      for (const e of parsed.errors) io.error(e);
      return 1;
    }
    return runShotsCommand(rest, io, parsed.value);
  }
  io.error(USAGE);
  return 2;
}

function reviewSet(io: Io): number {
  const parsed = loadReviewSet();
  if (!parsed.ok) {
    for (const e of parsed.errors) io.error(e);
    return 1;
  }
  const set = parsed.value;
  const inPilot = new Set(pilotViews(set).map((v) => v.id));
  io.log(`${set.views.length} views, ${set.sequences.length} sequences, ${Object.keys(set.anchors).length} anchors; ${set.views.filter((v) => v.height === 'player').length} views at the player's height (${set.playerHeight} m); ${inPilot.size} views inside the pilot region`);
  for (const v of set.views) {
    io.log(`${v.group.padEnd(10)} ${v.id.padEnd(26)} ${anchorsOf(v).join(' -> ').padEnd(38)} ${inPilot.has(v.id) ? 'pilot' : '     '} ${v.shows}`);
  }
  for (const q of set.sequences) {
    io.log(`${'sequence'.padEnd(10)} ${q.id.padEnd(26)} ${(q.kind === 'route' ? q.route : anchorsOf(q).join(' -> ')).padEnd(38)}       ${q.shows}`);
  }
  return 0;
}
