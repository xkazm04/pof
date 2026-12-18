/** `poof-play <gameDir> [--port N] [--lan]`, parsed without throwing. */

export interface PlayArgs {
  gameDir: string;
  /** Preferred port; the server takes the next free one if it is busy. */
  port: number;
  /** Bind 0.0.0.0 and print the LAN URL (phone testing). */
  lan: boolean;
}

export const DEFAULT_PORT = 5188;
export const USAGE = 'usage: node standard/packages/engine-play/src/cli.ts <gameDir> [--port N] [--lan]';

export function parseArgs(argv: readonly string[]): { ok: true; value: PlayArgs } | { ok: false; error: string } {
  let gameDir: string | undefined;
  let port = DEFAULT_PORT;
  let lan = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? '';
    if (a === '--lan') lan = true;
    else if (a === '--port' || a.startsWith('--port=')) {
      const raw = a === '--port' ? argv[++i] : a.slice('--port='.length);
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 65535) return { ok: false, error: `--port wants an integer 1..65535, got ${JSON.stringify(raw)}` };
      port = n;
    } else if (a === '--help' || a === '-h') return { ok: false, error: USAGE };
    else if (a.startsWith('-')) return { ok: false, error: `unknown option ${a}\n${USAGE}` };
    else if (gameDir === undefined) gameDir = a;
    else return { ok: false, error: `one game folder only (got ${gameDir} and ${a})\n${USAGE}` };
  }
  if (gameDir === undefined) return { ok: false, error: USAGE };
  return { ok: true, value: { gameDir, port, lan } };
}
