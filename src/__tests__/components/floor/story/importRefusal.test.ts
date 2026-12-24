/** The words of a refused story file, read from the refusals the importer really gives. */
import { describe, expect, it } from 'vitest';
import { readRefusal } from '@/components/floor/story/file/importRefusal';
import { generateStoryGraph } from '@/lib/story/fixtures';
import { importStoryGraph } from '@/lib/story/importer';

const good = () => JSON.stringify(generateStoryGraph({ nodes: 12, project: 'ember', graphId: 's1' }));

describe('the words of a refusal', () => {
  const refusal = (change: (g: Record<string, unknown>) => void) => {
    const g = JSON.parse(good());
    change(g);
    const read = importStoryGraph(g);
    if (read.ok) throw new Error('the importer took it');
    return readRefusal(read.error);
  };

  it('variables that cannot be read are said first', () => {
    const r = refusal((g) => { g.variables = [{ name: 'trust' }]; });
    expect(r.headline).toBe('The variables of this story cannot be read, so nothing was imported.');
    expect(r.reasons.length).toBeGreaterThan(0);
    expect(r.reasons.every((x) => x.startsWith('variables[0]'))).toBe(true);
  });

  it('a long list says how many more there are', () => {
    const r = refusal((g) => { g.nodes = Array.from({ length: 20 }, () => ({})); });
    expect(r.reasons).toHaveLength(13);
    expect(r.reasons[12]).toMatch(/^and \d+ more$/);
  });

  it('a changed file and an older revision are the file’s fault; a busy server is not', () => {
    expect(readRefusal('declared contentHash sha256:a does not match the content (sha256:b)')).toMatchObject({ retry: false, headline: expect.stringContaining('changed after it was exported') });
    const older = readRefusal('revision 1 is older than the stored revision 3; revision is monotonic');
    expect(older).toMatchObject({ retry: false, reasons: ['revision 1 is older than the stored revision 3; revision is monotonic'] });
    expect(readRefusal('Request failed (HTTP 502)')).toEqual({ headline: 'Could not import the story: Request failed (HTTP 502)', reasons: [], retry: true });
  });
});
