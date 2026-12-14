import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

// Unlike the feature checks, deletion must hold across the entire product,
// including other rooms, dormant modules and tests. A zero-import old file
// still fails. Non-code (e.g. the stable game-home-* DOM hooks) is unrelated.
export function reachability(project, fail) {
  const src = join(project, 'src');
  const files = existsSync(src)
    ? readdirSync(src, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile())
    : [];
  const sources = files.filter((entry) => /\.[cm]?[jt]sx?$/.test(entry.name));
  for (const entry of sources) {
    const path = join(entry.parentPath, entry.name);
    const file = relative(project, path).replaceAll('\\', '/');
    if (/gamehome/i.test(file)) fail('reachability', 'retired file ' + file);
    const text = readFileSync(path, 'utf8');
    // Parse candidate hits to distinguish an actual symbol or import from comments.
    if (!/gamehome/i.test(text)) continue;
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
    function reference(node) {
      if ((ts.isIdentifier(node) || ts.isStringLiteralLike(node)) && /gamehome/i.test(node.text)) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
        fail('reachability', 'retired reference ' + file + ':' + (line + 1));
      }
      ts.forEachChild(node, reference);
    }
    reference(source);
  }
  return { walked: files.length, checked: sources.length };
}
