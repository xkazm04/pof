/**
 * The package's own source, rebuilt so that every arithmetic step is rounded to float32, the precision a fragment
 * shader computes in. It is the same code, not a second implementation: each `.ts` file under `src/` is transpiled
 * with one rewrite, and the result is loaded beside the normal build.
 *
 * The rewrite wraps in `Math.fround` every `+`, `-`, `*` and `/`, every numeric literal, and every call of
 * `Math.sqrt`, `Math.exp`, `Math.pow` and `Math.log`. Rounding a double result of two float32 operands gives the
 * correctly rounded float32 result for the four operations and the square root, so this is float32 arithmetic step
 * by step. `min`, `max`, `abs` and `floor` of float32 values are already float32.
 *
 * What the source must keep to for this to hold (the float32 test fails loudly otherwise): no `+=` style compound
 * assignment on shading values, no `**`, and no string built with `+` in the arithmetic modules.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as contracts from '@pof-std/contracts';
import ts from 'typescript';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const ARITHMETIC = new Set<ts.SyntaxKind>([ts.SyntaxKind.PlusToken, ts.SyntaxKind.MinusToken, ts.SyntaxKind.AsteriskToken, ts.SyntaxKind.SlashToken]);
const INEXACT_MATH = new Set(['sqrt', 'exp', 'pow', 'log']);

const roundEveryStep: ts.TransformerFactory<ts.SourceFile> = (context) => {
  const f = context.factory;
  const fround = (e: ts.Expression): ts.Expression =>
    f.createCallExpression(f.createPropertyAccessExpression(f.createIdentifier('Math'), 'fround'), undefined, [e]);
  const isInexactMath = (n: ts.CallExpression): boolean =>
    ts.isPropertyAccessExpression(n.expression) &&
    ts.isIdentifier(n.expression.expression) &&
    n.expression.expression.text === 'Math' &&
    INEXACT_MATH.has(n.expression.name.text);
  const visit = (node: ts.Node): ts.Node => {
    if (ts.isTypeNode(node)) return node; // a literal inside a type is not arithmetic
    const visited = ts.visitEachChild(node, visit, context);
    if (ts.isBinaryExpression(visited) && ARITHMETIC.has(visited.operatorToken.kind)) return fround(visited);
    if (ts.isNumericLiteral(visited)) return fround(visited);
    if (ts.isCallExpression(visited) && isInexactMath(visited)) return fround(visited);
    return visited;
  };
  return (file) => ts.visitEachChild(file, visit, context);
};

/** The package's exports with every arithmetic step in float32. Typed as the normal build: the names are the same. */
export function loadFloat32Build(): typeof import('../src/index.ts') {
  const loaded = new Map<string, Record<string, unknown>>();
  const load = (name: string): Record<string, unknown> => {
    const hit = loaded.get(name);
    if (hit) return hit;
    const source = readFileSync(`${SRC}${name}`, 'utf8');
    const js = ts.transpileModule(source, {
      fileName: name,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
      transformers: { before: [roundEveryStep] },
    }).outputText;
    const exports: Record<string, unknown> = {};
    loaded.set(name, exports);
    const require = (specifier: string): unknown => {
      if (specifier === '@pof-std/contracts') return contracts;
      if (!specifier.startsWith('./')) throw new Error(`float32 build: unexpected import ${specifier} in ${name}`);
      return load(specifier.slice(2));
    };
    new Function('exports', 'require', js)(exports, require);
    return exports;
  };
  return load('index.ts') as unknown as typeof import('../src/index.ts');
}
