import { expect, it } from 'vitest';
import { buildScreens } from '@/lib/floor/read/l2/graph/screens';

it('reports a leftover self-link after its screen is removed', () => {
  const graph = {
    nodes: [{ id: 'menu', label: 'Main menu' }, { id: 'settings', label: 'Settings' }],
    edges: [
      { from: 'menu', to: 'menu', label: 'Change highlighted option' },
      { from: 'settings', to: 'settings', label: 'Change volume' },
    ],
  };
  const read = () => buildScreens((step) => step === 'Navigation Graph' ? { graph } : undefined);
  expect(read().graph?.missing ?? []).toHaveLength(0);

  graph.nodes.pop();
  expect(read().graph?.missing).toEqual(expect.arrayContaining([
    expect.objectContaining({ from: 'settings', to: 'settings' }),
  ]));
});
