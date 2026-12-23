import { describe, expect, it } from 'vitest';
import { editorialTellsCheck } from '../src/index.ts';

const run = (...text: string[]) => editorialTellsCheck.run({ text: text.map((t, i) => ({ id: `l${i}`, text: t })) });

describe('editorial-tells reads the text it is given', () => {
  it('fails a subject whose entries are all blank: nothing was read', () => {
    expect(run('', '  \n')).toMatchObject({ status: 'fail', findings: [{ message: expect.stringMatching(/^no text to check/) }] });
    expect(run('', 'Two crates, one key.')).toEqual({ status: 'pass', findings: [] });
  });
});
