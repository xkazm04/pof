/**
 * `codex`: one `codex exec` call on the player's ChatGPT subscription.
 *
 * Stance (checked against `codex exec --help` and `codex features list`, codex-cli 0.177.4,
 * 2026-12-18): `-s read-only` sandbox, `--skip-git-repo-check`, `--ephemeral`,
 * `--ignore-user-config` (no user MCP servers, profiles or hooks; auth still comes from
 * CODEX_HOME), `--ignore-rules`, the tool features switched off one by one (shell, unified exec,
 * browser, computer use, apps, plugins, image generation, hooks), `-C` an empty temp directory,
 * `--json` for usage, `-o` for the last message, the prompt on stdin (`-`). `OPENAI_API_KEY` and
 * `CODEX_API_KEY` are removed so the call bills the subscription. Codex has no system-prompt flag
 * in exec mode, so the system text is prepended to the prompt.
 */
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BridgeAiRequest, BridgeAiResponse } from '@pof-std/contracts';
import { BRIDGE_PROTOCOL } from '@pof-std/contracts';
import { flattenMessages, parseJsonAnswer } from '../prompt.ts';
import { childEnv, runChild, withTempDir } from './spawn.ts';
import { probeVersion, providerError, tail, type BridgeProviderPlugin } from './types.ts';

const STRIP_ENV = ['OPENAI_API_KEY', 'CODEX_API_KEY'];

/** Tool-bearing features on by default in 0.177.4. A dated list: re-check on a codex upgrade. */
export const CODEX_DISABLED_FEATURES = [
  'shell_tool',
  'unified_exec',
  'browser_use',
  'computer_use',
  'in_app_browser',
  'apps',
  'plugins',
  'image_generation',
  'hooks',
] as const;

export function codexArgs(dir: string, lastFile: string): string[] {
  return [
    'exec',
    '--skip-git-repo-check',
    '-s', 'read-only',
    '--ephemeral',
    '--ignore-user-config',
    '--ignore-rules',
    ...CODEX_DISABLED_FEATURES.flatMap((f) => ['--disable', f]),
    '--color', 'never',
    '--json',
    '-C', dir,
    '-o', lastFile,
    '-',
  ];
}

function num(x: unknown): number | undefined {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.round(x) : undefined;
}

export interface CodexEvents {
  inputTokens?: number;
  outputTokens?: number;
  model?: string;
  lastMessage?: string;
  error?: string;
}

/** Read the `--json` event stream: usage from `turn.completed`, text from the last agent message. */
export function parseCodexEvents(stdout: string): CodexEvents {
  const out: CodexEvents = {};
  for (const line of stdout.split('\n')) {
    const t = line.trim();
    if (!t.startsWith('{')) continue;
    let ev: Record<string, unknown>;
    try {
      ev = JSON.parse(t) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (typeof ev.model === 'string') out.model = ev.model;
    const usage = ev.usage as Record<string, unknown> | undefined;
    if (ev.type === 'turn.completed' && usage) {
      const input = num(usage.input_tokens);
      const output = num(usage.output_tokens);
      if (input !== undefined) out.inputTokens = input;
      if (output !== undefined) out.outputTokens = output;
    }
    const item = ev.item as Record<string, unknown> | undefined;
    if (ev.type === 'item.completed' && item?.type === 'agent_message' && typeof item.text === 'string') {
      out.lastMessage = item.text;
    }
    if (ev.type === 'turn.failed' || ev.type === 'error') {
      const err = ev.error as Record<string, unknown> | undefined;
      out.error = typeof ev.message === 'string' ? ev.message : typeof err?.message === 'string' ? err.message : t;
    }
  }
  return out;
}

export function codexProvider(command = 'codex'): BridgeProviderPlugin {
  return {
    id: 'codex',
    available: () => probeVersion(command, childEnv(STRIP_ENV)),
    run: (req: BridgeAiRequest, signal: AbortSignal) =>
      withTempDir(async (dir): Promise<BridgeAiResponse> => {
        const { system, prompt } = flattenMessages(req);
        const lastFile = join(dir, 'last-message.txt');
        const work = join(dir, 'work');
        await mkdir(work);
        const stdin = `${system}\n\n---\n\n${prompt}`;
        const env = childEnv(STRIP_ENV);
        const r = await runChild({ command, args: codexArgs(work, lastFile), stdin, cwd: work, env, signal });
        if (r.aborted) return providerError('aborted');
        if (r.spawnError !== undefined) return providerError(`could not start codex: ${r.spawnError}`);
        const ev = parseCodexEvents(r.stdout);
        const fromFile = await readFile(lastFile, 'utf8').catch(() => undefined);
        const text = (fromFile ?? ev.lastMessage ?? '').trim();
        if (r.code !== 0 || text === '') {
          return providerError(`codex exited ${String(r.code)}: ${ev.error ?? tail(r.stderr || r.stdout)}`);
        }
        let output: { text: string; json?: unknown } = { text };
        if (req.input.schema !== undefined) {
          const parsed = parseJsonAnswer(text);
          if (!parsed.ok) return providerError(parsed.detail);
          output = { text, json: parsed.value };
        }
        const usage: { inputTokens?: number; outputTokens?: number } = {};
        if (ev.inputTokens !== undefined) usage.inputTokens = ev.inputTokens;
        if (ev.outputTokens !== undefined) usage.outputTokens = ev.outputTokens;
        return { pof: BRIDGE_PROTOCOL, ok: true, output, provider: 'codex', model: ev.model ?? 'codex', usage };
      }),
  };
}
