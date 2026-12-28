/**
 * `claude-code`: one `claude -p --output-format json` call on the player's Claude subscription.
 *
 * Stance (checked against `claude --help`, Claude Code 2.1.352, 2026-12-18): `--tools ""` (no
 * built-in tool at all), `--restricted` (ignores user/project/local settings, so no hooks, and
 * removes code-running tools), `--strict-mcp-config` with no `--mcp-config` (no MCP server),
 * `--permission-mode dontAsk`, `--no-session-persistence`, `--max-turns 1`, an empty temp
 * working directory (no CLAUDE.md), the game's system text from a file via `--system-prompt-file`
 * (replacing the coding-agent prompt), the prompt on stdin. `ANTHROPIC_API_KEY` and
 * `ANTHROPIC_AUTH_TOKEN` are removed so the call bills the subscription, not a metered key.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { BridgeAiRequest, BridgeAiResponse } from '@pof-std/contracts';
import { BRIDGE_PROTOCOL } from '@pof-std/contracts';
import { flattenMessages, parseJsonAnswer } from '../prompt.ts';
import { childEnv, runChild, withTempDir } from './spawn.ts';
import { probeVersion, providerError, tail, type BridgeProviderPlugin } from './types.ts';

/** What every start of `claude` takes out of its environment: what bills an account instead of the subscription, and the marks of a session around it. */
export const CLAUDE_STRIP_ENV: readonly string[] = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT'];

export function claudeArgs(systemFile: string): string[] {
  return [
    '-p',
    '--output-format', 'json',
    '--tools', '',
    '--restricted',
    '--strict-mcp-config',
    '--permission-mode', 'dontAsk',
    '--no-session-persistence',
    '--max-turns', '1',
    '--system-prompt-file', systemFile,
  ];
}

interface ClaudeJson {
  type?: unknown;
  subtype?: unknown;
  is_error?: unknown;
  result?: unknown;
  usage?: Record<string, unknown>;
  modelUsage?: Record<string, unknown>;
}

function num(x: unknown): number {
  return typeof x === 'number' && Number.isFinite(x) && x >= 0 ? Math.round(x) : 0;
}

/** Read the single JSON result `claude -p --output-format json` prints. Exported for tests. */
export function parseClaudeResult(
  stdout: string,
  wantJson: boolean,
): BridgeAiResponse {
  let doc: ClaudeJson;
  try {
    const line = stdout.trim().split('\n').filter((l) => l.trim().startsWith('{')).pop() ?? '';
    doc = JSON.parse(line) as ClaudeJson;
  } catch {
    return providerError(`claude printed no JSON result: ${tail(stdout, 300)}`);
  }
  if (doc.is_error === true || doc.subtype !== 'success' || typeof doc.result !== 'string') {
    const why = typeof doc.result === 'string' ? doc.result : String(doc.subtype ?? 'unknown');
    return providerError(`claude: ${why}`);
  }
  const u = doc.usage ?? {};
  const inputTokens = num(u.input_tokens) + num(u.cache_creation_input_tokens) + num(u.cache_read_input_tokens);
  const model = Object.keys(doc.modelUsage ?? {})[0] ?? 'claude-code';
  const text = doc.result;
  let output: { text: string; json?: unknown } = { text };
  if (wantJson) {
    const parsed = parseJsonAnswer(text);
    if (!parsed.ok) return providerError(parsed.detail);
    output = { text, json: parsed.value };
  }
  return {
    pof: BRIDGE_PROTOCOL,
    ok: true,
    output,
    provider: 'claude-code',
    model,
    usage: { inputTokens, outputTokens: num(u.output_tokens) },
  };
}

export function claudeCodeProvider(command = 'claude'): BridgeProviderPlugin {
  return {
    id: 'claude-code',
    available: () => probeVersion(command, childEnv(CLAUDE_STRIP_ENV)),
    run: (req: BridgeAiRequest, signal: AbortSignal) =>
      withTempDir(async (dir) => {
        const { system, prompt } = flattenMessages(req);
        const systemFile = join(dir, 'system.txt');
        await writeFile(systemFile, system, 'utf8');
        const env = childEnv(CLAUDE_STRIP_ENV);
        if (req.maxOutputTokens !== undefined) env.CLAUDE_CODE_MAX_OUTPUT_TOKENS = String(req.maxOutputTokens);
        const r = await runChild({ command, args: claudeArgs(systemFile), stdin: prompt, cwd: dir, env, signal });
        if (r.aborted) return providerError('aborted');
        if (r.spawnError !== undefined) return providerError(`could not start claude: ${r.spawnError}`);
        const parsed = parseClaudeResult(r.stdout, req.input.schema !== undefined);
        if (!parsed.ok && r.code !== 0 && r.stderr.trim()) {
          return providerError(`claude exited ${String(r.code)}: ${tail(r.stderr)}`);
        }
        return parsed;
      }),
  };
}
