import type { PofClient } from '../pofClient.js';

/**
 * MCP tool annotations (spec 2025-03-26 `ToolAnnotations`): the blast radius a host uses
 * to sort tools into consent tiers — auto-approve the harmless, always confirm the
 * irreversible. They are CLAIMS this server makes about itself, not a security property:
 * a host may relax friction on a trusted server's read-only tools; it must never treat
 * the hint as proof. Published honestly and pinned to behaviour by annotations.test.ts,
 * which drives every read-only tool against a recording client and refuses any POST.
 */
export interface ToolAnnotations {
  title: string;
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

/** A tool that changes nothing in the app or on disk — safe to repeat. */
export function readOnly(title: string): ToolAnnotations {
  return { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
}

/**
 * A tool that writes, spawns, or spends. `destructive` = it can overwrite or flip state
 * that is not additive (a stored answer, a running seat); `idempotent` = repeating the same
 * call with the same arguments has no further effect; `openWorld` = it reaches beyond the
 * local app (a council run, which spends model calls).
 */
export function writes(
  title: string,
  opts: { destructive?: boolean; idempotent?: boolean; openWorld?: boolean } = {},
): ToolAnnotations {
  return {
    title,
    readOnlyHint: false,
    destructiveHint: opts.destructive ?? false,
    idempotentHint: opts.idempotent ?? false,
    openWorldHint: opts.openWorld ?? false,
  };
}

export interface ToolDef {
  name: string;
  description: string;
  /** JSON Schema for the tool's arguments. */
  inputSchema: Record<string, unknown>;
  /** Behaviour hints advertised on `tools/list`. Required: a tool without a verdict on its own blast radius cannot register. */
  annotations: ToolAnnotations;
  handler: (args: Record<string, unknown>, pof: PofClient) => Promise<unknown>;
  /**
   * A safe, read-only example invocation. The contract test calls it against a running Poof and
   * TOOLS-REFERENCE.md shows it with its answer. Omit it for a tool that writes, spends or needs an
   * id a fresh database does not have, and give the reason in `coverage.ts` → EXAMPLE_SKIP.
   */
  example?: { args: Record<string, unknown>; note?: string };
}

export function reqStr(args: Record<string, unknown>, key: string): string {
  const v = args[key];
  if (typeof v !== 'string' || v.length === 0) throw new Error(`"${key}" (non-empty string) is required`);
  return v;
}
export function optStr(args: Record<string, unknown>, key: string): string | undefined {
  const v = args[key];
  return typeof v === 'string' && v.length ? v : undefined;
}
export function optNum(args: Record<string, unknown>, key: string): number | undefined {
  const v = args[key];
  return typeof v === 'number' ? v : undefined;
}
/**
 * An explicitly STATED boolean, or undefined when the caller said nothing.
 *
 * Deliberately three-valued: a route may default a flag to `true`, and forwarding a missing
 * one as `false` would switch that off for every agent that never set it.
 */
export function optBool(args: Record<string, unknown>, key: string): boolean | undefined {
  const v = args[key];
  return typeof v === 'boolean' ? v : undefined;
}

/** Mirrors `GAME_ID_PATTERN` (`src/lib/games/types.ts`, the `pof.game/1` slug rule); status.test.ts guards the mirror. */
export const GAME_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;

/** The game a call is about, checked by the one rule every game tool shares: the id becomes a URL segment. */
export function gameIdArg(args: Record<string, unknown>, key: 'gameId' | 'game' = 'gameId'): string {
  const g = reqStr(args, key);
  if (!GAME_ID_PATTERN.test(g)) throw new Error(`"${key}" must be a game id like "my-game" (lowercase letters, digits, dashes, 2-63 chars); got "${g}"`);
  return g;
}

/** The game id the examples name. No Poof has to hold it: a live run puts one it does hold in its place (`harness.ts`). */
export const EXAMPLE_GAME = 'my-game';

export function qs(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export const STR = { type: 'string' } as const;
export const BOOL = { type: 'boolean' } as const;

export function obj(properties: Record<string, unknown>, required: string[] = []) {
  return { type: 'object', properties, required, additionalProperties: false };
}
