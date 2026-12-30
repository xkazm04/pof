# What a reader and a look in the browser found in Series

Read on 30 December 2026: three readings of the whole change, and the pages filled with a series of three games. The document that says how it has to be is
[series.md](architecture/series.md); where it is silent, a point below says what holds, and the document is to say it afterwards. Look at each point in the code first. Mend
each that is a fault at its cause, with a test that fails without the mend; say which is none and why. Delete this file at the end.

## The canon and what is said of it (`src/lib/series/carry.ts`, `seriesWrites.ts`, `seriesRead.ts`)

1. **A side story changes what later main parts take as true.** "The children say shells for money", said by a side story, reads as the sentence that holds in part two.
   A side story gives nothing unless said: a stand may say `gives: true` (for a part whose place is `side`), and only then its new words hold for the parts after it. The same for `left out`.
   A part that is `other` neither takes nor gives: canon whose source is an `other` part is not expected of the main story.
2. **An agent can undo what the owner decided by writing the series anew.** `setSeries` by anybody but the owner may add parts at the end and change labels and words. Taking a part out, another order or
   another `place`, while there is fixed canon or a stand of the owner's that this would change, is refused (409) and asked in the Hall like a change to fixed canon.
3. **Making open canon fixed leaves an agent's `changed` in force**, and removing an entry and writing it anew brings its old stands back. When an entry becomes fixed, stands that change it wait for the owner: they read
   as `against`, with a sentence that says why, until the owner confirms them.
4. **The Hall asks, but nobody can answer there.** The question of a change to fixed canon shows only one sentence, and nothing for a change of `about`, `since` or `quote`. The owner sees what is there now and what is proposed, field by
   field, on the page of the series, and accepts or declines with one click each; accepting applies exactly that and closes the question, declining closes it and records it. When the canon changed since the proposal, accepting says so and changes
   nothing. An agent may propose a first canon the same way (`op: "proposeCanon"`, what the guide calls "propose, the owner confirms"); a proposal repeated while it waits is one question.
5. **One batch that changes the same fixed entry for several games asks only once**, about the last of them. Each change is asked.
6. **A node that cannot be read counts as evidence**, and a game Poof no longer knows still reads as `changed` or `left out` and passes its words on. What cannot be read is `against`, with that as its reason.
   A stand `kept` that names a node which is not there now is refused when it is written (400, naming the node); it reads `against` only when the node goes later.

## Rules and the brief (`src/lib/series/seriesRules.ts`, `src/lib/game-status/rules.ts`, `src/lib/game-net/brief.ts`)

7. **A departure is agreed and still reported as broken** by the plan and by the brief of a task (`checkListedRules`). It reads as departed, with its reason.
8. **`departRule` refuses the id that reading the rules gives** (`series~…`). It takes the id it is shown by, also when a rule of the game has the same one.
9. **Canon goes into a brief as it is**, without the hiding of paths that everything else in a brief gets.

## Work that carries over (`src/lib/series/takeOver.ts`, the route `status/write`)

10. **A link never comes back to life.** Copy A, which links to B, and then B in a second call: A's copy keeps B as "did not come along". When the target is there, later copying makes the link, also for copies made before.
11. **Where the proof was is lost.** The note of a part says where it was done, and names the files of its proof with the game they are in.
12. **Asked for a second time into another collection**, the answer names the collection asked for though the record lies in the first. It names where it is.
13. **`settleDrift` skips what every other write of a record does afterwards** (`writeImpact` in the route).
14. **The drift panel calls the last settled value "Original when carried over".** It is the original as it was when it was last compared.

## The pages, Find and the tool (`src/components/series`, `src/components/floor/find`, `tools/pof-mcp/src/tools/status.ts`)

15. **The head of a part gives four numbers.** The description asks for sentences: what it goes against and what was not said. Name the first two of each, and how many more.
16. **An event in "One world, in order" leads nowhere:** it changes the address and the page stays where it is. It opens the entry in the canon. A change of an event by a later part stands in the line at that later part, between the events there. The first
    100 are shown before all of the canon is read.
17. **Find under "This game" gives canon that neither comes from nor holds in the game.**
18. **`poof_status_write` can pass on `owner` and another `op`:** the branch of `setLore` and `setSurvey` spreads the document over the checked fields. The checked operation stands last, and `owner` never goes out.
19. **Nothing leads from a game's plan to the list of all series**, and an empty list does not say how a series begins.

## Documents and freshness

20. `project-status.md` leaves `departRule` out of its table of writes, `state-and-persistence.md` the tables `gs_series_rules` and `gs_rule_departures`.
21. No test says that a Floor Plan that was read before shows a change of the canon or of an inherited rule in all games of the series. Write it, and mend what it finds.
