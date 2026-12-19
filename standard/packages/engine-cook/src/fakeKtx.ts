/**
 * The stand-in for `ktx create` used by tests: a real, minimal UASTC encoder. Every 4x4 block is a UASTC
 * solid-colour block (mode 8) of that block's mean colour; the mip chain is a 2x2 box filter. The container
 * is laid out as ktx 4.4.2 writes it (header, level index, 44-byte DFD, key/value data, levels smallest
 * first), so the Basis transcoder decodes it and `readKtx2Info` reads it.
 *
 * Imports only Node builtins and `sharp`: `node src/fakeKtx.ts …` runs it without the `@pof-std/*` resolver.
 * CLI: `node fakeKtx.ts [--pof-spawn-log <file>] [--pof-delay-ms <n>] [--pof-fail] [--pof-corrupt] <ktx create args>`.
 */
import { appendFileSync, writeFileSync } from 'node:fs';
import { constants as zc, zstdCompressSync } from 'node:zlib';

export interface FakeKtxImage {
  width: number;
  height: number;
  /** Row 0 on top, 4 bytes per texel. */
  rgba: Uint8Array;
}

export interface FakeKtxOptions {
  /** 'rgb' writes alpha 255 in every block. */
  channels: 'rgb' | 'rgba';
  transfer: 'srgb' | 'linear';
  /** Supercompress each level with zstd at this level (scheme 2). */
  zstdLevel?: number;
  /** `KTXwriterScParams`; defaults to what `ktxArgs` asks the real tool for. */
  scParams?: string;
}

export const FAKE_KTX_VERSION = 'fake-1';
const WRITER = `pof engine-cook fakeKtx ${FAKE_KTX_VERSION}`;
const IDENTIFIER = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];

/** Halves each side (never below 1) with a 2x2 box filter; an odd last row or column is dropped. */
function boxHalf(src: FakeKtxImage): FakeKtxImage {
  const width = Math.max(1, Math.floor(src.width / 2));
  const height = Math.max(1, Math.floor(src.height / 2));
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const xs = [2 * x, Math.min(2 * x + 1, src.width - 1)];
      const ys = [2 * y, Math.min(2 * y + 1, src.height - 1)];
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (const sy of ys) for (const sx of xs) sum += src.rgba[(sy * src.width + sx) * 4 + c];
        rgba[(y * width + x) * 4 + c] = Math.round(sum / 4);
      }
    }
  return { width, height, rgba };
}

/** One UASTC level: a solid-colour block per 4x4 (mean of the texels inside the image). */
function encodeLevel(img: FakeKtxImage, opaque: boolean): Uint8Array {
  const bx = Math.ceil(img.width / 4);
  const by = Math.ceil(img.height / 4);
  const out = new Uint8Array(bx * by * 16);
  const dv = new DataView(out.buffer);
  for (let j = 0; j < by; j++)
    for (let i = 0; i < bx; i++) {
      const sum = [0, 0, 0, 0];
      let n = 0;
      for (let y = j * 4; y < Math.min(j * 4 + 4, img.height); y++)
        for (let x = i * 4; x < Math.min(i * 4 + 4, img.width); x++, n++)
          for (let c = 0; c < 4; c++) sum[c] += img.rgba[(y * img.width + x) * 4 + c];
      const [r, g, b, a] = sum.map((s) => Math.round(s / n));
      // Bits 0..4 mode code 0x17, then r, g, b, a at 5, 13, 21, 29 (lsb first); the ETC hint bits stay zero.
      const bits = 0x17n | (BigInt(r) << 5n) | (BigInt(g) << 13n) | (BigInt(b) << 21n) | (BigInt(opaque ? 255 : a) << 29n);
      dv.setBigUint64((j * bx + i) * 16, bits, true);
    }
  return out;
}

function dataFormatDescriptor(o: FakeKtxOptions, translucent: boolean): Uint8Array {
  const d = new Uint8Array(44);
  const dv = new DataView(d.buffer);
  dv.setUint32(0, 44, true); // total size
  dv.setUint32(4, 0, true); // vendor Khronos, descriptor type basic format
  dv.setUint16(8, 2, true); // version 1.3
  dv.setUint16(10, 40, true); // block size
  d[12] = 166; // colour model UASTC
  d[13] = 1; // primaries BT709
  d[14] = o.transfer === 'srgb' ? 2 : 1;
  d[15] = 0; // flags: straight alpha
  d.set([3, 3, 0, 0], 16); // texel block 4x4x1x1, stored minus one
  d[20] = 16; // bytes plane 0
  // sample 0 at 28: bit offset 0, bit length 128 (stored minus one), channel type UASTC_RGB 0 / UASTC_RGBA 3.
  // Like ktx 4.4.2, RGBA only when an rgba image has a texel with alpha below 255; an opaque rgba image is UASTC_RGB.
  dv.setUint16(28, 0, true);
  d[30] = 127;
  d[31] = translucent ? 3 : 0;
  dv.setUint32(36, 0, true); // lower
  dv.setUint32(40, 0xffffffff, true); // upper
  return d;
}

function keyValueData(o: FakeKtxOptions): Uint8Array {
  const sc = o.scParams ?? `--uastc-quality 2 --threads 1${o.zstdLevel === undefined ? '' : ` --zstd ${o.zstdLevel}`}`;
  const parts: number[] = [];
  for (const [k, v] of [
    ['KTXwriter', WRITER],
    ['KTXwriterScParams', sc],
  ]) {
    const kv = new TextEncoder().encode(`${k}\0${v}\0`);
    parts.push(kv.length & 255, (kv.length >> 8) & 255, (kv.length >> 16) & 255, kv.length >>> 24, ...kv);
    while (parts.length % 4 !== 0) parts.push(0);
  }
  return Uint8Array.from(parts);
}

export function encodeFakeKtx2(image: FakeKtxImage, o: FakeKtxOptions): Uint8Array {
  const chain: FakeKtxImage[] = [image];
  while (chain[chain.length - 1].width > 1 || chain[chain.length - 1].height > 1) chain.push(boxHalf(chain[chain.length - 1]));
  const raw = chain.map((img) => encodeLevel(img, o.channels === 'rgb'));
  const level = o.zstdLevel;
  const zstd = level !== undefined;
  const stored = zstd ? raw.map((l) => new Uint8Array(zstdCompressSync(l, { params: { [zc.ZSTD_c_compressionLevel]: level } }))) : raw;
  const translucent = o.channels === 'rgba' && image.rgba.some((v, i) => (i & 3) === 3 && v !== 255);
  const dfd = dataFormatDescriptor(o, translucent);
  const kvd = keyValueData(o);
  const levelCount = chain.length;
  const dfdAt = 80 + levelCount * 24;
  const kvdAt = dfdAt + dfd.length;
  let at = kvdAt + kvd.length;
  if (!zstd) at = Math.ceil(at / 16) * 16; // level alignment: lcm(16-byte block, 4)
  const offsets: number[] = new Array(levelCount);
  for (let l = levelCount - 1; l >= 0; l--) {
    offsets[l] = at;
    at += stored[l].length;
  }
  const out = new Uint8Array(at);
  const dv = new DataView(out.buffer);
  out.set(IDENTIFIER, 0);
  const words = [0, 1, image.width, image.height, 0, 0, 1, levelCount, zstd ? 2 : 0, dfdAt, dfd.length, kvdAt, kvd.length];
  words.forEach((w, i) => dv.setUint32(12 + i * 4, w, true));
  // supercompression global data offset and length stay 0 (bytes 64..79)
  for (let l = 0; l < levelCount; l++) {
    dv.setBigUint64(80 + l * 24, BigInt(offsets[l]), true);
    dv.setBigUint64(88 + l * 24, BigInt(stored[l].length), true);
    dv.setBigUint64(96 + l * 24, BigInt(raw[l].length), true);
    out.set(stored[l], offsets[l]);
  }
  out.set(dfd, dfdAt);
  out.set(kvd, kvdAt);
  return out;
}

/* ------------------------------------------------------------------------------------------------ CLI */

async function main(argv: string[]): Promise<number> {
  const startedAt = performance.timeOrigin;
  let spawnLog: string | undefined;
  let delayMs = 0;
  let fail = false;
  let corrupt = false;
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--pof-spawn-log') spawnLog = argv[++i];
    else if (a === '--pof-delay-ms') delayMs = Number(argv[++i]);
    else if (a === '--pof-fail') fail = true;
    else if (a === '--pof-corrupt') corrupt = true;
    else rest.push(a);
  }
  const finish = (code: number): number => {
    if (spawnLog !== undefined) appendFileSync(spawnLog, `${startedAt} ${performance.timeOrigin + performance.now()} ${code}\n`);
    return code;
  };
  if (rest.includes('--version')) {
    process.stdout.write(`ktx version: ${FAKE_KTX_VERSION}\n`);
    return 0;
  }
  if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
  if (fail) {
    process.stderr.write('fakeKtx: failing as asked\n');
    return finish(1);
  }
  try {
    return finish(await create(rest, corrupt));
  } catch (err) {
    process.stderr.write(`fakeKtx: ${err instanceof Error ? err.message : String(err)}\n`);
    return finish(1);
  }
}

async function create(rest: string[], corrupt: boolean): Promise<number> {
  if (rest[0] !== 'create') {
    process.stderr.write(`fakeKtx: unknown command ${rest[0]}\n`);
    return 2;
  }
  const flags = new Map<string, string>();
  const positional: string[] = [];
  const valued = new Set(['--format', '--assign-tf', '--encode', '--uastc-quality', '--zstd', '--threads']);
  for (let i = 1; i < rest.length; i++) {
    if (valued.has(rest[i])) flags.set(rest[i], rest[++i]);
    else if (rest[i] === '--generate-mipmap') flags.set(rest[i], '');
    else if (rest[i].startsWith('--')) {
      process.stderr.write(`fakeKtx: unknown flag ${rest[i]}\n`);
      return 2;
    } else positional.push(rest[i]);
  }
  const format = flags.get('--format') ?? '';
  const transfer = flags.get('--assign-tf');
  if (!/^R8G8B8(A8)?_(SRGB|UNORM)$/.test(format) || (transfer !== 'srgb' && transfer !== 'linear') || flags.get('--encode') !== 'uastc' || !flags.has('--generate-mipmap') || positional.length !== 2) {
    process.stderr.write(`fakeKtx: unsupported arguments ${rest.join(' ')}\n`);
    return 2;
  }
  const channels = format.startsWith('R8G8B8A8') ? 'rgba' : 'rgb';
  const { default: sharp } = await import('sharp');
  const meta = await sharp(positional[0]).metadata();
  if (meta.channels !== (channels === 'rgba' ? 4 : 3)) {
    process.stderr.write(`fakeKtx: input has ${meta.channels} channels, the format needs ${channels.length}\n`);
    return 1;
  }
  const { data, info } = await sharp(positional[0]).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const zstd = flags.get('--zstd');
  const scParams = `--uastc-quality ${flags.get('--uastc-quality') ?? 2} --threads ${flags.get('--threads') ?? 1}${zstd === undefined ? '' : ` --zstd ${zstd}`}`;
  const bytes = corrupt
    ? new TextEncoder().encode('this is not a KTX2 file')
    : encodeFakeKtx2(
        { width: info.width, height: info.height, rgba: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) },
        { channels, transfer, zstdLevel: zstd === undefined ? undefined : Number(zstd), scParams },
      );
  writeFileSync(positional[1], bytes);
  return 0;
}

if (import.meta.main) {
  void main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
