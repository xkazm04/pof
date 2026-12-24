// @vitest-environment node
/** The showcase builders find the repo and the showcase folder themselves; none of them names one person's disk. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const DIR = path.resolve('scripts/showcase-build');
/** film/v2 and film/v3 are the released films' own sources, run from the video repository they are copies of. */
const scripts = (fs.readdirSync(DIR, { recursive: true }) as string[]).map((f) => f.replace(/\\/g, '/'))
  .filter((f) => /\.(mjs|cjs|js)$/.test(f) && !/^film\/v\d\//.test(f));

async function freePort(): Promise<number> {
  const s = http.createServer();
  await new Promise<void>((r) => { s.listen(0, '127.0.0.1', r); });
  const { port } = s.address() as AddressInfo;
  await new Promise((r) => { s.close(r); });
  return port;
}

describe('showcase folders', () => {
  it('no builder or kit tool names a folder in a user profile', () => {
    expect(scripts.length).toBeGreaterThan(15);
    expect(scripts.filter((f) => /[A-Za-z]:[\\/]+Users[\\/]/i.test(fs.readFileSync(path.join(DIR, f), 'utf8')))).toEqual([]);
  });

  it('serve.mjs serves the folder POOF_SHOWCASE_ROOT names', async () => {
    const root = makeTempDir('poof showcase ');
    fs.mkdirSync(path.join(root, 'report'));
    fs.writeFileSync(path.join(root, 'report', 'index.html'), 'this one');
    const port = await freePort();
    const child = spawn(process.execPath, [path.join(DIR, 'serve.mjs'), '--port', String(port)], { env: { ...process.env, POOF_SHOWCASE_ROOT: root } });
    try {
      await new Promise<void>((resolve, reject) => { child.stdout.once('data', () => resolve()); child.once('close', () => reject(new Error('serve.mjs stopped'))); });
      expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe('this one');
    } finally {
      child.removeAllListeners('close');
      const gone = new Promise((r) => { child.once('close', r); });
      child.kill();
      await gone;
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
