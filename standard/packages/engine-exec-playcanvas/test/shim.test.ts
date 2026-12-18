/**
 * The shim rule: `src/pcShim.ts` is the only file that touches PlayCanvas internals (an underscore-prefixed
 * member, `.impl`, `.wgpu`, `.passEncoder`, `setReleaseSourceAfterUpload`, `initFromGpuDevice`), and every
 * call it makes is listed in `SHIM_CALLS` with why it is needed and what it risks.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as shim from '../src/pcShim.ts';
import { SHIM_CALLS } from '../src/pcShim.ts';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const FORBIDDEN = ['.impl', '.wgpu', 'setReleaseSourceAfterUpload', 'initFromGpuDevice', '.passEncoder'];
/** A property access whose name starts with an underscore: `x._foo`, `x?._foo`. */
const UNDERSCORE_ACCESS = /\??\.\s*_[A-Za-z0-9_$]/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sourceFiles(p);
    return /\.ts$/.test(name) ? [p] : [];
  });
}

/** The code with comments and string literals blanked, so prose and messages cannot trip the scan. */
function codeOnly(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, "''");
}

/** Offending fragments of `src`, as `line: text`. */
function offences(src: string): string[] {
  const out: string[] = [];
  codeOnly(src).split('\n').forEach((line, i) => {
    if (UNDERSCORE_ACCESS.test(line)) out.push(`${i + 1}: ${line.trim()}`);
    for (const f of FORBIDDEN) if (line.includes(f)) out.push(`${i + 1}: ${line.trim()} (${f})`);
  });
  return out;
}

describe('engine-exec-playcanvas shim boundary', () => {
  it('only pcShim.ts touches PlayCanvas internals', () => {
    const files = sourceFiles(SRC).filter((f) => !f.endsWith('pcShim.ts'));
    expect(files.length).toBeGreaterThan(0);
    const found = files.flatMap((f) => offences(readFileSync(f, 'utf8')).map((o) => `${f}:${o}`));
    expect(found).toEqual([]);
  });

  it('the scan bites: it flags each forbidden form', () => {
    expect(offences('const n = layer._forwardDrawCalls;')).toHaveLength(1);
    expect(offences('const n = layer?._x;')).toHaveLength(1);
    for (const f of FORBIDDEN) expect(offences(`x${f.startsWith('.') ? f : `.${f}`}(y);`).length).toBeGreaterThan(0);
    expect(offences("const s = 'a._b .impl'; // x._y")).toEqual([]);
  });

  it('every shim call is listed with a reason and a risk', () => {
    for (const c of SHIM_CALLS) {
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.why.length).toBeGreaterThan(10);
      expect(c.risk.length).toBeGreaterThan(10);
    }
    expect(new Set(SHIM_CALLS.map((c) => c.name)).size).toBe(SHIM_CALLS.length);
  });

  it('every function pcShim.ts exports is a listed shim call, and every listed call exists', () => {
    const exported = Object.entries(shim).filter(([, v]) => typeof v === 'function').map(([k]) => k).sort();
    expect(exported).toEqual(SHIM_CALLS.map((c) => c.name).sort());
  });
});
