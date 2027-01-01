/**
 * The long part of the guide about the Story map, given on request: `poof_status_guide { topic: "story" }`.
 * `STORY_EXAMPLE` is written by the app's real writer and read back by the Story map's reader in
 * `src/__tests__/lib/game-status/story-guide.test.ts`.
 */

export const STORY_EXAMPLE = {
  collection: 'quests',
  label: 'Quests',
  one: 'Quest',
  group: 'story',
  parts: ['Written', 'In game'],
  records: [
    {
      id: 'lamp-oil', name: 'Oil for the lamp', summary: 'Mara needs oil before the storm and the only barrel is on the wreck.',
      data: { act: 'Act 1', place: 'The pier', storyline: 'Mara', needs: [], steps: ['Talk to Mara', 'Row to the wreck', 'Bring the barrel back'] },
      parts: { Written: { state: 'done' } },
    },
    {
      id: 'first-light', name: 'First light', summary: 'The lamp is lit and a ship answers. Answer it or stay dark.',
      data: { act: 'Act 1', place: 'The lighthouse', storyline: 'Mara', needs: ['lamp-oil'], choice: true, steps: ['Fill the lamp', 'Watch the sea', 'Answer the ship or not'] },
      parts: { Written: { state: 'partial', note: 'The answer scene has no lines yet.' } },
    },
  ],
};

export const STORY_GUIDE = `# The Story map

One board of every quest of a game: places down, acts across, with what each quest needs first. The owner reads it at 200 quests and more, so keep names short and words few. Poof guesses nothing: a fact you do not record shows as not recorded.

## Where quests come from
- The collection \`quests\` (\`setRecords\`), and any other collection where a record's \`data\` has both \`act\` and \`needs\` (then every record of it is a quest).
- Quest files Poof already reads, the beats of the recorded acts (the main story, \`setProduction { acts }\`) and a story imported with \`pof_story_import\`, whose \`project\` must be the game's id. An import adds links and choices to quests it names (\`realises[].entityId\`, else the same id); its own quests show only when nothing else has one.

## A record's \`data\`
- \`act\`: the act's id or name, as in the recorded acts. Their order comes from \`setProduction { acts }\`; without it only from a number in the name ("Act 2"). An act with neither is shown as having no recorded place, and no need of a later act is reported for it.
- \`place\`: where it happens, one short name. The rows of the board.
- \`storyline\`: whose quests belong together, usually one person.
- \`needs\`: quests that all come first: ids of the same collection, or \`<collection>/<id>\`. Write \`[]\` when nothing does, so it does not read as not recorded.
- \`after\`: the same form, when any ONE of them leads here.
- \`steps\`: what happens, in order: at most 12 short lines are shown.
- \`choice\`: true when the player chooses something.
\`name\` is the quest's title and \`summary\` one or two sentences (400 characters are shown). How far it is comes from \`parts\` or \`state\`, as for any record; you never mark your own work proven.

## Saying a quest ran in the game
For a quest Poof reads from quest files, after a test played it: \`poof_status_write { gameId, op: "addEvidence", quest: "<quest id>", name, passed, runRef }\`, with \`quest\` in place of \`dimension\`. \`runRef\` is the check file the run wrote (\`pof.evidence/1\` with \`counts\` and the commit the game is at), in the game's folder or Poof's: a pass it shows reads as done, any other pass as reported, a failed run as partial. The newest result speaks, so record failures too. What the report says it stubbed is yours to tell the owner: Poof does not read it.

## What the map reports
A need of a quest in a later act, quests that wait for each other in a circle, a need that names nothing, and what the story check finds in an import. Check after writing: \`poof_status_get { gameId, part: "story" }\`, then with \`id\` for one quest, what it needs and what it opens.

## A small correct example
\`poof_status_write { gameId, op: "setRecords", ...this }\`
\`\`\`json
${JSON.stringify(STORY_EXAMPLE)}
\`\`\`
`;
