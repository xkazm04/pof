/** The graph page's played conversation, its clips and its controls: what they say when the record is odd. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { GraphClip, GraphControls, GraphDoc } from '@/lib/floor/model/l2/graph';
import { ClipStage } from '@/components/floor/l2/graph/Clip';
import { ControlStage } from '@/components/floor/l2/graph/Controls';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import GraphPage from '@/components/floor/l2/graph';
import { GraphSchema } from '@/lib/floor/model/l2/graph';
import Diagram from '@/components/floor/l2/graph/Diagram';
import { AsText } from '@/components/floor/l2/graph/Reading';
import Player, { type Trail } from '@/components/floor/l2/graph/Player';

afterEach(cleanup);

describe('a clip beside its family', () => {
  const peer = (key: string, seconds: number) => ({ key, name: key, seconds, blendInS: 0.1, rootMotion: false });
  const clip = (peers: GraphClip['peers']): GraphClip => ({ category: 'Dodge', frames: 15, fps: 30, seconds: 0.5, blendInS: 0.1, rootMotion: false, memoryMB: 1, peers });
  const said = (key: string, peers: GraphClip['peers']) => render(<ClipStage clip={clip(peers)} itemKey={key} onOpen={() => undefined} />).container.textContent;
  it('gives clips of one length one place', () => {
    const peers = [peer('fwd', 0.5), peer('back', 0.5), peer('left', 0.5), peer('roll', 0.9)];
    expect(said('fwd', peers)).toContain('This one is the shortest, with 2 others');
    expect(said('left', peers)).toContain('This one is the shortest, with 2 others');
    expect(said('fwd', [peer('fwd', 0.5), peer('back', 0.5)])).toContain('All 2 are equally long');
  });
});

const TALK: GraphDoc = {
  entry: 'a', relation: 'own', words: { node: 'line', nodes: 'lines', edge: 'way', edges: 'ways' },
  nodes: [{ id: 'a', title: 'Who goes there?', speaker: 'Guard', role: 'entry' }, { id: 'b', title: 'A friend.', speaker: 'You', player: true, role: 'step' }, { id: 'c', title: 'Nobody.', speaker: 'You', player: true, role: 'step' }],
  edges: [{ id: 'ab', from: 'a', to: 'b', kind: 'choice' }, { id: 'ac', from: 'a', to: 'c', kind: 'choice' }],
};
function Talk() { const [t, setT] = useState<Trail>([]); return <Player doc={TALK} trail={t} onTrail={setT} />; }

describe('a played conversation', () => {
  it('says that the talk stops where nothing is written after a line', () => {
    render(<Talk />);
    fireEvent.click(screen.getByRole('button', { name: /A friend/ }));
    expect(screen.getByTestId('graph-player').textContent).toContain('Nothing is written after this line');
  });

  it('keeps the keyboard in the talk after an answer, and reads the new line out', () => {
    render(<Talk />);
    const answer = screen.getByRole('button', { name: /A friend/ });
    answer.focus();
    fireEvent.click(answer);
    expect(screen.getByTestId('graph-player').contains(document.activeElement)).toBe(true);
    expect(screen.getByRole('log').textContent).toContain('A friend.');
  });
});

describe('a control two actions share', () => {
  const layer = { name: 'On foot', bindings: [{ action: 'jump', name: 'Jump', shown: 'A', controls: ['FaceButton_Bottom'] }, { action: 'talk', name: 'Talk', shown: 'A', controls: ['FaceButton_Bottom'] }] };
  it('names both on the drawing', () => {
    const controls = { device: 'gamepad', layers: [layer] } as unknown as GraphControls;
    render(<ControlStage controls={controls} layer={layer as unknown as GraphControls['layers'][number]} on={null} onPick={() => undefined} />);
    expect(screen.getByTestId('graph-pad').textContent).toContain('Jump');
    expect(screen.getByTestId('graph-pad').textContent).toContain('Talk');
  });
});

describe('the zoom of a diagram', () => {
  it('switches off a button that can go no further', () => {
    const doc: GraphDoc = { entry: 'a', relation: 'own', words: { node: 'state', nodes: 'states', edge: 'change', edges: 'changes' }, nodes: [{ id: 'a', title: 'Idle', role: 'entry' }, { id: 'b', title: 'Run', role: 'end' }], edges: [{ id: 'ab', from: 'a', to: 'b', kind: 'go' }] };
    render(<Diagram doc={doc} pick={null} onPick={() => undefined} warn={new Set()} bar={null} />);
    const zoom = (n: string) => screen.getByRole('button', { name: `Zoom ${n}` }) as HTMLButtonElement;
    for (let i = 0; i < 12; i++) fireEvent.click(zoom('in'));
    expect(zoom('in').disabled).toBe(true);
    for (let i = 0; i < 12; i++) fireEvent.click(zoom('out'));
    expect(zoom('out').disabled).toBe(true);
    expect(zoom('in').disabled).toBe(false);
  });
});

describe('the graph as text', () => {
  it('says that an influence changes the odds, so it does not read as a way through', () => {
    const doc: GraphDoc = {
      entry: 'a', relation: 'own', words: { node: 'scene', nodes: 'scenes', edge: 'link', edges: 'links' },
      nodes: [{ id: 'a', title: 'The oath', role: 'entry' }, { id: 'b', title: 'The betrayal', role: 'end' }],
      edges: [{ id: 'ab', from: 'a', to: 'b', kind: 'influence', label: 'Trust is low' }],
    };
    render(<AsText doc={doc} />);
    expect(screen.getByTestId('graph-text').textContent).toContain('The betrayal: Trust is low (changes the odds, not a path)');
  });
});

describe('a graph page whose connected records could not be listed', () => {
  it('says so', () => {
    const item = GraphSchema.parse({ kind: 'graph', l1: { node: 'state-graph', id: 'x' }, title: 'Idle', form: 'states', family: 'State graph', purpose: 'How it moves.', checks: [], steps: [] });
    const ctx = { gameId: 'pof', room: 'state-graph', page: { key: 'x' }, dir: { gameId: 'pof', index: {}, entries: [], rooms: {}, failed: 'offline' }, media: (p: string) => p, open: () => undefined, dialog: () => undefined, sources: () => undefined, close: () => undefined } as unknown as DeskContext;
    expect(render(<GraphPage ctx={ctx} item={item} />).container.textContent).toContain('The connected records could not be listed just now');
  });
});
