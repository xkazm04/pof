/**
 * The whole `poof-start` flow, with its outside world passed in so tests can drive every exit code:
 * pick the starter, check the target, copy and write the manifests, commit, then (unless `--no-play`)
 * open the game in the light player.
 */
import { join, resolve } from 'node:path';
import { EXIT, parseArgs, slugify } from './args.ts';
import { gitWarning, initGameRepo } from './git.ts';
import { planScaffold, writeScaffold } from './scaffold.ts';
import { findStarter, formatStarterList, readStartersIndex } from './starters.ts';
import { checkTarget, resolveTarget } from './target.ts';

export interface RunningPlayer {
  url: string;
  close(): Promise<void>;
}

export type PlayStart = (gameDir: string, port: number) => Promise<{ ok: true; player: RunningPlayer } | { ok: false; problems: string[] }>;

export interface StartDeps {
  out(text: string): void;
  err(text: string): void;
  cwd: string;
  home: string;
  /** `standard/`: the default starters are `<standard>/starters`; the play hint names its engine-play CLI. */
  standardDir: string;
  /** The Poof copy's root; no game may be created inside it. */
  poofRoot: string;
  play: PlayStart;
  git?: { bin?: string; env?: NodeJS.ProcessEnv };
}

export interface StartOutcome {
  code: number;
  /** The game folder, once created. */
  gameDir?: string;
  /** The running player (only when it started); the caller keeps the process alive and closes it. */
  player?: RunningPlayer;
}

export async function runStart(argv: readonly string[], deps: StartDeps): Promise<StartOutcome> {
  const { out, err } = deps;
  const args = parseArgs(argv);
  if (!args.ok) {
    err(args.error);
    return { code: EXIT.usage };
  }
  const a = args.value;
  const startersDir = resolve(deps.cwd, a.starters ?? join(deps.standardDir, 'starters'));
  const index = readStartersIndex(startersDir);
  if (!index.ok) {
    err(`poof-start: the starters index is missing or invalid: ${index.reason}`);
    return { code: EXIT.badStarters };
  }
  const found = findStarter(startersDir, index.starters, a.genre);
  if (found.kind === 'unknown') {
    err(`poof-start: there is no starter for "${a.genre}". The genres are:\n${formatStarterList(found.all, true)}`);
    return { code: EXIT.unknownGenre };
  }
  if (found.kind === 'pending') {
    const ready = found.ready.length > 0 ? `Ready now:\n${formatStarterList(found.ready)}` : 'No starter is ready yet.';
    err(`poof-start: the ${found.starter.title} starter is not ready yet. ${ready}`);
    return { code: EXIT.pending };
  }
  if (found.kind === 'missing') {
    err(`poof-start: index.json marks ${found.starter.genre} ready but its folder is missing: ${found.dir}`);
    return { code: EXIT.badStarters };
  }
  const { starter, dir: starterDir } = found;
  const slug = slugify(a.name ?? '') ?? starter.genre;
  const title = a.name ?? starter.title;

  const target = resolveTarget({ dir: a.dir, cwd: deps.cwd, home: deps.home, slug });
  const check = checkTarget(target, deps.poofRoot);
  if (!check.ok) {
    err(`poof-start: refused the game folder: ${check.reason}`);
    return { code: EXIT.targetRefused };
  }
  const planned = planScaffold(starterDir, starter, slug, title);
  if (!planned.ok) {
    err(`poof-start: ${planned.reason}`);
    return { code: EXIT.badStarters };
  }
  try {
    writeScaffold(starterDir, target, planned.plan);
  } catch (e) {
    err(`poof-start: could not write the game folder ${target}: ${e instanceof Error ? e.message : String(e)}`);
    return { code: EXIT.targetRefused };
  }
  out(`poof-start: created "${title}" (${slug}) from the Poof ${starter.title} starter`);

  const git = initGameRepo(target, `Start ${title} from the Poof ${starter.title} starter`, deps.git ?? {});
  if (git.ok) out('  git:         a new repository with one commit');
  else err(gitWarning(git, target));

  const playCli = join(deps.standardDir, 'packages', 'engine-play', 'src', 'cli.ts');
  if (!a.play) {
    out(`  game folder: ${target}`);
    out(`  play it:     node "${playCli}" "${target}"`);
    return { code: EXIT.ok, gameDir: target };
  }
  const started = await deps.play(target, a.port);
  if (!started.ok) {
    err(`poof-start: the game was created in ${target}, but the player did not start:\n${started.problems.map((p) => `  - ${p}`).join('\n')}`);
    err(`  try again with: node "${playCli}" "${target}"`);
    return { code: EXIT.playFailed, gameDir: target };
  }
  out('');
  out(`  game folder: ${target}`);
  out(`  play it:     ${started.player.url}`);
  out('');
  out('Play it first. Then tell your agent what to change.');
  out('Stop the player with Ctrl+C. The game stays in its folder.');
  return { code: EXIT.ok, gameDir: target, player: started.player };
}
