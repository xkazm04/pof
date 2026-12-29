import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import Diagram from '@/components/floor/l2/graph/Diagram';
import type { GraphDoc } from '@/lib/floor/model/l2/graph';

afterEach(cleanup);

it('shows both rules when either can take every active state to shutdown', () => {
  const sources = ['idle', 'working', 'waiting'];
  const rules = ['Power is cut', 'Emergency stop is pressed'];
  const doc: GraphDoc = {
    entry: 'idle',
    relation: 'own',
    words: { node: 'state', nodes: 'states', edge: 'change', edges: 'changes' },
    nodes: [
      ...sources.map((id) => ({ id, title: id, role: id === 'idle' ? 'entry' as const : 'step' as const })),
      { id: 'shutdown', title: 'Shutdown', role: 'end' },
    ],
    edges: rules.flatMap((label, rule) => sources.map((from) => ({
      id: `${from}-${rule}`, from, to: 'shutdown', label, kind: 'go' as const,
    }))),
  };

  const { container } = render(<Diagram doc={doc} pick={null} onPick={() => {}} bar={null} />);
  expect(container.textContent).toContain(rules[1]);
  expect(container.textContent).toContain(rules[0]);
});
