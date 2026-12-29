import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { GET } from '@/app/api/games/[gameId]/study/[study]/route';
import { bookMarkdown, bookOf } from '@/lib/studies/book/book';
import { study } from '@/lib/studies/book/study';
import { studyWorld } from '@/lib/studies/read';
import { StudyAsk, type StudyNode, type StudyRecord, type StudyWorld } from '@/lib/studies/world';

vi.mock('@/lib/studies/read', () => ({ studyWorld: vi.fn() }));

const world = (props: Partial<StudyWorld> = {}): StudyWorld => ({
  game: 'tide', title: 'Tide', now: '2026-12-29', collections: [], records: [], nodes: [], edges: [], lost: [], history: [], ...props,
});
const node = (id: string, extra: Partial<StudyNode> = {}): StudyNode => ({
  id, kind: id.split(':')[0] as StudyNode['kind'], name: id.split('/').at(-1)!.split(':').at(-1)!, text: '', ...extra,
});
const record = (id: string, category?: string, collection = 'gear'): StudyRecord => ({
  id, node: `record:${collection}/${id}`, name: id, category, collection, tags: [], data: {}, parts: {}, createdAt: '', updatedAt: '', by: '',
});

it('answers an empty world with every chapter and gap in reading order', () => {
  const book = bookOf(world());
  expect(book).toEqual({ title: 'Tide', words: 0, chapters: [
    ['decided', 'What was decided'], ['rules', 'What always holds'], ['world', 'The world'],
    ['people', 'The people'], ['story', 'The story'], ['things', 'The things in it'], ['open', 'What is open'],
  ].map(([id, title]) => ({ id, title, count: 0, parts: [] })), gaps: book.chapters.map(({ id, title }) => ({
    chapter: id, says: title + '. Nothing is written here yet.',
  })) });
  expect(study(world(), new URLSearchParams())).toEqual({ book });
  expect(bookMarkdown(book).match(/^Nothing is written here yet\.$/gm)).toHaveLength(7);
});

it('groups every kind in reading order, retaining the world order within acts and sections', () => {
  const decisions = ['locked', 'confirmed', 'evidenced', 'blocked', 'asked', 'proposed', 'open', 'unknown'];
  const records = [record('uncategorized'), record('zeta', 'A'), record('alpha', 'B'), record('beta', 'A'),
    record('Rope', undefined, 'tools'), record('River crossing', undefined, 'quests'),
    record('Signal', 'B'), record('Watch', undefined, 'missions'),
    { ...record('Patrol', undefined, 'missions'), data: { act: 'Arrival', needs: [] } }];
  const input = world({
    collections: [{ id: 'tools', label: 'Tools' }, { id: 'empty', label: 'Empty' }, { id: 'gear', label: 'Gear' },
      { id: 'quests', label: 'Quests' }, { id: 'missions', label: 'Missions' }],
    records,
    nodes: [
      ...decisions.map((state) => node('decision:' + state, { state })),
      ...['rule:z', 'rule:a', 'lore:places/Port', 'lore:peoples/Sailors', 'lore:places/Cove',
        'character:Captain', 'act:Arrival', 'act:Departure', 'quest:Riddle', 'quest:Rescue',
        'quest:Drift', 'achievement:Medal', 'asset:Poster'].map((id) => node(id)),
      node('problem:Leak', { state: 'open' }), node('problem:Solved', { state: 'fixed' }),
      ...records.map((item) => node(item.node)),
    ],
    edges: [
      { from: 'quest:Rescue', to: 'act:Arrival', how: 'belongs-to', why: '' },
      { from: 'quest:Riddle', to: 'act:Arrival', how: 'belongs-to', why: '' },
      { from: 'record:gear/Signal', to: 'act:Arrival', how: 'belongs-to', why: '' },
      { from: 'record:missions/Patrol', to: 'act:Arrival', how: 'belongs-to', why: 'Quest takes place in this act' },
      { from: 'quest:Drift', to: 'quest:Drift', how: 'belongs-to', why: '' },
      { from: 'quest:Drift', to: 'act:gone', how: 'belongs-to', why: '' },
    ],
  });
  const result = bookOf(input);
  expect(result.chapters.map((chapter) => chapter.parts.map((part) => [part.title, ...part.entries.map((entry) => entry.name)]))).toEqual([
    [['', 'locked', 'confirmed', 'evidenced']], [['', 'z', 'a']],
    [['places', 'Port', 'Cove'], ['peoples', 'Sailors']], [['', 'Captain']],
    [['Arrival', 'Arrival', 'Riddle', 'Rescue', 'Patrol'], ['Departure', 'Departure'], ['Without an act', 'Drift', 'River crossing', 'Watch'], ['Achievements', 'Medal']],
    [['Tools', 'Rope'], ['Gear', 'beta', 'zeta', 'alpha', 'Signal', 'uncategorized'], ['Quests', 'River crossing'], ['Missions', 'Patrol', 'Watch']],
    [['Decisions', 'blocked', 'asked', 'proposed', 'open'], ['Problems', 'Leak']],
  ]);
  expect(result.chapters.map(({ count }) => count)).toEqual([3, 2, 3, 1, 9, 9, 5]);
  expect(result.gaps[4]).toEqual({ chapter: 'story', says: 'The story. 9 of 9 entries have no text.' });
});

it('keeps whole record summaries, a dozen shallow facts and each qualifying target once', () => {
  const item = record('blade');
  const summary = 'First sentence. Second sentence. Third sentence. Fourth sentence.';
  const href = '/?room=gear&kind=pipeline&key=blade';
  const blade = node(item.node, { name: 'Long blade', text: 'truncated', state: 'draft', href });
  const lore = node('lore:places/Port', { unreadable: true, text: 'private' });
  const noSummary = record('blank');
  const input = world({
    collections: [{ id: 'gear', label: 'Gear' }],
    nodes: [blade, lore, node(noSummary.node, { text: 'A production note.' })],
    records: [{ ...item, summary, data: { nested: {}, array: [], empty: null, maxHealth: 40, max_damage: 8,
      available: false, tradeable: true, note: 'x'.repeat(210), ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['field_' + i, i])) } }, noSummary],
    edges: [
      ...(['uses-file', 'governed-by', 'speaks-of'] as const).map((how) => ({ from: blade.id, to: noSummary.node, how, why: 'omit' })),
      { from: blade.id, to: lore.id, how: 'links', why: 'found in' },
      { from: blade.id, to: lore.id, how: 'told-in', why: 'duplicate' },
      { from: blade.id, to: blade.id, how: 'links', why: 'itself' },
      { from: blade.id, to: 'record:gone', how: 'links', why: 'missing' },
    ],
    lost: [{ from: blade.id, to: 'record:gone', why: 'missing' }],
  });
  const before = structuredClone(input);
  const query = new URLSearchParams('chapter=things');
  const result = bookOf(input);
  expect(result.chapters[2].parts[0]).toMatchObject({ title: '', entries: [{ text: 'It could not be read.' }] });
  expect(result.chapters[5].parts[0].entries).toEqual([
    { node: noSummary.node, name: 'blank', text: '', facts: [], refs: [] },
    { node: blade.id, name: 'Long blade', text: summary, state: 'draft', href,
      facts: [['Max health', '40'], ['Max damage', '8'], ['Available', 'no'], ['Tradeable', 'yes'], ['Note', 'x'.repeat(200)],
        ...Array.from({ length: 7 }, (_, i) => ['Field ' + i, String(i)])],
      refs: [{ node: lore.id, name: 'Port', why: 'found in' }, { node: blade.id, name: blade.name, href, why: 'itself' }] },
  ]);
  expect(result.words).toBe(17);
  expect(study(input, query)).toEqual({ book: { title: 'Tide', words: 11,
    chapters: [result.chapters[5]], gaps: [{ chapter: 'things', says: 'The things in it. 1 of 2 entries has no text.' }] } });
  expect(study(input, query)).toEqual(study({ ...input, now: 'tomorrow', history: [{ at: '', who: '', kind: '', what: 'Irrelevant' }] }, query));
  expect(input).toEqual(before);
  expect(query.toString()).toBe('chapter=things');
});

it('writes the Markdown hierarchy and treats supplied Markdown and HTML as literal text', () => {
  const item = record('blade');
  const input = world({ title: '# Tide', collections: [{ id: 'gear', label: 'Gear' }],
    nodes: [node(item.node, { name: 'Blade\n## Extra' }), node('lore:places/Port')],
    records: [{ ...item, summary: '# Rogue\n\n- list\n\n[link](https://a.test) <b>HTML</b>\n\n1. Item', data: { maxHealth: 40 } }],
    edges: [{ from: item.node, to: 'lore:places/Port', how: 'links', why: 'in port' }],
  });
  const markdown = bookMarkdown(bookOf(input));
  expect(markdown).toContain('# &#35; Tide\n');
  expect(markdown).toContain('## The things in it\n\n### Gear\n\n#### Blade &#35;&#35; Extra');
  expect(markdown).toContain('&#35; Rogue\n\n&#45; list');
  expect(markdown).toContain('&#91;link&#93;&#40;https&#58;&#47;&#47;a&#46;test&#41; &#60;b&#62;HTML&#60;&#47;b&#62;');
  expect(markdown).toContain('1&#46; Item\n\n- **Max health:** 40\n\nSee: Port.');
  const answer = study(input, new URLSearchParams('as=markdown&chapter=things'));
  expect(answer).toEqual({ markdown: expect.stringContaining('### Gear') });
  expect(answer).toEqual({ markdown: expect.not.stringContaining('## The world') });
});

it('serves the book through the existing endpoint and returns StudyAsk errors to the reader', async () => {
  const input = world();
  vi.mocked(studyWorld).mockReturnValue({ ok: true, data: input });
  const read = (query: string) => GET(new NextRequest('http://localhost/api/games/tide/study/book?' + query),
    { params: Promise.resolve({ gameId: 'tide', study: 'book' }) });
  const json = await read('');
  expect(await json.json()).toEqual({ success: true, data: { book: bookOf(input) } });
  for (const [query, message] of [
    ['chapter=missing', 'The book has no chapter named "missing".'],
    ['chapter=', 'The book has no chapter named "".'],
    ['as=pdf', 'The book can be read as Markdown with as=markdown.'],
  ]) {
    expect(() => study(input, new URLSearchParams(query))).toThrow(StudyAsk);
    const response = await read(query);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ success: false, error: message });
  }
});

it('reads 5,000 nodes with references in under a second', () => {
  const nodes = Array.from({ length: 5000 }, (_, i) => node('rule:Rule ' + i, { text: 'This always holds.' }));
  const edges = nodes.map((entry, i) => ({ from: entry.id, to: nodes[(i + 1) % nodes.length].id, how: 'links' as const, why: 'next' }));
  const start = performance.now();
  const result = bookOf(world({ nodes, edges }));
  expect(performance.now() - start).toBeLessThan(1000);
  expect(result.words).toBe(25_000);
  expect(result.chapters[1].count).toBe(5000);
  expect(result.chapters[1].parts[0].entries.at(-1)?.refs[0].node).toBe(nodes[0].id);
});
