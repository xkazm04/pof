#!/usr/bin/env node
/**
 * Builds the kernel for the browser: `cargo build --release --target wasm32-unknown-unknown`, then
 * `wasm-bindgen --target web` into `pkg/`, then `pkg/size.json`:
 *   { rawBytes, brotliBytes, sha256, webgpuOnly }
 * rawBytes / brotliBytes (Brotli quality 11 through node:zlib) and sha256 are of the served `pkg/poof_kernel_bg.wasm`,
 * which carries both backends (see Cargo.toml). webgpuOnly is a measurement only: the same crate built with
 * `--no-default-features` (no WebGL2 backend) into `target/webgpu-only/`, run through wasm-bindgen there, and sized
 * the same way, `{ rawBytes, brotliBytes }`; it is never served. If that build cannot be produced, webgpuOnly is
 * `"unmeasured"` and webgpuOnlyReason says why. Works from any current directory; exits non-zero with the failing
 * step named. Run it as `npm run trial:kernel`.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';

const CRATE = fileURLToPath(new URL('.', import.meta.url));
const PKG = fileURLToPath(new URL('./pkg/', import.meta.url));
const WASM = fileURLToPath(new URL('./target/wasm32-unknown-unknown/release/poof_kernel.wasm', import.meta.url));
const OUT_WASM = `${PKG}poof_kernel_bg.wasm`;
const WEBGPU_ONLY_TARGET = fileURLToPath(new URL('./target/webgpu-only/', import.meta.url));
const WEBGPU_ONLY_WASM = `${WEBGPU_ONLY_TARGET}wasm32-unknown-unknown/release/poof_kernel.wasm`;
const WEBGPU_ONLY_PKG = `${WEBGPU_ONLY_TARGET}pkg/`;

/** Runs one step; answers an error message instead of exiting when `soft`. */
function step(name, cmd, args, soft = false) {
  const t0 = performance.now();
  process.stdout.write(`> ${name}: ${cmd} ${args.join(' ')}\n`);
  const r = spawnSync(cmd, args, { cwd: CRATE, stdio: 'inherit' });
  let error;
  if (r.error) error = `${name}: could not run ${cmd}${r.error.code === 'ENOENT' ? ` (${cmd} is not on PATH)` : ''}: ${r.error.message}`;
  else if (r.status !== 0) error = `${name}: ${cmd} exited with ${r.status ?? r.signal}`;
  if (error !== undefined) {
    if (soft) return error;
    fail(error);
  }
  process.stdout.write(`  ${name} took ${((performance.now() - t0) / 1000).toFixed(1)} s\n`);
  return undefined;
}

function fail(message) {
  process.stderr.write(`trial:kernel failed at ${message}\n`);
  process.exit(1);
}

const sizes = (bytes) => ({
  rawBytes: bytes.length,
  brotliBytes: brotliCompressSync(bytes, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: bytes.length },
  }).length,
});

step('cargo', 'cargo', ['build', '--release', '--target', 'wasm32-unknown-unknown', '--manifest-path', `${CRATE}Cargo.toml`]);
if (!existsSync(WASM)) fail(`cargo: ${WASM} is missing after the build`);

rmSync(PKG, { recursive: true, force: true });
mkdirSync(PKG, { recursive: true });
step('wasm-bindgen', 'wasm-bindgen', ['--target', 'web', '--out-dir', PKG, WASM]);
if (!existsSync(OUT_WASM)) fail(`wasm-bindgen: ${OUT_WASM} is missing`);

const wasm = readFileSync(OUT_WASM);
const size = { ...sizes(wasm), sha256: createHash('sha256').update(wasm).digest('hex') };

// The WebGPU-only measurement: the same crate without the WebGL2 backend, never served.
const why =
  step('cargo (webgpu-only)', 'cargo', [
    'build', '--release', '--target', 'wasm32-unknown-unknown', '--no-default-features',
    '--target-dir', WEBGPU_ONLY_TARGET, '--manifest-path', `${CRATE}Cargo.toml`,
  ], true)
  ?? (existsSync(WEBGPU_ONLY_WASM) ? undefined : `cargo (webgpu-only): ${WEBGPU_ONLY_WASM} is missing after the build`)
  ?? (rmSync(WEBGPU_ONLY_PKG, { recursive: true, force: true }), undefined)
  ?? step('wasm-bindgen (webgpu-only)', 'wasm-bindgen', ['--target', 'web', '--out-dir', WEBGPU_ONLY_PKG, WEBGPU_ONLY_WASM], true)
  ?? (existsSync(`${WEBGPU_ONLY_PKG}poof_kernel_bg.wasm`) ? undefined : 'wasm-bindgen (webgpu-only): poof_kernel_bg.wasm is missing');
const report = why === undefined
  ? { ...size, webgpuOnly: sizes(readFileSync(`${WEBGPU_ONLY_PKG}poof_kernel_bg.wasm`)) }
  : { ...size, webgpuOnly: 'unmeasured', webgpuOnlyReason: why };

writeFileSync(`${PKG}size.json`, `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(
  `kernel: ${report.rawBytes} bytes raw, ${report.brotliBytes} bytes brotli-11, sha256 ${report.sha256}; ` +
    `webgpu-only: ${typeof report.webgpuOnly === 'string' ? `unmeasured (${report.webgpuOnlyReason})` : `${report.webgpuOnly.rawBytes} raw, ${report.webgpuOnly.brotliBytes} brotli-11`} -> ${PKG}size.json\n`,
);
