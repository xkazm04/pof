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

const ROOTS = ['src/components/floor', 'src/components/story', 'src/components/bridge-doctor', 'src/components/studio-3d', 'src/components/experiment-lab'];
/** The two chips the lab header shows on every page; the rest of `layout-lab` still has native hints. */
const CHIPS = ['src/components/layout-lab/ActivityChip.tsx', 'src/components/layout-lab/LabBridgeStrip.tsx'];

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const path = `${dir}/${e.name}`;
  return e.isDirectory() ? files(path) : e.name.endsWith('.tsx') ? [path] : [];
});

/** Every `title` attribute on an HTML element; a component's own `title` prop is not one, but the lab's `Button` passes it on. */
function nativeTitles(path: string, text: string): string[] {
  const out: string[] = [];
  const visit = (n: ts.Node): void => {
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && /^([a-z]|Button$)/.test(n.tagName.getText())
      && n.attributes.properties.some((p) => ts.isJsxAttribute(p) && p.name.getText() === 'title')) out.push(`${path}: ${n.tagName.getText()}`);
    ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return out;
}

describe('hints on the Floor Plan, the story map, the 3D studio, Bridge Doctor and the lab header', () => {
  it('tells an element from a component', () => {
    expect(nativeTitles('a.tsx', '<><button title="x" /><Section title="y" /><Button title="z" /></>')).toEqual(['a.tsx: button', 'a.tsx: Button']);
  });

  it('uses no native title attribute', () => {
    const all = [...ROOTS.flatMap(files), ...CHIPS];
    expect(all.length).toBeGreaterThan(150);
    expect(all.flatMap((f) => nativeTitles(f, readFileSync(join(process.cwd(), f), 'utf8'))).filter((x) => !(x in ALLOWED))).toEqual([]);
  });
});
