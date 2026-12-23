import { describe, it, expect } from 'vitest';
import {
  buildTrellisArgs, parseTrellisOutput, runTrellis, toWslPath, fromWslPath,
} from '@/lib/visual-gen/trellis-runner';
import { trellisFaceLimit, trellisGateDeps } from '@/lib/visual-gen/trellis-job-store';

const SPEC = { imagePath: 'in.png', outputPath: 'out/mesh.glb' };
const ENV = { POF_TRELLIS_ROOT: '/home/u/TRELLIS.2', POF_TRELLIS_VENV: '/home/u/t2env/bin/python' };

describe('toWslPath / fromWslPath', () => {
  it('translates a Windows path onto /mnt/<drive>', () => {
    expect(toWslPath('C:/Users/k/pof/in.png')).toBe('/mnt/c/Users/k/pof/in.png');
    expect(toWslPath('C:\\Users\\k\\pof\\in.png')).toBe('/mnt/c/Users/k/pof/in.png');
    expect(toWslPath('D:/gen/a.glb')).toBe('/mnt/d/gen/a.glb');
  });

  /** The venv python and the TRELLIS.2 checkout legitimately live INSIDE the distro.
   *  Rewriting them would break every WSL-mode run. */
  it('passes an already-POSIX path through untouched', () => {
    expect(toWslPath('/home/u/t2env/bin/python')).toBe('/home/u/t2env/bin/python');
  });

  it('round-trips a Windows path', () => {
    expect(fromWslPath(toWslPath('C:/Users/k/out.glb'))).toBe('C:/Users/k/out.glb');
  });

  it('leaves a non-/mnt path alone on the way back', () => {
    expect(fromWslPath('/home/u/out.glb')).toBe('/home/u/out.glb');
  });
});

describe('buildTrellisArgs', () => {
  it('passes image, output, trellis-root', () => {
    const a = buildTrellisArgs('pof_trellis.py', SPEC, '/root');
    expect(a).toEqual(expect.arrayContaining([
      '--image', 'in.png', '--output', 'out/mesh.glb', '--trellis-root', '/root',
    ]));
    expect(a[0]).toBe('pof_trellis.py');
  });

  it('omits optional flags unless provided', () => {
    const a = buildTrellisArgs('s', SPEC, 'r');
    expect(a).not.toContain('--model');
    expect(a).not.toContain('--decimation-target');
    expect(a).not.toContain('--texture-size');
  });

  it('passes the native face budget and texture size when set', () => {
    const a = buildTrellisArgs('s', { ...SPEC, decimationTarget: 40000, textureSize: 2048 }, 'r');
    expect(a[a.indexOf('--decimation-target') + 1]).toBe('40000');
    expect(a[a.indexOf('--texture-size') + 1]).toBe('2048');
  });

  it('translates only the Windows-side paths in wsl mode', () => {
    const a = buildTrellisArgs('C:/pof/s.py', { imagePath: 'C:/pof/in.png', outputPath: 'C:/pof/out.glb' }, '/home/u/TRELLIS.2', true);
    expect(a[0]).toBe('/mnt/c/pof/s.py');
    expect(a[a.indexOf('--image') + 1]).toBe('/mnt/c/pof/in.png');
    expect(a[a.indexOf('--trellis-root') + 1]).toBe('/home/u/TRELLIS.2');
  });
});

describe('parseTrellisOutput', () => {
  it('parses DONE + verts/faces/vram/bake/preview markers', () => {
    const out = [
      'POF_T2_LOAD_S=44', 'noise', 'POF_T2_GEN_S=31.2', 'POF_T2_VRAM_GB=21.4',
      'POF_T2_BAKE_S=18.5', 'POF_T2_VERTS=20001', 'POF_T2_FACES=40000',
      'POF_T2_PREVIEW=out/mesh.preview.png', 'POF_T2_DONE=out/mesh.glb',
    ].join('\n');
    const r = parseTrellisOutput(out);
    expect(r.ok).toBe(true);
    expect(r.meshPath).toBe('out/mesh.glb');
    expect(r.faces).toBe(40000);
    expect(r.vramGb).toBeCloseTo(21.4);
    expect(r.bakeSeconds).toBeCloseTo(18.5);
    expect(r.previewPath).toBe('out/mesh.preview.png');
  });

  it('reports ok=false + error when the script raised', () => {
    const r = parseTrellisOutput("Traceback...\nPOF_T2_ERROR=OutOfMemoryError('CUDA oom')");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/oom/i);
  });
});

describe('runTrellis (orchestration, deps-seam)', () => {
  it('runs the venv python, parses markers, confirms the mesh file', async () => {
    const run = async (_cmd: string, args: string[]) => {
      const out = args[args.indexOf('--output') + 1];
      return { stdout: `POF_T2_FACES=40000\nPOF_T2_VRAM_GB=21.4\nPOF_T2_DONE=${out}`, code: 0 };
    };
    const res = await runTrellis(SPEC, { run, fileExists: () => true, env: ENV, now: () => 1 });
    expect(res.ok).toBe(true);
    expect(res.meshPath).toBe('out/mesh.glb');
    expect(res.faces).toBe(40000);
  });

  it('spawns through wsl.exe and maps the produced path back to Windows', async () => {
    const seen: { cmd: string; args: string[] }[] = [];
    const run = async (cmd: string, args: string[]) => {
      seen.push({ cmd, args });
      return { stdout: 'POF_T2_DONE=/mnt/c/pof/out.glb', code: 0 };
    };
    const res = await runTrellis(
      { imagePath: 'C:/pof/in.png', outputPath: 'C:/pof/out.glb', scriptPath: 'C:/pof/s.py' },
      { run, fileExists: () => true, env: { ...ENV, POF_TRELLIS_WSL: 'Ubuntu' }, now: () => 1 },
    );
    expect(seen[0].cmd).toBe('wsl.exe');
    expect(seen[0].args.slice(0, 3)).toEqual(['-d', 'Ubuntu', '--exec']);
    expect(seen[0].args).toContain('/home/u/t2env/bin/python');
    expect(res.ok).toBe(true);
    // Reported as a WSL path, handed back to PoF as a Windows one.
    expect(res.meshPath).toBe('C:/pof/out.glb');
  });

  /** Killing wsl.exe from Windows does not reach the Linux process, so the limit has to run inside the distro. */
  it('a run inside WSL carries its own time limit, which ends before the one outside', async () => {
    const seen: { args: string[]; timeoutMs: number }[] = [];
    const res = await runTrellis(
      { imagePath: 'C:/pof/in.png', outputPath: 'C:/pof/out.glb', scriptPath: 'C:/pof/s.py', timeoutMs: 600_000 },
      {
        run: async (_cmd, args, timeoutMs) => { seen.push({ args, timeoutMs }); return { stdout: 'POF_T2_LOAD_S=44', code: 124 }; },
        fileExists: () => true, env: { ...ENV, POF_TRELLIS_WSL: 'Ubuntu' }, now: () => 1,
      },
    );
    expect(seen[0].args.slice(0, 8)).toEqual(
      ['-d', 'Ubuntu', '--exec', 'timeout', '-k', '10', '600', '/home/u/t2env/bin/python'],
    );
    expect(seen[0].timeoutMs).toBeGreaterThan(610_000);
    expect(res.error).toMatch(/timed out after 10 min/);
  });

  /**
   * With `--` wsl.exe hands the command line to bash. Measured in Ubuntu-24.04: a path with ', & or ( then ends
   * in a shell error and $ is expanded. `--exec` has no shell, so nothing expands a ~ either.
   */
  it('nothing in a path is read by a shell inside WSL, and a ~ is refused before the run', async () => {
    const seen: string[][] = [];
    const run = async (_cmd: string, args: string[]) => { seen.push(args); return { stdout: 'POF_T2_DONE=/mnt/c/x.glb', code: 0 }; };
    const deps = { run, fileExists: () => true, now: () => 1 };
    const spec = { imagePath: "C:/it's/a&b (1).png", outputPath: 'C:/out/$x.glb', scriptPath: 'C:/pof/s.py' };
    await runTrellis(spec, { ...deps, env: { ...ENV, POF_TRELLIS_WSL: 'Ubuntu' } });
    expect(seen[0]).not.toContain('--');
    expect(seen[0]).toEqual(expect.arrayContaining(["/mnt/c/it's/a&b (1).png", '/mnt/c/out/$x.glb']));

    for (const key of ['POF_TRELLIS_VENV', 'POF_TRELLIS_ROOT']) {
      const res = await runTrellis(spec, { ...deps, env: { ...ENV, POF_TRELLIS_WSL: 'Ubuntu', [key]: '~/t2/x' } });
      expect(res.ok).toBe(false);
      expect(res.error).toContain(key);
    }
    expect(seen).toHaveLength(1);
  });

  it('a run killed inside WSL before its limit is not called a timeout', async () => {
    const res = await runTrellis(SPEC, {
      run: async () => ({ stdout: '', code: 137 }), fileExists: () => true,
      env: { ...ENV, POF_TRELLIS_WSL: 'Ubuntu' }, now: () => 1,
    });
    expect(res.error).toMatch(/exited with code 137/);
  });

  it('a run outside WSL has one limit, the process seam\'s own', async () => {
    const seen: { args: string[]; timeoutMs: number }[] = [];
    await runTrellis({ ...SPEC, timeoutMs: 600_000 }, {
      run: async (_cmd, args, timeoutMs) => { seen.push({ args, timeoutMs }); return { stdout: '', code: 1 }; },
      fileExists: () => true, env: ENV, now: () => 1,
    });
    expect(seen[0].args).not.toContain('timeout');
    expect(seen[0].timeoutMs).toBe(600_000);
  });

  it('errors when POF_TRELLIS_ROOT is unset', async () => {
    const res = await runTrellis(SPEC, { run: async () => ({ stdout: '', code: 0 }), env: { POF_TRELLIS_VENV: 'py' } });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/POF_TRELLIS_ROOT/);
  });

  it('errors when POF_TRELLIS_VENV is unset', async () => {
    const res = await runTrellis(SPEC, { run: async () => ({ stdout: '', code: 0 }), env: { POF_TRELLIS_ROOT: 'r' } });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/POF_TRELLIS_VENV/);
  });

  it('fails when the script claims done but no mesh file exists', async () => {
    const run = async () => ({ stdout: 'POF_T2_DONE=out/mesh.glb', code: 0 });
    const fileExists = (p: string) => !p.endsWith('mesh.glb');
    const res = await runTrellis(SPEC, { run, fileExists, env: ENV });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/mesh file/i);
  });
});

describe('trellis budget wiring', () => {
  it('derives the generator face limit from the asset class', () => {
    expect(trellisFaceLimit({ ...SPEC, assetClass: 'character' })).toBe(40_000);
    expect(trellisFaceLimit({ ...SPEC, assetClass: 'weapon' })).toBe(15_000);
  });

  it('lets an explicit decimationTarget win over the class', () => {
    expect(trellisFaceLimit({ ...SPEC, assetClass: 'character', decimationTarget: 9 })).toBe(9);
  });

  it('sends no budget for an unknown class', () => {
    expect(trellisFaceLimit({ ...SPEC })).toBeUndefined();
  });

  /** The invariant `localCritiqueDeps` protects: never grade against a budget that was
   *  not actually sent. TRELLIS.2 may attach one ONLY because it really sends it. */
  it('attaches a budget grade iff a limit was actually sent', () => {
    expect(trellisGateDeps('character', undefined, 40_000).deps.budget).toEqual({
      triangleBudget: 40_000, topology: 'triangles',
    });
    expect(trellisGateDeps('character', undefined, undefined).deps.budget).toBeUndefined();
  });
});

describe('attention backend passthrough', () => {
  it('omits the flag by default and forwards it when pinned', () => {
    expect(buildTrellisArgs('s', SPEC, 'r')).not.toContain('--attn-backend');
    const a = buildTrellisArgs('s', { ...SPEC, attnBackend: 'xformers' }, 'r');
    expect(a[a.indexOf('--attn-backend') + 1]).toBe('xformers');
  });
});
