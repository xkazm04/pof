#!/usr/bin/env node
/**
 * `npm run trial:character -- <command> [options]`: the commands of the 3D trial's character motion phase
 * (docs/superpowers/plans/2026-12-20-poof-3d-trial-character-motion.md).
 *
 * - `turnaround --body miller|apprentice [--scale <k>] [--pose <name>] [--closeup] --out <png>`: the generated body,
 *   skinned on the CPU, from four sides (characterTurnaround.ts).
 * - `preview --scenario walk|lift-blockout --out <dir>`: the capsule figure walking, turning and stopping, or doing the
 *   lift's blockout, filmed to an MP4 and a contact sheet (characterPreview.ts).
 *
 * Each command lives in its own module and exports `run(argv, io)`, returning the exit code (0 done, 1 failed, 2 bad
 * arguments). A new command is one line in `COMMANDS`. Node 22.18+/24 strips the types, so this runs as is.
 */
import { installResolveHook } from './resolveHook.ts';

interface Io { log(s: string): void; error(s: string): void }
type Run = (argv: string[], io: Io) => Promise<number>;

const COMMANDS: Readonly<Record<string, () => Promise<Run>>> = {
  turnaround: async () => (await import('./characterTurnaround.ts')).run,
  preview: async () => (await import('./characterPreview.ts')).run,
};

const io: Io = { log: (s) => process.stdout.write(`${s}\n`), error: (s) => process.stderr.write(`${s}\n`) };
const [command, ...rest] = process.argv.slice(2);
let code = 2;
if (command === undefined || !(command in COMMANDS)) {
  io.error(`usage: trial:character -- <${Object.keys(COMMANDS).join('|')}> [options]`);
} else {
  // The commands load the Standard's packages by name, which plain Node resolves only through the hook.
  installResolveHook();
  try {
    code = await (await COMMANDS[command]())(rest, io);
  } catch (e) {
    io.error(`${command}: ${e instanceof Error ? e.message : String(e)}`);
    code = 1;
  }
}
await new Promise<void>((r) => process.stdout.write('', () => r()));
process.exit(code);
