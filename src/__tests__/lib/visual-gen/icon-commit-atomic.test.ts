// @vitest-environment node
/** Replacing an icon may fail. The icon that was there must survive that. */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { commitLibraryIcon } from '@/lib/visual-gen/icon-library';

const NAME = 'items__sword__icon_2d_art.png';
const ORIGIN = { kind: 'contact-sheet', sheetUrl: '/s.png', cellIndex: 0 } as const;
let dir = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pof-icon-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('commitLibraryIcon over an existing icon', () => {
  it.each([
    ['a write that fails half way', async (p: string) => { writeFileSync(p, 'par'); throw new Error('ENOSPC'); }, /ENOSPC/],
    ['a write that leaves an empty file', async (p: string) => { writeFileSync(p, ''); }, /empty/],
  ] as const)('%s keeps the old icon and leaves nothing behind', async (_name, write, reason) => {
    writeFileSync(join(dir, NAME), 'the old icon');
    await expect(commitLibraryIcon(dir, NAME, write, ORIGIN)).rejects.toThrow(reason);
    expect(readFileSync(join(dir, NAME), 'utf8')).toBe('the old icon');
    expect(readdirSync(dir)).toEqual([NAME]);
  });

  it('hands the writer a path with the icon extension, which picks the image format', async () => {
    let seen = '';
    await commitLibraryIcon(dir, NAME, async (p) => { seen = p; writeFileSync(p, 'new'); }, ORIGIN);
    expect(extname(seen)).toBe('.png');
    expect(readFileSync(join(dir, NAME), 'utf8')).toBe('new');
    expect(readdirSync(dir).sort()).toEqual([NAME, `${NAME}.prov.json`]);
  });
});
