import { color } from 'd3-color';
import postcss from 'postcss';
import ts from 'typescript';
import { link, operations, ui } from './boundaries.mjs';

// The shell's shellTypeFloor.scan.test.ts starts with numeric inline fontSize.
// Include the corresponding stylesheet declarations and Tailwind class forms.
function belowFloor(value) {
  const match = /^(\d*\.?\d+)(px|rem)?$/i.exec(value.trim());
  return match && Number(match[1]) * (match[2] === 'rem' ? 16 : 1) < 14;
}

const rawStyle = /(?:\d|\})px\b|#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|(?:ok)?l(?:ab|ch)|color)\s*\(/i;

function namedColor(value) {
  // Avoid interpreting custom property names or URLs as CSS keywords.
  return value.replace(/url\([^)]*\)|--[\w-]+/g, '').match(/\b[a-z]+\b/gi)
    ?.some((word) => word.toLowerCase() !== 'transparent' && color(word));
}

export function stylesheet(file, text, fail) {
  const root = postcss.parse(text, { from: file });
  root.walk((node) => {
    const location = file + ':' + node.source.start.line;
    if (node.type !== 'decl' && node.type !== 'atrule') return;
    const value = node.value ?? node.params;
    if (/^(font-size|--lab-fs-.*)$/.test(node.prop) && belowFloor(value)) fail('type-floor', location);
    if (file === ui + '/tokens.css') return;
    // A typeface such as Arial Black has no colour semantics.
    if (rawStyle.test(value) || (node.prop !== 'font-family' && namedColor(value))) fail('tokens', location + ' ' + value);
  });
}

function member(node) {
  if (ts.isElementAccessExpression(node)) return node.argumentExpression.text;
  return node.name?.text ?? node.text;
}

function unwrap(node) {
  while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
    node = node.expression;
  }
  return node;
}

function keymap(node, keys, fail) {
  const array = node.initializer && unwrap(node.initializer);
  if (!array || !ts.isArrayLiteralExpression(array)) return fail('keymap', 'expected a binding array');
  for (const binding of array.elements) {
    const field = (name) => {
      const value = binding.properties?.find((p) => p.name?.text === name)?.initializer;
      return value && ts.isStringLiteralLike(value) ? value.text : undefined;
    };
    const mode = field('mode');
    const key = field('key');
    if (!mode || !key) {
      fail('keymap', 'expected literal mode and key');
      continue;
    }
    const chord = mode + '/' + key.toLowerCase();
    if (keys.has(chord)) fail('keymap', 'duplicate ' + chord);
    keys.add(chord);
  }
}

// A thrown, logged, or surfaced error is visible. An empty catch (including
// comments), a bare return, and a fallback constant all hide failures.
function swallowed(body) {
  if (!body) return false;
  if (!ts.isBlock(body)) return ts.isLiteralExpression(body) || ['null', 'undefined'].includes(body.getText());
  return body.statements.every((statement) =>
    ts.isEmptyStatement(statement) || (ts.isReturnStatement(statement) &&
      (!statement.expression || swallowed(statement.expression))));
}

function hygiene(node, fail) {
  if (node.kind === ts.SyntaxKind.AnyKeyword) fail('hygiene', 'explicit any');
  if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
    let inner = node.expression;
    while (ts.isParenthesizedExpression(inner)) inner = inner.expression;
    if ((ts.isAsExpression(inner) || ts.isTypeAssertionExpression(inner)) &&
      inner.type.kind === ts.SyntaxKind.UnknownKeyword) fail('hygiene', 'double assertion');
  }
  if (ts.isCallExpression(node)) {
    const name = member(node.expression);
    if (name === 'parse' && member(node.expression.expression ?? node.expression) === 'JSON') {
      fail('hygiene', 'JSON.parse outside the decoding door');
    }
    if (name === 'addEventListener' && node.arguments[0]?.text === 'keydown') fail('hygiene', 'raw keydown');
    if (name === 'catch' && swallowed(node.arguments[0]?.body)) fail('hygiene', 'swallowed rejection');
  }
  if (ts.isBinaryExpression(node) && member(node.left) === 'onkeydown') fail('hygiene', 'raw keydown');
  if (ts.isCatchClause(node) && swallowed(node.block)) fail('hygiene', 'swallowed catch');
}

function viewRule(node, fail) {
  if (ts.isPropertyAssignment(node)) {
    const name = node.name.getText().replace(/['"]/g, '');
    const value = node.initializer;
    if (name === 'fontSize' && value.text && belowFloor(value.text)) fail('type-floor', value.text);
    if (/color|background|border|shadow|fill|stroke/i.test(name) &&
      ts.isStringLiteralLike(value) && namedColor(value.text)) fail('tokens', 'raw colour ' + value.text);
  }
  if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node) || ts.isJsxText(node)) {
    if (rawStyle.test(node.text)) fail('tokens', 'raw colour or px ' + node.text);
    if (/text-\[(?:\d|1[0-3])px\]/.test(node.text)) fail('type-floor', node.text);
    if (/\b(?:this (?:page|screen|panel) (?:shows|lets you|displays)|in this prototype|staged (?:snapshot|export)|winner-data)\b/i.test(node.text)) {
      fail('narration', node.text);
    }
  }
}

export function scan(source, graph, keys, report) {
  const file = source.fileName;
  function walk(node) {
    const fail = (rule, reason) => {
      const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
      report(rule, file + ':' + line + ' ' + reason);
    };
    link(graph, file, node, fail);
    hygiene(node, fail);
    if ((file.startsWith(ui + '/') || file.startsWith(operations + '/')) && file !== ui + '/tokens.ts') viewRule(node, fail);
    if (file === ui + '/keys.ts' && ts.isVariableDeclaration(node) && node.name.text === 'KEYMAP') {
      keymap(node, keys, fail);
    }
    ts.forEachChild(node, walk);
  }
  walk(source);
}
