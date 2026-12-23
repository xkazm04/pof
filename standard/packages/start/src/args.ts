/** `poof-start <genre> [--name "<title>"] [--dir <path>] [--port <n>] [--no-play] [--starters <dir>]`, parsed without throwing. */

export interface StartArgs {
  /** The genre id as typed (matched against `index.json` case-insensitively). */
  genre: string;
  /** The game's title; absent = the starter's title. */
  name?: string;
  /** The new game folder; absent = `<home>/poof-games/<slug>`. */
  dir?: string;
  /** The player's preferred port (it takes the next free one if busy). */
  port: number;
  /** Create the game but do not start the player. */
  play: boolean;
  /** The starters folder; absent = `<standard>/starters` beside this package. */
  starters?: string;
}

export const DEFAULT_PORT = 4519;
/** `pof.engine-game/1` caps `title` at 120 characters. */
export const MAX_TITLE = 120;

/** What each exit code means; the CLI prints this in its usage text. */
export const EXIT = {
  ok: 0,
  usage: 1,
  unknownGenre: 2,
  pending: 3,
  targetRefused: 4,
  badStarters: 5,
  playFailed: 6,
} as const;

export const USAGE = [
  'usage: node standard/packages/start/src/cli.ts <genre> [--name "<title>"] [--dir <path>] [--port <n>] [--no-play] [--starters <dir>]',
  '   (from inside standard/: npm run start-game -- <genre> ...)',
  'exit codes: 0 created, 1 bad arguments, 2 unknown genre, 3 starter not ready yet,',
  '            4 target folder refused, 5 starters index or starter invalid, 6 the player did not start',
].join('\n');

export type ArgsResult = { ok: true; value: StartArgs } | { ok: false; error: string };

export function parseArgs(argv: readonly string[]): ArgsResult {
  let genre: string | undefined;
  const out: Omit<StartArgs, 'genre'> = { port: DEFAULT_PORT, play: true };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? '';
    const eq = a.indexOf('=');
    const flag = a.startsWith('--') && eq > 0 ? a.slice(0, eq) : a;
    const inline = a.startsWith('--') && eq > 0 ? a.slice(eq + 1) : undefined;
    // The next option is not this one's value: `--name --no-play` forgot the name (`--name=--x` still says it).
    const value = (): string | undefined => (inline !== undefined ? inline : argv[i + 1]?.startsWith('--') ? undefined : argv[++i]);
    if (flag === '--no-play') out.play = false;
    else if (flag === '--help' || flag === '-h') return { ok: false, error: USAGE };
    else if (flag === '--name' || flag === '--dir' || flag === '--starters' || flag === '--port') {
      const v = value();
      if (v === undefined || v.trim() === '') return { ok: false, error: `${flag} wants a value\n${USAGE}` };
      if (flag === '--port') {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1 || n > 65535) return { ok: false, error: `--port wants an integer 1..65535, got ${JSON.stringify(v)}` };
        out.port = n;
      } else if (flag === '--name') {
        const name = v.trim();
        if (name.length > MAX_TITLE) return { ok: false, error: `--name is ${name.length} characters; at most ${MAX_TITLE}` };
        out.name = name;
      } else if (flag === '--dir') out.dir = v;
      else out.starters = v;
    } else if (a.startsWith('-')) return { ok: false, error: `unknown option ${a}\n${USAGE}` };
    else if (genre === undefined) genre = a;
    else return { ok: false, error: `one genre only (got ${genre} and ${a}); put a title with spaces in quotes after --name\n${USAGE}` };
  }
  if (genre === undefined || genre.trim() === '') return { ok: false, error: USAGE };
  return { ok: true, value: { genre: genre.trim(), ...out } };
}

/**
 * A `Slug` (`[a-z0-9][a-z0-9-]{1,62}`): lowercase, a-z0-9 runs joined by single hyphens, at most 63 characters.
 * Returns null when nothing usable is left (e.g. a title written only in another script).
 */
export function slugify(text: string): string | null {
  const s = text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63)
    .replace(/-+$/, '');
  return s.length >= 2 ? s : null;
}
