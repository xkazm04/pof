/**
 * In a module that asks the database, `JSON.parse` stands inside a `try`: one cell cut short by a power cut otherwise fails
 * the whole list it is read for. `readJsonCell` (`@/lib/db-utils`) or `storedJson` (`@/lib/game-status/damaged`) is the way:
 * the row keeps its place by its id, and `logDamaged` says which one it is.
 */
/** Inside the block of a `try` that has a `catch`. */
function guarded(node) {
  for (let child = node, at = node.parent; at; child = at, at = at.parent) {
    if (at.type === 'TryStatement' && at.block === child && at.handler) return true;
  }
  return false;
}

const jsonCell = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { bare: 'One damaged cell fails the whole read. Use readJsonCell (@/lib/db-utils) or storedJson (@/lib/game-status/damaged).' },
  },
  create(context) {
    const bare = [];
    let asksTheDatabase = false;
    return {
      "CallExpression[callee.property.name='prepare']"() { asksTheDatabase = true; },
      "CallExpression[callee.object.name='JSON'][callee.property.name='parse']"(node) { if (!guarded(node)) bare.push(node); },
      'Program:exit'() { if (asksTheDatabase) for (const node of bare) context.report({ node, messageId: 'bare' }); },
    };
  },
};

export default jsonCell;
