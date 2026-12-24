/**
 * The long part of the guide about the story world (`pof.lore/1`), given on request:
 * `poof_status_guide { topic: "lore" }`. `LORE_EXAMPLE` is written by the app's real writer in
 * `src/__tests__/lib/game-status/lore-guide.test.ts`, which also checks the words below against the contract.
 */

const facet = (state: string) => ({ state });

export const LORE_EXAMPLE = {
  asOf: '2026-01-31T12:00:00.000Z',
  sourceRoots: { game: 'the game\'s folder' },
  characters: [{
    id: 'mara', name: 'Mara', kind: 'protagonist',
    docs: [{ doc: 'game/docs/story.md:3', status: 'draft', tag: 'story notes' }],
    facets: {
      identity: { state: 'done', source: 'game/docs/story.md:5', excerpt: 'Mara keeps the lighthouse.' },
      backstory: facet('unknown'), motivation: facet('unknown'), voice: facet('unknown'), relationships: facet('unknown'),
      secret: { state: 'missing', note: 'The notes say it is still open.' }, appearances: facet('unknown'), look: facet('unknown'),
    },
    mentions: { events: ['storm'], places: [], threads: [] },
  }],
  places: [],
  timeline: [{
    order: 1, id: 'storm', label: 'The storm puts the lamp out', act: 'prologue', orderBasis: 'explicit', state: 'written',
    characters: ['mara'], places: [], source: 'game/docs/story.md:9', excerpt: 'That night the lamp went out.',
  }],
  factions: [],
  threads: [],
  gaps: [{ id: 'mara-secret', kind: 'open-decision', title: 'What Mara is hiding is not decided', about: { characters: ['mara'] }, evidence: [{ source: 'game/docs/story.md:14' }] }],
  sources: [{ file: 'game/docs/story.md', citations: 3, role: 'Story notes' }],
};

export const LORE_GUIDE = `# The game's story world (pof.lore/1)

It says how much of the story is WRITTEN in the game's documents, not what is built. Write only what a document says.

## Sections (all required in setLore; an empty list is fine)
- \`characters\`: \`{ id, name, kind, faction?, l1?, docs, facets, mentions: { events, places, threads } }\`; facets: identity, backstory, motivation, voice, relationships, secret, appearances, look.
- \`places\`: \`{ id, name, kind, acts, factions, facets, mentions: { events, characters }, l1?, proposal? }\`; facets: description, history, who, look, events, map.
- \`timeline\`: story events, \`{ order, id, label, act, orderBasis: explicit|source-order|inferred, state: written|outlined|missing, characters, places, source, excerpt? }\`. Nothing is dated.
- \`factions\`: \`{ id, name, leader?, territory, members, facets }\`; facets: identity, goal, relations.
- \`threads\`: setups and payoffs, \`{ id, label, flags: [protectedCanon|proposal|open|conflict], setup: [evidence], payoff: [evidence], payoffState: written|outlined|missing, payoffEvents, characters }\`.
- \`gaps\` (holes): \`{ id, kind, title, about?: { characters?, places?, timeline?, threads? }, evidence: [evidence], note? }\`; no \`about\` means the whole game.
- \`sources\`: the files read, \`{ file, citations, role }\`. \`asOf\`: when you read them (ISO instant). Poof works out every count and score: send none.

## States
Every facet of every entry is given: \`{ state, source?, excerpt?, note? }\`. \`done\` written, \`partial\` started, \`missing\` a document says it is open or a slot is empty, \`unknown\` nothing you read covers it. \`unknown\` is never \`missing\`.

## Sources
\`<root>/<path>:<line>\` or \`<root>/<path>:<from>-<to>\`, the root a key of \`sourceRoots\`; or \`status:<path into the status snapshot>\`. Evidence is \`{ source, excerpt? }\`, the excerpt the words quoted.
Refused: a \`done\` or \`partial\` facet without a source; a \`written\` event without a source and an excerpt; an id used twice in a section; a hole about an id that is in no section. Other ids that lead nowhere are kept and named back.

## Kinds of hole
unwritten (the story needs it and no one wrote it), unmeasured (nothing covers it), measured-missing (a document says it is missing), conflict (two documents disagree), stale (a document is out of date). Two wait for the owner: open-decision (they must choose) and unapproved (a draft waits for their approval).

## Document statuses (\`characters[].docs[].status\`)
\`owner-approved\`, \`design\`, \`game data\`, \`draft\`, \`proposal\`. Anything else is shown in its own words and claims nothing. Say \`owner-approved\` only for what the owner approved; you never approve your own draft.

## Changing it
Once lore is stored, do not send it all again. \`{ op: "changeLore", lore: { asOf, characters?, places?, timeline?, factions?, threads?, gaps?, sources?, remove?: { <section>: [ids] } } }\`: an entry you send replaces the stored one with the same id whole, a new id is added, everything you do not name stays. A hole that is filled: remove it, and send the entries that now have the text. The same checks run on the result. \`setLore\` is for the first write, a full re-read, or a stored document that can not be read.
Read back with \`poof_status_get { gameId, part: "lore" }\` (ids and open holes), then \`section\` (entries), then \`section\` and \`id\`: one entry ready to edit and send.

## A thought about the lore
When \`records.report\` of a thought is \`lore\`, its ids are \`<type>:<id>\` entries of the lore (cast, place, faction, thread, event, hole). Read each, send only those with \`changeLore\`, and remove a hole its owner settled.

## A small correct document
\`poof_status_write { gameId, op: "setLore", lore: <this> }\`
\`\`\`json
${JSON.stringify(LORE_EXAMPLE)}
\`\`\`
`;
