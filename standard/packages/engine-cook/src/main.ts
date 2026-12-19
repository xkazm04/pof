import { readFile } from 'node:fs/promises';
import { createGateLog } from './gates.ts';
import { readGlb } from './glb.ts';

export interface CliOut {
  log(s: string): void;
  error(s: string): void;
}

const USAGE = `poof-cook: the asset compiler of the 3D trial

usage:
  cook inspect <file.glb>   print each mesh's vertex and triangle counts and every gate finding (exit 1 when refused)
  cook help                 print this text

exit codes: 0 ok, 1 refused or failed, 2 bad arguments`;

async function inspect(path: string, out: CliOut): Promise<number> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(path));
  } catch (e) {
    out.error(`cannot read ${path}: ${(e as Error).message}`);
    return 1;
  }
  const log = createGateLog();
  const meshes = readGlb(bytes, log, path) ?? [];
  for (const m of meshes) {
    const vertices = m.primitives.reduce((n, p) => n + p.positions.length / 3, 0);
    const triangles = m.primitives.reduce((n, p) => n + p.indices.length / 3, 0);
    out.log(`mesh ${m.name}: ${vertices} vertices, ${triangles} triangles`);
  }
  for (const f of log.all()) out.log(`${f.state} ${f.gate} ${f.subject}: ${f.detail}`);
  return log.refused() ? 1 : 0;
}

/** Runs a command; returns the exit code and never exits the process. */
export async function runCli(argv: string[], out: CliOut): Promise<number> {
  const [command, ...rest] = argv;
  switch (command) {
    case 'help':
    case '--help':
      out.log(USAGE);
      return 0;
    case 'inspect':
      if (rest.length !== 1) {
        out.error('inspect takes exactly one argument: <file.glb>');
        return 2;
      }
      return inspect(rest[0], out);
    default:
      out.error(command === undefined ? USAGE : `unknown command: ${command}\n\n${USAGE}`);
      return 2;
  }
}
