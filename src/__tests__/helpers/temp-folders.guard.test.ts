/** Guard: a test makes its folders with `makeTempDir`, which removes them when the file finishes. */
import { expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const TESTS = path.resolve(__dirname, '..');
/** A folder made straight in the temp dir. One made inside another folder is that folder's to remove. */
const BY_HAND = /mkdtemp(Sync)?\(\s*(path\.)?join\(\s*(os\.)?tmpdir\(\)/;
/** The story tests are moving with the Story map; drop this line once they use `makeTempDir`. */
const LATER = /(^|\/)story\//;

it('no test makes a folder in the temp dir by hand', () => {
  const byHand = fs.readdirSync(TESTS, { recursive: true, encoding: 'utf8' })
    .map((file) => file.replace(/\\/g, '/'))
    .filter((file) => /\.(ts|tsx)$/.test(file) && !file.startsWith('helpers/') && !LATER.test(file))
    .filter((file) => BY_HAND.test(fs.readFileSync(path.join(TESTS, file), 'utf8')));
  expect(byHand, 'use makeTempDir from @/__tests__/helpers/temp-dirs').toEqual([]);
});
