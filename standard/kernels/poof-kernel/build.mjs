#!/usr/bin/env node
/**
 * Builds the kernel for the browser: `cargo build --release --target wasm32-unknown-unknown`, then
 * `wasm-bindgen --target web` into `pkg/`, then `pkg/size.json` = `{ rawBytes, brotliBytes }` of the `.wasm`
 * (Brotli quality 11 through node:zlib). One artifact serves WebGPU and WebGL2 (see Cargo.toml). Works from any
 * current directory; exits non-zero with the failing step named. Run it as `npm run trial:kernel`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants } from 'node:zlib';

const CRATE = fileURLToPath(new URL('.', import.meta.url));
const PKG = fileURLToPath(new URL('./pkg/', import.meta.url));
const WASM = fileURLToPath(new URL('./target/wasm32-unknown-unknown/release/poof_kernel.wasm', import.meta.url));
const OUT_WASM = `${PKG}poof_kernel_bg.wasm`;

function step(name, cmd, args) {
  const t0 = performance.now();
  process.stdout.write(`> ${name}: ${cmd} ${args.join(' ')}\n`);
  const r = spawnSync(cmd, args, { cwd: CRATE, stdio: 'inherit' });
  if (r.error) {
    const missing = r.error.code === 'ENOENT' ? ` (${cmd} is not on PATH)` : '';
    fail(`${name}: could not run ${cmd}${missing}: ${r.error.message}`);
  }
  if (r.status !== 0) fail(`${name}: ${cmd} exited with ${r.status ?? r.signal}`);
  process.stdout.write(`  ${name} took ${((performance.now() - t0) / 1000).toFixed(1)} s\n`);
}

function fail(message) {
  process.stderr.write(`trial:kernel failed at ${message}\n`);
  process.exit(1);
}

step('cargo', 'cargo', ['build', '--release', '--target', 'wasm32-unknown-unknown', '--manifest-path', `${CRATE}Cargo.toml`]);
if (!existsSync(WASM)) fail(`cargo: ${WASM} is missing after the build`);

rmSync(PKG, { recursive: true, force: true });
mkdirSync(PKG, { recursive: true });
step('wasm-bindgen', 'wasm-bindgen', ['--target', 'web', '--out-dir', PKG, WASM]);
if (!existsSync(OUT_WASM)) fail(`wasm-bindgen: ${OUT_WASM} is missing`);

const wasm = readFileSync(OUT_WASM);
const brotli = brotliCompressSync(wasm, {
  params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: wasm.length },
});
const size = { rawBytes: wasm.length, brotliBytes: brotli.length };
writeFileSync(`${PKG}size.json`, `${JSON.stringify(size, null, 2)}\n`);
process.stdout.write(`kernel: ${size.rawBytes} bytes raw, ${size.brotliBytes} bytes brotli-11 -> ${PKG}size.json\n`);
