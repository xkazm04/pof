/**
 * /status always sits on the light Blueprint floor, where `--lab-warn` as 14px text is 2.9:1 (`--lab-ok`
 * 3.9:1, `--lab-bad` 4.5:1). Those three are for borders and fills; text takes the `--on-floor-*` ink.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(process.cwd(), 'src/components/status');
/** A text colour that names a status fill directly: `color: 'var(--lab-warn)'`, or through a ternary. */
const BARE = /(?<![\w-])color:[^,;}\n]*'var\(--lab-(ok|warn|bad)\)'/;

describe('/status text inks', () => {
  it('no text is painted in a status fill colour', () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith('.tsx'));
    expect(files.length).toBeGreaterThan(10);
    const bare = files.flatMap((f) => readFileSync(join(DIR, f), 'utf8').split('\n').flatMap((l, i) => (BARE.test(l) ? [`${f}:${i + 1}`] : [])));
    expect(bare).toEqual([]);
  });
});
