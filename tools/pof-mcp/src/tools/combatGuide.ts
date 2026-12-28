/**
 * The long part of the guide about the Combat lab, given on request: `poof_status_guide { topic: "combat" }`.
 * `COMBAT_EXAMPLE` is taken by the app's real writer and read back by the Combat lab's reader in
 * `src/__tests__/lib/game-status/combat-guide.test.ts`.
 */

export const COMBAT_EXAMPLE = {
  /** The file, saved by your test run in the game's folder. */
  file: 'reports/combat.json',
  content: {
    format: 'pof.combat/1',
    ranAt: '2026-12-01T20:00:00Z',
    limitSeconds: 30,
    middle: 'median',
    weapons: [{ id: 'bow', name: 'Long bow' }, { id: 'axe', record: 'weapons/axe' }],
    enemies: [{ id: 'rat' }, { id: 'knight', name: 'Knight' }],
    cells: [
      { weapon: 'bow', enemy: 'rat', seconds: 1.4, runs: 5 },
      { weapon: 'bow', enemy: 'knight', seconds: null, runs: 5 },
      { weapon: 'axe', enemy: 'rat', seconds: 0.8, runs: 5 },
    ],
  },
  /** The call that follows. */
  call: { op: 'recordCombat', id: 'arena', title: 'Every weapon against every enemy', file: 'reports/combat.json' },
};

export const COMBAT_GUIDE = `# The Combat lab

How long each weapon takes to kill each enemy, as the game itself MEASURED it. Poof calculates no time to kill and you type no numbers into a call: your game's test run writes a result file, you hand Poof the file, and Poof reads it every time.

## What to do
1. Make the game run the fights (headless is fine) and write the file in the game's folder, from the run, not by hand.
2. \`poof_status_write { gameId, op: "recordCombat", id, title, file, note? }\`. A run that was wrong: rewrite its file and the page follows. A file that is missing, in no known format or names something twice is refused. \`{ op: "removeCombat", id, reason }\` takes a test away.
3. **After a change to the game, keep the old run.** Write the new one to a NEW file and record it under a new \`id\`, with \`ranAt\` in both files, day and time: nobody can tell which of two runs of one day came first without it. The page compares each test with the one before it that has the same pairs (matched by \`id\`, so keep the ids of weapons and enemies) and shows the owner what is killed faster or slower. Keep the set-up the same, or say in the \`title\` what is different.
4. Check: \`poof_status_get { gameId, part: "combat" }\`, then with \`id\` for one weapon's or enemy's row.

## The format \`pof.combat/1\`, any engine
- \`weapons\`, \`enemies\`: \`{ id, name?, record? }\`, at most 200 each. \`record\` is \`<collection>/<id>\` of the game's records: the page and the link come from it. Without it an id or name is matched when exactly one weapon or enemy fits.
- \`cells\`: \`{ weapon, enemy, from?, seconds, runs? }\`. \`seconds: null\` means the enemy was still alive when \`limitSeconds\` ran out. A pair that was not measured is LEFT OUT: never write 0 or null for it.
- \`from\` is the side of the attack (\`front\`, \`rear\`), one grid each; give it on every cell or none.
- \`ranAt\`: when the run was. Without it Poof takes the commit that last changed the file, and without that shows no date.
- \`middle\`: \`median\` or \`mean\` of the runs.
When a weapon or enemy table changes after the run, the page says the numbers may be old: run it again (step 3).

## A small correct example
The file \`${COMBAT_EXAMPLE.file}\`:
\`\`\`json
${JSON.stringify(COMBAT_EXAMPLE.content)}
\`\`\`
Then \`poof_status_write { gameId, ...this }\`:
\`\`\`json
${JSON.stringify(COMBAT_EXAMPLE.call)}
\`\`\`
`;
