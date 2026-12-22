/** The graph page's played conversation, its clips and its controls: what they say when the record is odd. */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { GraphClip, GraphControls, GraphDoc } from '@/lib/floor/model/l2/graph';
import { ClipStage } from '@/components/floor/l2/graph/Clip';
import { ControlStage } from '@/components/floor/l2/graph/Controls';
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
