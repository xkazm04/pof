import type { CastData, CastDraft, CastGroup, CastImage, CastPerson } from '@/lib/games/blueprint/cast';
import type { CastProps } from './shared';

export type Address = CastProps['address'];
export type Section = NonNullable<Address['sheet']>;
type Person = CastPerson;
type Filter = { id: string; label: string; test: (person: Person) => boolean; gtai?: boolean };

export function sheetFor(person: Person, sheet: Section = 'lore', via?: CastGroup): Address {
  return { character: person.id, sheet, ...(via ? { group: via.id } : {}) };
}

export const filters: readonly Filter[] = [
  { id: 'all', label: 'All sheets', test: () => true },
  { id: 'registry', label: 'Registered', test: p => !p.extra, gtai: true },
  { id: 'extra', label: 'Additional roles', test: p => p.extra && p.kind !== 'setpiece', gtai: true },
  { id: 'pieces', label: 'Set pieces', test: p => p.kind === 'setpiece', gtai: true },
  { id: 'quest', label: 'Collect Call', test: p => p.production?.catalog === 'contracts', gtai: true },
  { id: 'drawn', label: 'With art', test: p => !!p.images.length },
  { id: 'empty', label: 'Without art', test: p => !p.images.length },
  { id: 'looks', label: 'Approved look', test: p => p.look?.status === 'approved', gtai: true },
  { id: 'voiced', label: 'Voice cast', test: p => !!p.voice, gtai: true },
  { id: 'draft', label: 'Drafts', test: p => !!p.draft },
];

const roles: Record<string, string> = {
  giver: 'Quest giver', voice: 'Supporting voice', prologue: 'Prologue cast', quest: 'Quest extra',
  exemplar: 'Pipeline exemplar', setpiece: 'Set piece',
};

export function title(text: string) {
  return text.replace(/[-_]/g, ' ').replace(/^\w/, l => l.toUpperCase());
}
export const role = (p: Person) => roles[p.kind] ?? title(p.kind);
export const count = (n: number, noun: string) => n + ' ' + noun + (n === 1 ? '' : 's');
export const two = (n: number) => String(n).padStart(2, '0');

const captions: Record<string, string> = {
  'general-krump': 'Krump', 'lady-cathode': 'Cathode', 'big-lenny-lift': 'Lenny',
  'sister-suction': 'Suction', 'the-valet': 'Valet', 'brick-daddy': 'Brick', 'father-piston': 'Piston',
  'chef-guillotine': 'Guillotine', 'nursie-9000': 'Nursie', 'chad-9000': 'Chad',
  'mc-crumbtray': 'Crumbtray', 'the-pundit': 'Pundit', 'whip-hand': 'Whip',
  'lieutenant-dale-winnick': 'Dale', 'metro-cop': 'Metro', 'sergeant-tug-mulroney': 'Tug',
  'warden-peg-dolan': 'Peg', 'dock-guard': 'Guard', 'quartermaster-mertz': 'Mertz',
  finale_challenge_high_command: 'Command',
};
export const caption = (p: Person) => captions[p.id] ?? p.name;

export function projectIndex(data: CastData, game: Person['game']) {
  const people = data.people.filter(p => p.game === game);
  const gallery = data.gallery.filter(image => image.game === game);
  const byId = new Map<string, Person>(people.map(p => [p.id, p]));
  const images = new Map(gallery.map(im => [im.file, im]));
  const search = people.map(p => ({
    person: p, key: [p.name, p.id, p.alias, p.kind, p.role, role(p), caption(p)].join(' ').toLowerCase(),
  }));
  function match(query: string, filter: string) {
    const test = filters.find(f => f.id === filter)?.test;
    const terms = query.toLowerCase().trim().split(/\s+/);
    return search.filter(({ person, key }) => (!test || test(person)) && terms.every(t => key.includes(t)))
      .map(row => row.person);
  }
  const inGame = (g: CastGroup) => g.game === game && g.ids.some(id => byId.has(id));
  const groups = data.groups.filter(inGame);
  const acts = data.acts.filter(inGame);
  const docs = game === 'gtai' ? data.library : [];
  function members(group: CastGroup) {
    return group.ids.flatMap(id => byId.get(id) ?? []);
  }
  function art(person: Person) {
    return person.draft?.files?.flatMap(file => images.get(file) ?? []) ?? person.images;
  }
  const owner = (image: CastImage) => (image.personId && byId.get(image.personId)?.name) || title(image.group);
  return { people, byId, gallery, groups, acts, docs, art, owner, members, match };
}

interface Facet {
  name: string;
  section: Section;
  onFile: (person: Person) => boolean;
  value: (person: Person) => string;
}
export const facets: readonly Facet[] = [
  { name: 'Lore', section: 'lore', onFile: p => !!p.docs.length, value: p => count(p.docs.length, 'source') },
  { name: 'Look', section: 'visual', onFile: p => !!p.look,
    value: p => p.look ? [title(p.look.status), p.look.approvedAt].filter(Boolean).join(' · ') : 'No verdict' },
  { name: 'Art', section: 'visual', onFile: p => !!p.images.length,
    value: p => p.draft?.files ? count(p.draft.files.length, 'image') + ' · Draft'
      : p.images.length ? count(p.images.length, 'image') : 'None on file' },
  { name: 'Voice', section: 'voice', onFile: p => !!p.voice,
    value: p => p.voice ? 'Cast' : p.voiceCount ? count(p.voiceCount, 'candidate') : 'None on file' },
];

// Only the write boundary decides whether a proposal differs from its source.
export const draftChanges = (source: CastPerson, changes: CastDraft): CastDraft => ({ ...source.draft, ...changes });

export const keyFirst = (files: string[], file: string) => [file, ...files.filter(f => f !== file)];
export const toggle = (files: string[], file: string) =>
  files.includes(file) ? files.filter(f => f !== file) : [...files, file];
