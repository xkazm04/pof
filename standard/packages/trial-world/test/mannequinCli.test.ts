/**
 * The mannequin's commands (Task 11): `costume-install` validates painted artwork and installs it as a versioned costume
 * (the PNG's bytes as given, its JSON with its sha256 and the committed template's); artwork that fails the validator is
 * refused with its problems and nothing is written. `validate-costume` answers pass (0) or the problems (1).
 */
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodePng, templateImages } from '@pof-std/engine-cook';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCli } from '../src/main.ts';
import { MANNEQUIN_DIR, mannequinPaintAsset, placeholderCostume, sha256Hex, templatePixelsSha256 } from '../src/mannequinTemplate.ts';

const captured = (): { out: string[]; err: string[]; io: { log(s: string): void; error(s: string): void } } => {
  const out: string[] = [], err: string[] = [];
  return { out, err, io: { log: (s) => out.push(s), error: (s) => err.push(s) } };
};

describe('the costume commands', () => {
  let tmp: string;
  let good: string;
  let bad: string;
  beforeAll(async () => {
    tmp = await mkdtemp(join(tmpdir(), 'pof-costume-'));
    good = join(tmp, 'art.png');
    bad = join(tmp, 'islands-template.png');
    await writeFile(good, await encodePng(placeholderCostume()));
    await writeFile(bad, await encodePng(templateImages(mannequinPaintAsset()).images['template-islands']));
  });
  afterAll(async () => {
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  it('installs artwork that passes as <id>.png with its metadata', async () => {
    const c = captured();
    const code = await runCli(['costume-install', '--asset', 'mannequin', '--art', good, '--id', 'miller-blue', '--generated-by', 'an image model', '--prompt', 'a blue smock', '--date', '2026-12-21', '--out', tmp], c.io);
    expect(c.err).toEqual([]);
    expect(code).toBe(0);
    const png = new Uint8Array(readFileSync(join(tmp, 'miller-blue.png')));
    expect(Buffer.compare(Buffer.from(png), readFileSync(good))).toBe(0);
    expect(JSON.parse(readFileSync(join(tmp, 'miller-blue.json'), 'utf8'))).toEqual({
      id: 'miller-blue', sha256: sha256Hex(png), generatedBy: 'an image model', prompt: 'a blue smock',
      templateSha256: await templatePixelsSha256(MANNEQUIN_DIR), date: '2026-12-21',
    });
  });

  it('refuses artwork that fails the validator, writing nothing, and a costume id that is not a slug', async () => {
    const c = captured();
    expect(await runCli(['costume-install', '--asset', 'mannequin', '--art', bad, '--id', 'blank', '--generated-by', 'x', '--prompt', 'x', '--out', tmp], c.io)).toBe(1);
    expect(c.err.some((e) => e.startsWith('unpainted: island '))).toBe(true);
    expect(existsSync(join(tmp, 'blank.png')) || existsSync(join(tmp, 'blank.json'))).toBe(false);
    const d = captured();
    expect(await runCli(['costume-install', '--asset', 'mannequin', '--art', good, '--id', 'Not A Slug', '--generated-by', 'x', '--prompt', 'x', '--out', tmp], d.io)).toBe(2);
  });

  it('validate-costume answers pass or the problems', async () => {
    const c = captured();
    expect(await runCli(['validate-costume', '--asset', 'mannequin', '--art', good], c.io)).toBe(0);
    expect(c.out).toContain('pass');
    expect(c.out.some((l) => /^measured: ground share 100.0 %/.test(l))).toBe(true);
    expect(c.out.some((l) => /^measured: worst marks /.test(l))).toBe(true);
    const d = captured();
    expect(await runCli(['validate-costume', '--asset', 'mannequin', '--art', bad], d.io)).toBe(1);
    expect(d.err.filter((e) => e.startsWith('unpainted: ')).length).toBe(mannequinPaintAsset().islands.length);
    expect(await runCli(['validate-costume', '--asset', 'other', '--art', good], captured().io)).toBe(2);
  });

  it('refuses bytes that are not a PNG, and undecodable ones, by name, in every command', async () => {
    const sharp = (await import('sharp')).default;
    const jpeg = join(tmp, 'art.jpg.png');
    await writeFile(jpeg, await sharp({ create: { width: 1024, height: 1024, channels: 3, background: { r: 200, g: 180, b: 150 } } }).jpeg().toBuffer());
    const junk = join(tmp, 'junk.png');
    await writeFile(junk, new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9, 9, 9]));
    for (const art of [jpeg, junk]) {
      for (const args of [['validate-costume', '--asset', 'mannequin', '--art', art], ['costume-install', '--asset', 'mannequin', '--art', art, '--id', 'x-1', '--generated-by', 'x', '--prompt', 'x', '--out', tmp], ['turnaround', '--asset', 'mannequin', '--art', art, '--out', join(tmp, 't.png')]]) {
        const c = captured();
        expect(await runCli(args, c.io), args[0]).toBe(1);
        expect(c.err.join(' '), args[0]).toMatch(/not a PNG|cannot decode/);
      }
    }
    expect(existsSync(join(tmp, 'x-1.png'))).toBe(false);
  });

  it('refuses to overwrite an installed costume unless --replace is given, and never replaces the placeholder', async () => {
    const run = (extra: string[], id = 'twice'): Promise<number> => runCli(['costume-install', '--asset', 'mannequin', '--art', good, '--id', id, '--generated-by', 'x', '--prompt', 'x', '--out', tmp, ...extra], captured().io);
    expect(await run([])).toBe(0);
    const c = captured();
    expect(await runCli(['costume-install', '--asset', 'mannequin', '--art', good, '--id', 'twice', '--generated-by', 'x', '--prompt', 'x', '--out', tmp], c.io)).toBe(1);
    expect(c.err.join(' ')).toMatch(/already installed.*--replace/);
    expect(await run(['--replace', 'yes'])).toBe(0);
    expect(await run(['--replace', 'yes'], 'placeholder')).toBe(1);
    expect(existsSync(join(tmp, 'placeholder.png'))).toBe(false);
  });
});
