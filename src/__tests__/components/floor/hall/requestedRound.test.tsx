/** Both places the Hall shows a request read it from the payload: the round bar's button and the Record dialog. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { buildDocket } from '@/components/floor/hall/docket';
import { RecordDialog } from '@/components/floor/hall/HallDialogs';
import { Provenance } from '@/components/floor/hall/StudioMatter';
import { floorFixture } from '@/lib/floor/fixtures';
import type { HallRequest } from '@/lib/floor/model/hall';

afterEach(cleanup);

function withRequest(request: HallRequest) {
  const hall = structuredClone(floorFixture('castra-clausa').hall);
  const d0 = buildDocket(hall, null);
  const id = d0.decisions.find((e) => e.exploration)!.id;
  const ex = hall.explorations.find((x) => x.decisionId === id)!;
  ex.requests = [request];
  // No inbox item: what is left to say is about the request.
  hall.operations = [];
  const d = buildDocket(hall, null);
  return { hall, d, e: d.byId.get(id)! };
}
const base = { id: 'rq-1', direction: 'Make it darker', createdAt: '2026-12-21T02:00:00.000Z' };

it('says the agent has a pending request', () => {
  const s = withRequest({ ...base, state: 'pending' });
  const bar = render(<Provenance e={s.e} d={s.d} jump={vi.fn()} record={vi.fn()} />);
  expect(bar.container.textContent).toContain('With the agent');
  cleanup();
  render(<RecordDialog e={s.e} d={s.d} hall={s.hall} onJump={vi.fn()} onClose={vi.fn()} />);
  expect(document.body.textContent).toContain('1 request');
  expect(document.body.textContent).toContain('Request · With the agent');
  expect(document.body.textContent).toContain('Make it darker');
});

it('shows the reply of a declined one', () => {
  const s = withRequest({ ...base, state: 'failed', settledAt: '2026-12-21T03:00:00.000Z', agentReply: 'No darker set exists' });
  const bar = render(<Provenance e={s.e} d={s.d} jump={vi.fn()} record={vi.fn()} />);
  expect(bar.container.textContent).toContain('Agent replied');
  cleanup();
  render(<RecordDialog e={s.e} d={s.d} hall={s.hall} onJump={vi.fn()} onClose={vi.fn()} />);
  expect(document.body.textContent).toContain('Request · Declined');
  expect(document.body.textContent).toContain('No darker set exists');
});
