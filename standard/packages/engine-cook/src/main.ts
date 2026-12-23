import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { missingValue } from './cliArgs.ts';
import { createGateLog } from './gates.ts';
import { readGlb } from './glb.ts';
import { reportMarkdown } from './verify/report.ts';
import { verifyWorld } from './verify/verify.ts';

export interface CliOut {
  log(s: string): void;
  error(s: string): void;
}

const USAGE = `poof-cook: the asset compiler of the 3D trial

usage:
  cook inspect <file.glb>   print each mesh's vertex and triangle counts and every gate finding (exit 1 when refused)
  cook verify --world <dir> [--transcode-sample N] [--views] [--views-dir <dir>]
              [--view-texels N] [--view-at <x>,<z>,<yawDegrees>]...
                            verify a cooked world from its files alone: print the report, write <dir>/verify-report.json
                            (default sample 32 textures; views go to <dir>/views) (exit 1 when any problem)
                            --view-texels: the texture target the views sample at, 64 to 4096 (default 256)
                            --view-at: one more viewpoint standing on the ground at world (x, z), yaw in degrees
                            (0 looks toward +z, positive toward +x); repeatable, writes at-<k>-eye.png and
                            at-<k>-oblique.png; both need --views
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

async function verify(args: string[], out: CliOut): Promise<number> {
  let root: string | undefined;
  let transcodeSample = 32;
  let views = false;
  let viewsDir: string | undefined;
  let viewTexels: number | undefined;
  const viewAt: { x: number; z: number; yawDegrees: number }[] = [];
  const missing = missingValue(args, ['--world', '--views-dir']);
  if (missing !== undefined) {
    out.error(missing);
    return 2;
  }
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    const value = (): string | undefined => (i + 1 < args.length ? args[++i] : undefined);
    if (a === '--world') root = value();
    else if (a === '--views') views = true;
    else if (a === '--views-dir') viewsDir = value();
    else if (a === '--transcode-sample') {
      const v = value();
      transcodeSample = v !== undefined && /^\d+$/.test(v) ? Number(v) : NaN;
      if (!Number.isSafeInteger(transcodeSample)) {
        out.error(`--transcode-sample takes a non-negative integer, got ${v ?? 'nothing'}`);
        return 2;
      }
    } else if (a === '--view-texels') {
      const v = value();
      viewTexels = v !== undefined && /^\d+$/.test(v) ? Number(v) : NaN;
      if (!(viewTexels >= 64 && viewTexels <= 4096)) {
        out.error(`--view-texels takes an integer from 64 to 4096, got ${v ?? 'nothing'}`);
        return 2;
      }
    } else if (a === '--view-at') {
      const v = value();
      const parts = v === undefined ? [] : v.split(',');
      const n = parts.map((p) => (p.trim() === '' ? NaN : Number(p)));
      if (n.length !== 3 || !n.every(Number.isFinite)) {
        out.error(`--view-at takes <x>,<z>,<yawDegrees> (three finite numbers), got ${v ?? 'nothing'}`);
        return 2;
      }
      viewAt.push({ x: n[0], z: n[1], yawDegrees: n[2] });
    } else {
      out.error(`verify: unknown argument ${a}`);
      return 2;
    }
  }
  if (root === undefined) {
    out.error('verify needs --world <dir>');
    return 2;
  }
  if (!views && (viewTexels !== undefined || viewAt.length > 0)) {
    out.error('--view-at and --view-texels need --views');
    return 2;
  }
  const report = await verifyWorld({ root, transcodeSample, views, viewsDir, viewTexels, viewAt: viewAt.length > 0 ? viewAt : undefined });
  out.log(reportMarkdown(report));
  // Write the JSON only into a folder that exists: verifying a path that is not there must not create it.
  const isDir = await stat(root).then((s) => s.isDirectory(), () => false);
  if (isDir) await writeFile(join(root, 'verify-report.json'), `${JSON.stringify(report, null, 2)}\n`);
  return report.ok ? 0 : 1;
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
    case 'verify':
      return verify(rest, out);
    default:
      out.error(command === undefined ? USAGE : `unknown command: ${command}\n\n${USAGE}`);
      return 2;
  }
}
