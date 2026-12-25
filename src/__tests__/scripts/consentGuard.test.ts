// @vitest-environment node
/**
 * Nothing spends money or starts agents without a clear yes (scripts/consent.mjs). This reads every script outside the
 * app and fails for one that reaches a paid provider or starts an agent and is in neither list below.
 */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

const ROOTS = ['scripts', 'shots', 'games', 'tools', 'plugins', 'apps/marketplace/scripts', 'standard/packages'];
const CODE = /\.(mjs|cjs|js|ts|py|sh|ps1)$/;
const SKIP = /(^|\/)(node_modules|dist|build|__tests__|test|tests|e2e)(\/|$)|\.test\.|\.d\.ts$/;

/** A paid service, named by its address or its library. */
const PROVIDER = /cloud\.leonardo\.ai|@google\/genai|generativelanguage\.googleapis|api\.(openai|anthropic|elevenlabs|replicate|meshy|tripo3d|runwayml|lumalabs)\.|\bfal\.(ai|run)\//;
/** Poof's voice room, whose routes pay ElevenLabs when a script asks them to. */
const PAID_ROUTE = /\/api\/games\/[^'"`\s]*\/voice(?![\w-])/;
/** A process is started in this file, and the file names an agent's command line or a script that starts one. */
const PROCESS = /child_process|\bsubprocess\./;
// A folder `.claude/` and the file CLAUDE.md are not the command line.
const AGENT = /(?<![./\\])\bclaude\b(?!\.md)|\bcodex\b|['"/](lane|starters|run|concepts|codex-draw)\.mjs['"]/i;

/** Without comments, so that a script that only speaks of an agent is not taken for one that starts it. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1').replace(/^\s*#.*$/gm, '');
const reaches = (text: string) => PROVIDER.test(code(text)) || PAID_ROUTE.test(code(text)) || (PROCESS.test(code(text)) && AGENT.test(code(text)));

/** They ask: without --yes they say what they would do and stop. `consent.test.ts` runs them. */
const ASKS = [
  'games/gtai/voice/voice.mjs',
  'scripts/showcase-build/lane.mjs',
  'scripts/showcase-build/run.mjs',
  'scripts/showcase-build/starters.mjs',
  'scripts/showcase-concepts/codex-draw.mjs',
  'scripts/showcase-concepts/concepts.mjs',
  'scripts/visual-gen/pof_leonardo.mjs',
  'shots/leo_video_gen.mjs',
  'shots/veo_gen.mjs',
];

/** Each has its reason. A new script does not go here to pass: give it the helper. */
const DOES_NOT_ASK: Record<string, string> = {
  'tools/pof-mcp/src/tools/status.ts': 'calls no voice route: it words the next step after a click of the owner in the voice room',
  'scripts/codex/dispatch.ts': 'gives one task to Codex, only for its commands `run <task.json>` and `resume <id>`',
  'scripts/codex/runner.ts': 'a part of dispatch.ts, starts nothing by itself',
  'games/gtai/night/night.mjs': 'the night runner of GTAI: starts agents only for its command `run`',
  'games/gtai/quest/night.mjs': 'the quest night runner of GTAI: starts agents only for its command `run`',
  'games/gtai/quest/council.mjs': 'the quest council of GTAI: starts agents only for its commands `run` and `judge`',
  'games/gtai/quest/concepts.mjs': 'GTAI character pictures: starts Codex for the run folder it is given',
  'games/gtai/spike/spike.mjs': 'a finished engine spike of GTAI: starts agents for its commands `preflight --smoke` and `run`',
  'games/gtai/research/codex-batch2/gd-pilot.mjs': 'a finished experiment kept as its record',
  'standard/packages/bridge/src/providers/claudeCode.ts': 'the bridge a person starts so that a running game can ask their own agent',
  'standard/packages/bridge/src/providers/codex.ts': 'the same bridge',
};

const files = ROOTS.flatMap((root) => (fs.existsSync(root) ? (fs.readdirSync(root, { recursive: true, encoding: 'utf8' }) as string[]) : [])
  .map((f) => `${root}/${f.replace(/\\/g, '/')}`)).filter((f) => CODE.test(f) && !SKIP.test(f));
const read = (f: string) => fs.readFileSync(f, 'utf8');

describe('consent guard', () => {
  it('sees the scripts, and knows a provider and an agent when it reads one', () => {
    expect(files.length).toBeGreaterThan(100);
    expect(reaches(`await fetch('https://cloud.leonardo.ai/api/rest/v1/x')`)).toBe(true);
    expect(reaches(`import { spawn } from 'node:child_process'; spawn('codex', ['exec']);`)).toBe(true);
    expect(reaches(`import { spawn } from 'node:child_process'; spawn(process.execPath, [path.join(HERE, 'lane.mjs')]);`)).toBe(true);
    expect(reaches('const API = `${BASE}/api/games/gtai/voice`;')).toBe(true);
    expect(reaches(`// ask claude first\nimport { spawn } from 'node:child_process'; spawn('git', ['log']);`)).toBe(false);
  });

  it('every script that reaches a provider or starts an agent asks first, or is listed with its reason', () => {
    const found = files.filter((f) => reaches(read(f)));
    expect(found.filter((f) => !ASKS.includes(f) && !(f in DOES_NOT_ASK))).toEqual([]);
  });

  it('knows every route of the app that pays for voices: a new one needs its callers looked at', () => {
    const api = 'src/app/api';
    const paying = (fs.readdirSync(api, { recursive: true, encoding: 'utf8' }) as string[]).map((f) => f.replace(/\\/g, '/'))
      .filter((f) => f.endsWith('route.ts') && /audio-gen\/providers|lib\/voice\/(takes|design|castingRound)'/.test(read(`${api}/${f}`)));
    // casting/submit is the owner's own click: a script is refused there.
    expect(paying.sort()).toEqual(['takes', 'voices', 'casting', 'casting/submit'].map((r) => `games/[gameId]/voice/${r}/route.ts`).sort());
  });

  it('the scripts that ask call the helper, and neither list names a script that is gone', () => {
    expect(ASKS.filter((f) => !/\bneedYes\(/.test(code(read(f))))).toEqual([]);
    expect([...ASKS, ...Object.keys(DOES_NOT_ASK)].filter((f) => !files.includes(f))).toEqual([]);
  });
});
