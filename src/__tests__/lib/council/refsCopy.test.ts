import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { copyRefsInto } from '@/lib/council/seats/claude';
import { REFS_DIR, listOutputFiles } from '@/lib/council/seats/common';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const made: string[] = [];
afterEach(() => { for (const d of made.splice(0)) fs.rmSync(d, { recursive: true, force: true }); });
const tmp = (): string => { const d = makeTempDir('refs-'); made.push(d); return d; };

describe('claude spike seat reference copies', () => {
  it('copies refs into _refs/, names them in the prompt note, and never lists them as outputs', () => {
    const root = tmp();
    const kit = path.join(root, 'kit'); fs.mkdirSync(kit);
    const ref = path.join(kit, 'sprite.png'); fs.writeFileSync(ref, 'png');
    const seatDir = path.join(root, 'run', 's1'); fs.mkdirSync(seatDir, { recursive: true });
    fs.writeFileSync(path.join(seatDir, 'index.html'), '<p>x</p>');
    const note = copyRefsInto([ref], seatDir);
    expect(fs.readFileSync(path.join(seatDir, REFS_DIR, 'sprite.png'), 'utf8')).toBe('png');
    expect(note).toContain(`${REFS_DIR}/sprite.png`);
    expect(listOutputFiles(seatDir, path.join(root, 'run'), 'index.html')).toEqual(['s1/index.html']);
  });
  it('two images with one name (every council image is image.png) are two copies, each named in the note', () => {
    const root = tmp();
    const refs = ['s1', 's2'].map((seat) => {
      fs.mkdirSync(path.join(root, 'r1', seat), { recursive: true });
      const p = path.join(root, 'r1', seat, 'image.png');
      fs.writeFileSync(p, `picture of ${seat}`);
      return p;
    });
    const seatDir = path.join(root, 'run', 's1'); fs.mkdirSync(seatDir, { recursive: true });
    const note = copyRefsInto(refs, seatDir);
    const copies = fs.readdirSync(path.join(seatDir, REFS_DIR)).sort();
    expect(copies.map((f) => fs.readFileSync(path.join(seatDir, REFS_DIR, f), 'utf8')).sort()).toEqual(['picture of s1', 'picture of s2']);
    for (const f of copies) expect(note).toContain(`${REFS_DIR}/${f}`);
  });
  it('a page with more files than are listed still has its entry, first', () => {
    const seatDir = path.join(tmp(), 's1');
    fs.mkdirSync(path.join(seatDir, 'assets'), { recursive: true });
    for (let i = 0; i < 230; i++) fs.writeFileSync(path.join(seatDir, 'assets', `${i}.png`), '');
    fs.writeFileSync(path.join(seatDir, 'index.html'), '');
    const files = listOutputFiles(seatDir, path.dirname(seatDir), 'index.html');
    expect([files[0], files.length, new Set(files).size]).toEqual(['s1/index.html', 200, 200]);
  });
  it('adds nothing when there are no refs', () => {
    expect(copyRefsInto([], tmp())).toBe('');
  });
});
