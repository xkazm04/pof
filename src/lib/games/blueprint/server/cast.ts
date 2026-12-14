import { seededEntities } from '@/lib/catalog/seed';
import { CONTRACTS_CATALOG, contractEntityId } from '@/lib/catalog/pipelines/contracts/contractsSnapshot';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import { GTAI_CAST } from '@/lib/games/gtai-quest/campaignBaseline';
import { resolveGamesRoot } from '@/lib/games/intake/files';
import { gameOfEntity } from '@/lib/games/registry';
import { GAME_IDS } from '@/lib/games/types';
import { getVoiceDb } from '@/lib/voice/conn';
import {
  castSchema, castSeedSchema, characterIdSchema,
  type CastData, type CastDoc, type CastGroup, type CastPerson,
} from '../cast';
import { imagesFor, readCastArt } from './castArt';
import { readCastDrafts } from './castDraft';
import { castSources, pitchExcerpt, plain, roleLabel, shortName, type CastSources } from './castSources';
import { castStory } from './castStory';

const roles = new Map([
  ['protagonist', 'Protagonist'], ['soul', 'Souls'], ['boss', 'Bosses'],
  ['giver', 'Quest givers'], ['antagonist', 'Antagonists'], ['voice', 'Voices'],
  ['prologue', 'Prologue cast'], ['quest', 'Quest extras'],
  ['setpiece', 'Mini-bosses & set pieces'], ['exemplar', 'Pipeline exemplar'],
  ['character', 'Characters'],
]);

function roleGroups(people: CastPerson[]) {
  const groups: CastGroup[] = [];
  for (const game of GAME_IDS) {
    const kinds = [...roles.keys()];
    if (game === 'pof') kinds.unshift(...kinds.splice(kinds.indexOf('giver'), 1));
    for (const kind of kinds) {
      const ids = people.filter((p) => p.game === game && p.kind === kind).map((p) => p.id);
      if (ids.length) groups.push({ game, id: 'role-' + kind, name: roles.get(kind) ?? kind, length: null, ids });
    }
  }
  return groups;
}

interface Member {
  id: string;
  name: string;
  kind: string;
  extra: boolean;
}

type Story = ReturnType<typeof castStory>;

const prologue = new Set(['lieutenant-dale-winnick', 'metro-cop', 'sergeant-tug-mulroney', 'warden-peg-dolan']);

function roster(source: CastSources, story: Story) {
  const members = new Map<string, Member>();
  const add = (id: string, name: string, kind: string, extra = true) => {
    if (!members.has(id)) members.set(id, { id, name, kind, extra });
  };
  for (const person of GTAI_CAST) add(person.id, person.name, person.kind, false);
  for (const quest of story.ledger) {
    for (const c of quest.characters) add(c.id, c.name, 'quest');
  }
  for (const id of source.casting.ids) {
    const heading = /^# Casting log: (.+)/.exec(source.casting.logs.get(id) ?? '')?.[1];
    add(id, heading ?? shortName(id), prologue.has(id) ? 'prologue' : 'voice');
  }
  for (const [id, target] of source.targets) add(id, target.name, 'setpiece');
  return [...members.values()];
}

function firstSentence(source: string) {
  return plain(source).split(/(?<=[.!?])\s+(?=[A-Z])|\r?\n/)[0] ?? '';
}

function field(data: Record<string, unknown>, key: string) {
  const value = data[key];
  return typeof value === 'string' ? value : '';
}

function seedSheet(seed: StoredCatalogEntity) {
  const parsed = castSeedSchema.parse(seed);
  const extra = seed.catalogId === 'character-pipeline';
  const kind = extra ? 'exemplar' : seed.tags.includes('boss') ? 'boss'
    : seed.tags.includes('quest-giver') ? 'giver' : 'character';
  const role = field(parsed.data, 'archetype').replaceAll('-', ' ') || seed.categoryPath[0] || shortName(kind);
  const lore = field(parsed.data, 'description') || role;
  return {
    game: gameOfEntity(seed), id: characterIdSchema.parse(seed.id), name: seed.name, alias: '',
    kind, extra, role, summary: lore, lore, seed: parsed,
    production: { catalog: seed.catalogId, id: seed.id },
    docs: [{ title: 'Character seed', text: JSON.stringify(seed, null, 2) }],
    links: [], look: null, references: [], lines: [], voice: null, voiceCount: 0, rounds: [],
  };
}

function gtaiSheet(person: Member, source: CastSources, story: Story) {
  const { id, name, kind } = person;
  const { log, bible, role: voiceRole, ...voice } = source.casting.forCharacter(id, name);
  const quest = story.ledger.find((q) => q.characters.some((c) => c.id === id));
  const character = quest?.characters.find((c) => c.id === id);
  const alias = character?.name && character.name !== name ? character.name : '';
  const target = source.targets.get(id);
  const excerpt = pitchExcerpt(id, name, source);
  const bossId = id === 'general-krump' ? 'krump' : id === 'mini_quest_turnstile' ? 'spar' : id;
  const docs: CastDoc[] = [];
  function add(title: string, text?: string) {
    if (text) docs.push({ title, text: text.trim() });
  }
  add('Baseline pitch · ' + (alias ? 'Toner Room' : 'Proposed roles'), excerpt);
  if (target) add('Boss target', target.detail);
  if (quest) add(quest.title + ' · Design note', character?.designNote);
  add('Boss design', source.bosses.get(bossId));
  if (bible) add('Voice bible', bible);
  add('Casting log', log);

  const brief = voice.rounds[0]?.brief.replace(/^Round \d+, range finder\. /, '') ?? '';
  const references = [voiceRole, target?.detail, excerpt, brief].join('\n');
  const role = roleLabel(kind, references, alias ? 'Toner Room' : shortName(kind));
  const pitchSummary = excerpt.split(' · ').at(-1)?.split('\n')[0] ?? '';
  const profile = voiceRole.split(' · ').slice(1).join(' · ');
  const opening = profile.charAt(0).toUpperCase() + profile.slice(1);
  const description = target?.detail || opening || pitchSummary || brief || character?.designNote || '';
  const summary = firstSentence(description) || name;
  const detail = alias ? character?.designNote : pitchSummary;
  const lore = [...new Set([plain(description), firstSentence(detail ?? '')].filter(Boolean))].join('\n\n') || name;
  return {
    ...person, game: 'gtai' as const, id: characterIdSchema.parse(id), alias, role, summary,
    lore, seed: null, docs, look: source.looks[id] ?? null, ...voice,
    production: quest ? { catalog: CONTRACTS_CATALOG, id: contractEntityId(quest.id) } : null,
    ...story.forCharacter(id, name, kind),
  };
}

/** Project both games together so studio search and production links resolve
 * the same character identities as the Cast room. No source artwork is copied. */
export async function readCast(): Promise<CastData> {
  const root = resolveGamesRoot();
  const db = getVoiceDb();
  const source = castSources(db, root);
  const story = castStory(root, source);
  const members = roster(source, story);
  const names = new Map(members.map((member) => [member.id, member.name]));
  const gallery = await readCastArt(root, names);
  const drafts = readCastDrafts(db);
  const sheets = [
    ...members.map((member) => gtaiSheet(member, source, story)),
    ...['characters', 'character-pipeline'].flatMap(seededEntities).map(seedSheet),
  ];
  const people = sheets.map((sheet): CastPerson => {
    const { game, id } = sheet;
    const images = imagesFor(gallery, game, id);
    return { ...sheet, ...drafts({ game, id }), images, portrait: images[0] ?? null };
  });
  return castSchema.parse({
    people, gallery, groups: roleGroups(people), acts: story.actGroups(people), library: source.library,
  });
}
