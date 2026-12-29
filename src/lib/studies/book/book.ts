import { order, words as tokens, type NetEdge } from '@/lib/game-net/net';
import type { StudyNode, StudyRecord, StudyWorld } from '@/lib/studies/world';

export const CHAPTERS = [
  ['decided', 'What was decided'], ['rules', 'What always holds'], ['world', 'The world'],
  ['people', 'The people'], ['story', 'The story'], ['things', 'The things in it'], ['open', 'What is open'],
] as const;

export type ChapterId = typeof CHAPTERS[number][0];
export interface BookEntry {
  node: string;
  name: string;
  text: string;
  state?: string;
  facts: [string, string][];
  refs: { node: string; name: string; why: string; href?: string }[];
  href?: string;
}
export interface BookPart { title: string; entries: BookEntry[] }
export interface BookChapter { id: ChapterId; title: string; count: number; parts: BookPart[] }
export interface Book { title: string; chapters: BookChapter[]; words: number; gaps: { chapter: ChapterId; says: string }[] }

const DECIDED = new Set(['confirmed', 'locked', 'evidenced']);
const OPEN = new Set(['open', 'asked', 'proposed', 'blocked']);
const OMITTED_REFS = new Set(['uses-file', 'speaks-of', 'governed-by']);
export const EMPTY_CHAPTER = 'Nothing is written here yet.';

function factsOf(record?: StudyRecord): BookEntry['facts'] {
  const facts: BookEntry['facts'] = [];
  for (const [key, value] of Object.entries(record?.unreadable ? {} : record?.data ?? {})) {
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') continue;
    const label = key.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_+/g, ' ').trim().toLowerCase();
    const text = typeof value === 'string' ? [...value].slice(0, 200).join('')
      : typeof value === 'boolean' ? (value ? 'yes' : 'no') : String(value);
    facts.push([label.charAt(0).toUpperCase() + label.slice(1), text]);
    if (facts.length === 12) break;
  }
  return facts;
}

function grouped<T>(map: Map<string, T[]>, key: string, value: T) {
  const group = map.get(key);
  if (group) group.push(value);
  else map.set(key, [value]);
}

function recordOrder(a: { category?: string; entry: BookEntry }, b: typeof a) {
  return Number(!a.category) - Number(!b.category)
    || order(a.category?.toLowerCase() ?? '', b.category?.toLowerCase() ?? '')
    || order(a.entry.name.toLowerCase(), b.entry.name.toLowerCase());
}

export function bookWordCount(parts: BookPart[]): number {
  let count = 0;
  for (const part of parts) for (const entry of part.entries) {
    count += tokens(entry.name).length + tokens(entry.text).length;
  }
  return count;
}

export function bookOf(world: StudyWorld): Book {
  const nodes = new Map(world.nodes.map((node) => [node.id, node]));
  const records = new Map(world.records.map((record) => [record.node, record]));
  // Match the Story map's addRecordQuests, which classifies whole collections.
  const questCollections = new Set(['quests']);
  for (const { collection, data } of world.records) {
    if ('act' in data && 'needs' in data) questCollections.add(collection);
  }
  const outgoing = new Map<string, NetEdge[]>();
  for (const edge of world.edges) grouped(outgoing, edge.from, edge);

  const entries = (node: StudyNode): BookEntry => {
    const record = records.get(node.id);
    const refs = new Map<string, BookEntry['refs'][number]>();
    for (const edge of outgoing.get(node.id) ?? []) {
      const target = nodes.get(edge.to);
      if (!target || OMITTED_REFS.has(edge.how) || refs.has(target.id)) continue;
      refs.set(target.id, { node: target.id, name: target.name, why: edge.why, ...(target.href && { href: target.href }) });
    }
    const href = node.href ?? record?.href;
    return {
      node: node.id, name: node.name,
      text: node.unreadable || record?.unreadable ? 'It could not be read.'
        : node.kind === 'record' ? record?.summary ?? '' : node.text ?? '',
      ...(node.state !== undefined && { state: node.state }),
      facts: factsOf(node.unreadable ? undefined : record), refs: [...refs.values()], ...(href && { href }),
    };
  };

  const decided: BookEntry[] = [], rules: BookEntry[] = [], people: BookEntry[] = [];
  const achievements: BookEntry[] = [], unassigned: BookEntry[] = [], decisions: BookEntry[] = [], problems: BookEntry[] = [];
  const lore = new Map<string, BookEntry[]>(), quests = new Map<string, BookEntry[]>();
  const things = new Map<string, { category?: string; entry: BookEntry }[]>();
  const acts: BookEntry[] = [];
  for (const node of world.nodes) {
    switch (node.kind) {
      case 'decision':
        if (DECIDED.has(node.state ?? '')) decided.push(entries(node));
        if (OPEN.has(node.state ?? '')) decisions.push(entries(node));
        break;
      case 'rule': rules.push(entries(node)); break;
      case 'lore': grouped(lore, node.id.slice('lore:'.length).split('/')[0], entries(node)); break;
      case 'character': people.push(entries(node)); break;
      case 'act': acts.push(entries(node)); break;
      case 'achievement': achievements.push(entries(node)); break;
      case 'problem':
        if (node.state !== 'fixed') problems.push(entries(node));
        break;
      case 'quest':
      case 'record': {
        const entry = entries(node);
        const record = records.get(node.id);
        if (node.kind === 'quest' || (record && questCollections.has(record.collection))) {
          const act = (outgoing.get(node.id) ?? []).find((edge) => edge.how === 'belongs-to' && nodes.get(edge.to)?.kind === 'act');
          if (act) grouped(quests, act.to, entry);
          else unassigned.push(entry);
        }
        if (record) grouped(things, record.collection, { category: record.category, entry });
        break;
      }
    }
  }

  const parts: Record<ChapterId, BookPart[]> = {
    decided: [{ title: '', entries: decided }],
    rules: [{ title: '', entries: rules }],
    world: [...lore].map(([title, entries]) => ({ title: lore.size === 1 ? '' : title, entries })),
    people: [{ title: '', entries: people }],
    story: [
      ...acts.map((act) => ({ title: act.name, entries: [act, ...quests.get(act.node) ?? []] })),
      { title: 'Without an act', entries: unassigned },
      { title: 'Achievements', entries: achievements },
    ],
    things: world.collections.map(({ id, label }) => ({
      title: label, entries: (things.get(id) ?? []).sort(recordOrder).map(({ entry }) => entry),
    })),
    open: [{ title: 'Decisions', entries: decisions }, { title: 'Problems', entries: problems }],
  };

  const gaps: Book['gaps'] = [];
  let words = 0;
  const chapters = CHAPTERS.map(([id, title]) => {
    const populated = parts[id].filter((part) => part.entries.length);
    let count = 0, missing = 0;
    for (const part of populated) for (const entry of part.entries) {
      count++;
      if (!entry.text.trim()) missing++;
    }
    words += bookWordCount(populated);
    if (!count) gaps.push({ chapter: id, says: title + '. ' + EMPTY_CHAPTER });
    else if (missing) {
      const total = count === 1 ? '1 entry' : count + ' entries';
      gaps.push({ chapter: id, says: title + '. ' + missing + ' of ' + total + (missing === 1 ? ' has no text.' : ' have no text.') });
    }
    return { id, title, count, parts: populated };
  });
  return { title: world.title, chapters, words, gaps };
}

// Entity references are decoded as text after Markdown has recognized its syntax.
function literal(value: string) {
  return value.replace(/[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/g, (char) => '&#' + char.charCodeAt(0) + ';');
}

const line = (value: string) => literal(value.replace(/\s+/g, ' ').trim());
const prose = (value: string) => value.trim().split(/\r?\n\s*\r?\n/).map(line).join('\n\n');

export function bookMarkdown(book: Book): string {
  const blocks = ['# ' + line(book.title)];
  for (const chapter of book.chapters) {
    blocks.push('## ' + line(chapter.title));
    if (!chapter.count) blocks.push(EMPTY_CHAPTER);
    for (const part of chapter.parts) {
      if (part.title) blocks.push('### ' + line(part.title));
      for (const entry of part.entries) {
        blocks.push('#### ' + line(entry.name));
        if (entry.text.trim()) blocks.push(prose(entry.text));
        if (entry.facts.length) blocks.push(entry.facts.map(([name, value]) => '- **' + line(name) + ':** ' + line(value)).join('\n'));
        if (entry.refs.length) blocks.push('See: ' + entry.refs.map((ref) => line(ref.name)).join(', ') + '.');
      }
    }
  }
  return blocks.join('\n\n') + '\n';
}
