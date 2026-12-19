import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { runProcess } from './processPool.ts';
import type { TextureJob } from './texture.ts';

export interface KtxTool {
  version: string;
  sha256: string;
  path: string;
  /** Arguments placed before the `create` arguments (the stand-in's script and flags); the real tool has none. */
  launchArgs?: string[];
}

export const KTX_PINNED_VERSION = '4.4.2';

const DEFAULT_TOOLS_JSON = fileURLToPath(new URL('../tools.json', import.meta.url));

function installHint(toolsJson: string): string {
  return (
    `ktx ${KTX_PINNED_VERSION} is required: download KTX-Software-${KTX_PINNED_VERSION}-Windows-x64.exe from ` +
    `https://github.com/KhronosGroup/KTX-Software/releases/tag/v${KTX_PINNED_VERSION}, install it, ` +
    `and set "path" and "sha256" under "ktx" in ${toolsJson}`
  );
}

async function sha256File(path: string): Promise<string> {
  const h = createHash('sha256');
  for await (const chunk of createReadStream(path)) h.update(chunk as Buffer);
  return h.digest('hex');
}

/** Finds the pinned `ktx` from `tools.json` and checks its version and sha256. Only for the real tool. */
export async function locateKtx(toolsJsonPath: string = DEFAULT_TOOLS_JSON): Promise<{ ok: true; tool: KtxTool } | { ok: false; detail: string }> {
  const fail = (what: string) => ({ ok: false as const, detail: `${what}. ${installHint(toolsJsonPath)}` });
  let entry: { version?: unknown; path?: unknown; sha256?: unknown } | undefined;
  try {
    entry = (JSON.parse(await readFile(toolsJsonPath, 'utf8')) as { ktx?: typeof entry })?.ktx;
  } catch (err) {
    return fail(`cannot read ${toolsJsonPath}: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (entry === null || typeof entry !== 'object' || typeof entry.path !== 'string' || typeof entry.sha256 !== 'string') {
    return fail(`${toolsJsonPath} has no "ktx" entry with "path" and "sha256"`);
  }
  if (entry.version !== KTX_PINNED_VERSION) return fail(`${toolsJsonPath} pins ktx ${String(entry.version)}, not ${KTX_PINNED_VERSION}`);
  const path = entry.path;
  try {
    if (!(await stat(path)).isFile()) return fail(`the ktx executable ${path} is missing (not a file)`);
  } catch {
    return fail(`the ktx executable ${path} is missing`);
  }
  const run = await runProcess(path, ['--version'], 30_000);
  const printed = `${run.stdout}${run.stderr}`.trim();
  const reported = /v?(\d+\.\d+\.\d+)/.exec(printed)?.[1];
  if (run.code !== 0 || reported !== KTX_PINNED_VERSION) {
    return fail(`${path} --version printed "${printed.slice(0, 200)}" (exit ${run.code ?? run.error}), not version ${KTX_PINNED_VERSION}`);
  }
  const actual = await sha256File(path);
  if (actual !== entry.sha256) return fail(`${path} has sha256 ${actual}, but ${toolsJsonPath} expects ${entry.sha256} (ktx ${KTX_PINNED_VERSION})`);
  return { ok: true, tool: { version: KTX_PINNED_VERSION, sha256: actual, path } };
}

/** The `ktx create` arguments: UASTC quality 2, a generated mip chain, one thread, no RDO; the transfer function from the role. */
export function ktxArgs(job: Omit<TextureJob, 'image'>, input: string, output: string): string[] {
  const srgb = job.role === 'baseColor' || job.role === 'emissive';
  const format = `${job.channels === 'rgba' ? 'R8G8B8A8' : 'R8G8B8'}_${srgb ? 'SRGB' : 'UNORM'}`;
  return [
    'create',
    '--format',
    format,
    '--assign-tf',
    srgb ? 'srgb' : 'linear',
    '--encode',
    'uastc',
    '--uastc-quality',
    '2',
    '--generate-mipmap',
    ...(job.supercompression === 'zstd' ? ['--zstd', '3'] : []),
    '--threads',
    '1',
    input,
    output,
  ];
}
