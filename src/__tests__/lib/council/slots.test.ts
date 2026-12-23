/** The machine-wide council seats: a slot another process is just taking is not free, a dead one is. */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { acquireSlot, SLOT_WRITE_MS } from '@/lib/council/slots';

describe('acquireSlot', () => {
  it('leaves a slot alone whose owner has created the file and not written its id yet', async () => {
    const dir = makeTempDir('pof-slots-');
    const file = path.join(dir, 'slot-0');
    fs.writeFileSync(file, '');
    const stop = new AbortController();
    const took = acquireSlot(stop.signal, { dir, slots: 1 }).then(() => 'took it', () => 'waited');
    stop.abort();
    expect(await took).toBe('waited');
    expect(fs.readFileSync(file, 'utf8')).toBe('');
  });

  it('takes over an empty slot whose owner died before it wrote its id', async () => {
    const dir = makeTempDir('pof-slots-');
    const file = path.join(dir, 'slot-0');
    fs.writeFileSync(file, '');
    const old = new Date(Date.now() - SLOT_WRITE_MS - 1000);
    fs.utimesSync(file, old, old);
    const release = await acquireSlot(new AbortController().signal, { dir, slots: 1 });
    expect(fs.readFileSync(file, 'utf8')).toBe(String(process.pid));
    release();
    expect(fs.existsSync(file)).toBe(false);
  });
});
