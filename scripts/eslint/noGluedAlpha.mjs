/**
 * No hex digits written straight after a colour in a template string: `${color}33`.
 *
 * It gives a see-through colour only while the value is six hex digits. A CSS variable turns it into `var(--x)33`, which
 * the browser drops without a word. `withOpacity(color, '33')` from `@/lib/chart-colors` is right for both.
 *
 * Only a value whose name says colour counts, because words end in hex digits too (`${verb}ed`).
 */
const COLOUR_NAME = /colou?r|accent|tint|hue|palette|^(?:STATUS|OVERLAY|MODULE)_/i;
const GLUED_ALPHA = /^[0-9a-f]{2}(?![\w-])/i;

/** Every name an expression goes by: `t.accent`, `COLORS[id]`, `toneColor(x)`, `a ?? color`. */
function names(node) {
  switch (node?.type) {
    case 'Identifier': return [node.name];
    case 'MemberExpression': return [...names(node.object), ...(node.computed ? [] : names(node.property))];
    case 'CallExpression': return names(node.callee);
    case 'ChainExpression':
    case 'TSNonNullExpression':
    case 'TSAsExpression': return names(node.expression);
    case 'LogicalExpression': return [...names(node.left), ...names(node.right)];
    case 'ConditionalExpression': return [...names(node.consequent), ...names(node.alternate)];
    default: return [];
  }
}

const noGluedAlpha = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { glued: "Hex digits after a colour break when it is a CSS variable. Use withOpacity(colour, '{{digits}}') from @/lib/chart-colors." },
  },
  create(context) {
    return {
      TemplateLiteral(node) {
        node.expressions.forEach((expression, i) => {
          const digits = GLUED_ALPHA.exec(node.quasis[i + 1].value.raw)?.[0];
          if (digits && names(expression).some((n) => COLOUR_NAME.test(n))) context.report({ node: expression, messageId: 'glued', data: { digits } });
        });
      },
    };
  },
};

export default noGluedAlpha;
