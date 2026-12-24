/**
 * The browser's own `title=` hint never shows for the keyboard or by touch. The Floor Plan uses the shared Tooltip on a
 * control, `Noted` on text nobody can focus, and `data-hint` inside a room. This counts the native ones so they do not
 * come back.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/** `file: tag` of a native title that must stay, with the reason. An iframe needs one: it is the frame's accessible name. */
const ALLOWED: Record<string, string> = {};

const ROOTS = ['src/components', 'src/app'];

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const path = `${dir}/${e.name}`;
  return e.isDirectory() ? files(path) : e.name.endsWith('.tsx') ? [path] : [];
});

/** An object literal with a `title` key, written inline or held in a const of the same file. */
function carriesTitle(e: ts.Expression, consts: ReadonlyMap<string, ts.Expression>): boolean {
  const x = ts.isIdentifier(e) ? consts.get(e.text) : e;
  return !!x && ts.isObjectLiteralExpression(x) && x.properties.some((p) => p.name?.getText() === 'title');
}

/**
 * Every `title` attribute on an HTML element, written or spread onto it; a component's own `title` prop is not one, but
 * the lab's `Button` passes it on. A spread of props that come from another file is not seen.
 */
function nativeTitles(path: string, text: string): string[] {
  const out: string[] = [];
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const consts = new Map<string, ts.Expression>();
  const collect = (n: ts.Node): void => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) consts.set(n.name.text, n.initializer);
    ts.forEachChild(n, collect);
  };
  collect(source);
  const visit = (n: ts.Node): void => {
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && /^([a-z]|Button$)/.test(n.tagName.getText())
      && n.attributes.properties.some((p) => (ts.isJsxAttribute(p) ? p.name.getText() === 'title' : carriesTitle(p.expression, consts)))) out.push(`${path}: ${n.tagName.getText()}`);
    ts.forEachChild(n, visit);
  };
  visit(source);
  return out;
}

describe('hints on the Floor Plan, the story map, the 3D studio, Bridge Doctor the lab, /status and the shared parts', () => {
  it('tells an element from a component', () => {
    expect(nativeTitles('a.tsx', '<><button title="x" /><Section title="y" /><Button title="z" /></>')).toEqual(['a.tsx: button', 'a.tsx: Button']);
    expect(nativeTitles('a.tsx', 'const d = { title: t }; const x = <><i {...d} /><b {...{ title: t }} /><u {...rest} /><Section {...d} /></>;')).toEqual(['a.tsx: i', 'a.tsx: b']);
  });

  it('uses no native title attribute', () => {
    const all = ROOTS.flatMap(files);
    expect(all.length).toBeGreaterThan(150);
    expect(all.flatMap((f) => nativeTitles(f, readFileSync(join(process.cwd(), f), 'utf8'))).filter((x) => !(x in ALLOWED))).toEqual([]);
  });
});
