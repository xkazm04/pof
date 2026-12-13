/**
 * Temp-repo fixture for the Studio thread suites (NOT a test file: imported by them).
 *
 * Layout under one temp dir, mirroring the real sibling layout the gtai `studio` declaration resolves against:
 *   <root>/pof          a git repo standing in for the PoF checkout (POF_GAMES_ROOT), with a `.mcp.json`
 *   <root>/gtai         a git repo on `main` standing in for the game's main checkout (POF_GAME_ROOT_GTAI),
 *                       with gitignored prep files (project/override.cfg, project/native/bin/x.dll)
 *   <root>/gtai-wt      where `studio-<slug>` worktrees land ('../gtai-wt')
 *   <root>/gtai-masters/decisions   the decisions folder ('../gtai-masters/decisions')
 *   <root>/studio       POF_STUDIO_DIR (mcp.json, logs)
 * Git is isolated: GIT_CONFIG_GLOBAL points at an empty file, system config is off, the ceiling stops discovery at
 * the temp root, and every command names its repo with `-C` (no shared repo's config can be touched).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

export interface StudioFixture {
  root: string;
  pof: string;
  gtai: string;
  worktrees: string;
  decisions: string;
  studioDir: string;
  /** Restore the env this fixture overrode. */
  restore: () => void;
  git: (cwd: string, ...args: string[]) => string;
}

const ENV_KEYS = [
  'POF_GAMES_ROOT', 'POF_GAME_ROOT_GTAI', 'POF_STUDIO_DIR', 'POF_GAME_DECISIONS_GTAI',
  'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_CEILING_DIRECTORIES', 'POF_OPERATOR_TOKEN',
] as const;

export function makeStudioFixture(): StudioFixture {
  const root = fs.realpathSync(makeTempDir('pof-studio-'));
  const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  const emptyConfig = path.join(root, 'empty.gitconfig');
  fs.writeFileSync(emptyConfig, '');
  process.env.GIT_CONFIG_GLOBAL = emptyConfig;
  process.env.GIT_CONFIG_NOSYSTEM = '1';
  process.env.GIT_CEILING_DIRECTORIES = root;
  delete process.env.POF_OPERATOR_TOKEN;

  const git = (cwd: string, ...args: string[]) => execFileSync('git', ['-C', cwd, '-c', 'user.name=Studio Test', '-c', 'user.email=studio@test.invalid', '-c', 'commit.gpgsign=false', ...args], {
    encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });

  const pof = path.join(root, 'pof');
  fs.mkdirSync(pof);
  git(pof, 'init', '-q', '-b', 'master');
  fs.writeFileSync(path.join(pof, '.mcp.json'), JSON.stringify({
    mcpServers: {
      'pof-mcp': { type: 'stdio', command: 'node', args: ['tools/pof-mcp/dist/index.js'], env: { POF_APP_ORIGIN: 'http://127.0.0.1:3001' } },
      'unreal-official': { type: 'http', url: 'http://127.0.0.1:8000/mcp' },
    },
  }, null, 2));
  git(pof, 'add', '.mcp.json');
  git(pof, 'commit', '-q', '-m', 'pof');

  const gtai = path.join(root, 'gtai');
  fs.mkdirSync(path.join(gtai, 'project', 'native', 'bin'), { recursive: true });
  git(gtai, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(gtai, 'README.md'), 'game\n');
  fs.writeFileSync(path.join(gtai, '.gitignore'), 'project/override.cfg\nproject/native/bin/\n');
  fs.writeFileSync(path.join(gtai, 'project', 'override.cfg'), '[display]\nscreen=0\n');
  fs.writeFileSync(path.join(gtai, 'project', 'native', 'bin', 'x.dll'), 'dll');
  git(gtai, 'add', 'README.md', '.gitignore');
  git(gtai, 'commit', '-q', '-m', 'game');

  const worktrees = path.join(root, 'gtai-wt');
  const decisions = path.join(root, 'gtai-masters', 'decisions');
  fs.mkdirSync(path.join(decisions, 'asks'), { recursive: true });
  const studioDir = path.join(root, 'studio');

  process.env.POF_GAMES_ROOT = pof;
  process.env.POF_GAME_ROOT_GTAI = gtai;
  process.env.POF_STUDIO_DIR = studioDir;
  process.env.POF_GAME_DECISIONS_GTAI = decisions;

  const restore = () => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  };
  return { root, pof, gtai, worktrees, decisions, studioDir, restore, git };
}

let n = 0;
/** A slug unique across the suites sharing one worker DB. */
export const uniqueSlug = (stem: string) => `${stem}-${process.pid.toString(36)}-${Date.now().toString(36)}-${(n++).toString(36)}`.slice(0, 40);
