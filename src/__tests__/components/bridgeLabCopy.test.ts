/** The words shown by Bridge Doctor and the experiment lab hold no em dash (house copy rule). */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import ts from 'typescript';

const FILES = ['src/components/bridge-doctor', 'src/components/experiment-lab', 'src/lib/bridge-doctor'].flatMap((dir) =>
  fs.readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f)).map((f) => path.join(dir, f)));

/** Text a reader can see: string literals, template parts and JSX text. Comments are not nodes. */
function shownText(file: string): string[] {
  const out: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isStringLiteralLike(n) || ts.isJsxText(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) out.push(n.text);
    ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  return out;
}

describe('bridge and experiment copy', () => {
  it('has no em dash', () => {
    expect(FILES.length).toBeGreaterThan(10);
    expect(FILES.flatMap((f) => shownText(f).filter((t) => t.includes('\u2014')).map((t) => `${path.basename(f)}: ${t.trim()}`))).toEqual([]);
  });
});
