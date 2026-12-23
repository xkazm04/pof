/** A pipeline's text sends a person to source files: the law and the notes of a step, and the comments beside them. Each one has to be there. */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const DIR = 'src/lib/catalog/pipelines';
/** Lives in the Unreal project, not here: a static check looks for the character's row in it. */
const ELSEWHERE = ['seed_characters.ts'];
const files = (dir: string) => readdirSync(dir, { recursive: true, encoding: 'utf8' }).map((f) => `/${dir}/${f.replace(/\\/g, '/')}`);

describe('files that the catalog pipelines name', () => {
  it('exist', () => {
    const repo = [...files('src'), ...files('scripts'), '/vitest.global-setup.ts'].join('\n') + '\n';
    const gone: string[] = [];
    for (const f of readdirSync(DIR).filter((x) => x.endsWith('.ts'))) {
      for (const [name] of readFileSync(`${DIR}/${f}`, 'utf8').matchAll(/[\w@][\w./-]*\.tsx?\b/g)) {
        if (!ELSEWHERE.includes(name) && !repo.includes(`/${name.replace(/^(?:\.\.?\/)+/, '')}\n`)) gone.push(`${f}: ${name}`);
      }
    }
    expect([...new Set(gone)]).toEqual([]);
  });
});
