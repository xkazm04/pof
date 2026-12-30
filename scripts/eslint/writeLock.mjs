/**
 * A transaction takes the write lock when it begins: `db.transaction(() => { … }).immediate()`.
 *
 * Plain `db.transaction(fn)()` begins as a reader. When another process commits between its look and its first write, SQLite
 * refuses the write at once as "database is locked", without the wait the busy timeout promises. The server, the scripts and
 * a second Poof share one file. Inside an outer transaction `.immediate()` is a savepoint, so it may nest.
 *
 * One that only reads, and wants every row from the same moment, says so with `.deferred()`: it takes no lock and holds up no writer.
 */
/** The browser's own store has a `transaction` too: it is given the names of its stores. */
const isStoreNames = (node) => node?.type === 'Literal' || node?.type === 'ArrayExpression';

const writeLock = {
  meta: {
    type: 'problem',
    schema: [],
    messages: { late: 'Take the write lock at the start: db.transaction(() => { … }).immediate(). A plain call can lose the write to another process. One that only reads says .deferred()' },
  },
  create(context) {
    return {
      "CallExpression[callee.property.name='transaction']"(node) {
        if (isStoreNames(node.arguments[0])) return;
        const then = node.parent;
        const said = then.type === 'MemberExpression' && then.object === node && ['immediate', 'deferred'].includes(then.property.name)
          && then.parent.type === 'CallExpression' && then.parent.callee === then;
        if (!said) context.report({ node: node.callee.property, messageId: 'late' });
      },
    };
  },
};

export default writeLock;
