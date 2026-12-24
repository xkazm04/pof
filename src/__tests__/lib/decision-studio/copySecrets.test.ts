/** A copy into the Studio's area is served to the page: names that hold secrets never go there. */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { copyInto } from '@/lib/decision-studio/fileArea';

function game(): { root: string; out: string } {
  const root = fs.realpathSync(makeTempDir('pof-secrets-'));
  for (const file of ['art/a.png', 'art/.env', 'art/.ssh/id_rsa', 'art/server.pem', '.env']) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), 'x');
  }
  return { root, out: makeTempDir('pof-secrets-out-') };
}

describe('copyInto and secrets', () => {
  it('refuses a secret file asked for by itself, naming it, and copies nothing', () => {
    const { root, out } = game();
    for (const file of ['.env', 'art/server.pem', 'art/.ssh/id_rsa', 'art/.ssh']) {
      const r = copyInto([path.join(root, 'art/a.png'), path.join(root, file)], out, [root]);
      expect(!r.ok && r.error, file).toContain(path.join(root, file));
      expect(fs.readdirSync(out)).toEqual([]);
    }
  });

  it('leaves them out of a folder copy and says which', () => {
    const { root, out } = game();
    const r = copyInto([path.join(root, 'art')], out, [root]);
    expect(r).toMatchObject({ ok: true, data: ['a.png'] });
    expect(r.skipped?.sort()).toEqual(['.env', '.ssh/', 'server.pem']);
    expect(fs.readdirSync(out)).toEqual(['a.png']);
  });

  it.runIf(process.platform === 'win32')('refuses a stream name of a secret file', () => {
    const { root, out } = game();
    expect(copyInto([`${path.join(root, '.env')}::$DATA`], out, [root]).ok).toBe(false);
    expect(fs.readdirSync(out)).toEqual([]);
  });
});
