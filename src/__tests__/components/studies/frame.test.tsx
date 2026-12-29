import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { StudiesRoom } from '@/components/studies/StudiesRoom';
import { STUDIES } from '@/lib/studies/list';

const answer = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
afterEach(() => vi.unstubAllGlobals());

it('lists the studies, each a door', () => {
  render(<StudiesRoom gameId="g" room="studies" onBack={() => {}} />);
  for (const s of STUDIES) expect(screen.getByRole('link', { name: s.title }).getAttribute('href')).toContain(`study-${s.id}`);
});

it('says that it reads, that it failed with what, and reads again', async () => {
  const fetched = vi.fn().mockResolvedValueOnce(answer({ success: false, error: 'The folder is gone' }, 500)).mockResolvedValue(answer({ success: true, data: { notWritten: true } }));
  vi.stubGlobal('fetch', fetched);
  render(<StudiesRoom gameId="g" room="study-book" onBack={() => {}} />);
  expect(screen.getByText('Reading the design…')).toBeTruthy();
  expect(await screen.findByText('Could not read this study. The folder is gone')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('This study is not written yet.')).toBeTruthy();
  expect(String(fetched.mock.calls[0][0])).toContain('/api/games/g/study/book');
});
