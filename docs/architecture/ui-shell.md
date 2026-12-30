# Pages and shared UI

The Floor Plan is the start page. The other pages open from it and lead back to it. How the
Floor Plan itself works is in [floor-plan.md](floor-plan.md).

| Page | What it is | Address | Code |
|---|---|---|---|
| `/` | the Floor Plan of one game | `?g=<game>&at=<place>` | `src/components/floor/` |
| `/voice` | takes to approve, parts to cast | `?g=<game>&from=<place>[&cast=<character>]` | `src/components/voice/` |
| `/art` | old picture rounds, to look at | `?g=<game>&from=<place>` | `src/components/art/` |
| `/series/[id]` | a series in story order, with its canon, events and record drift | `?part=<game>` or `?entry=<entry>` | `src/components/series/` |

There is no login, no settings page and no menu of pages. `/layout`, the Floor Plan's older address, redirects to `/` and keeps
its query (`next.config.ts`). `/story`, where the story map used to be, redirects to the Floor Plan's Story map of the game in `?g=`
(`at=story-map`), else to the plan. `/sim`, where the combat tables were, redirects to the Combat lab (`at=combat-lab`) in the
same way.

## Which game

`components/floor/home/FloorHome.tsx` opens the game in `?g=`, else the one opened last in this browser
(`floor/shell/currentGame.ts`), else the first one that can be read. `HomeNotice` speaks up when there is nothing to open: no game
yet, a game this Poof does not know, a folder that cannot be read, or a list that did not load. It offers a request to copy for
the owner's agent (it points at [bring-a-game-into-poof.md](../agents/bring-a-game-into-poof.md)) and a form that adds a
folder by hand (`POST /api/games`). Choosing another game rewrites the address in place, so Back does not undo it.

## When Poof does not answer

Where no answer came (the plan did not open, the list of games did not load, the Hall could not be read, and folded in the line
about old facts), `floor/shared/StartPoof` gives the command to copy, `npm run dev -- -p <the port of this page>`, run in
Poof's own folder, and the sentence for an agent ("Start Poof"). The page comes back with its Try again button. The first paint
("Opening the Floor Plan") carries a line with a reload link that CSS alone brings out after `UI_TIMEOUTS.floorReadSlow`, so it
works where no script has run and never shows on a normal start.

## The way back

`from` is a place as the Floor Plan's own address spells it. `src/lib/floor/pageBack.ts` reads it and gives the link its words:
back to the room, back to the Hall, or the Floor Plan. A malformed `from` is dropped, never an error.

## The page list, crashes and unknown addresses

`src/lib/shell/surfaces.ts` lists every page with its name and what a crash on it may truthfully say. `src/app/error.tsx` is the
only boundary of a whole page: it takes its words from there, promises something about unsent work only where that is true,
shows the same card as the Floor Plan's parts (`floor/shared/BrokenCard`) in the Floor Plan's look, and reads no store and no
game data. **Try again** draws the page anew, never by itself; **Open the Floor Plan** loads the plan of the game in `?g=`
without `at=`, which may be what broke. The technical text is folded away with a button that copies it for an agent.
`src/app/not-found.tsx` names the address that missed and leads to the plan. **A new page gets a row there in the same change.**
Inside the Floor Plan every layer, the header and the dialogs have their own boundary, so the page as a whole is left only for
what gets past them ([floor-plan.md](floor-plan.md), "A throw takes its part").

## Work rooms: Voice and Art

Voice is where only the owner may write; Art only shows old picture rounds. `openWorkroom` (`src/lib/workroom/openWorkroom.ts`) finds the game, the id
its stores are kept under, the place to go back to and the game's theme, before the page renders; a game without the room gets the
reason in words. `src/components/workroom/` holds the frame (`Workroom`) and the controls they share, the list on the side that Art
uses (`Roster`), and Voice's page token (`gate.ts`, see [runtime-patterns.md](runtime-patterns.md)) and unsent text
(`keptText.ts`). What the rooms do is in [game-workspaces.md](game-workspaces.md).

## Styling

- **The Floor Plan, Voice, Art and the crash and not-found pages** use the Floor Plan's tokens. `src/components/floor/tokens/tokens.ts` is the
  source; `node scripts/floor/gen-tokens.mjs` writes `tokens.generated.css` from it (`tokens.test.ts` fails when they differ).
  A game's own look comes over them: the theme that its agent stored in the game folder, applied by `tokens/applyTheme.ts`
  and `src/lib/workroom/themeStyle.ts`. `floor/shell/paint.ts` remembers it, so the next visit paints in it at once.
- **The app around them** (the body behind every page) uses the dark tokens of `src/app/globals.css`: grounds, borders,
  three text tones that all pass AA, three durations and the type scale.
- **Shared parts** are in `src/components/ui/`: `Button`, `Modal`, `Tooltip`, `Noted`, `EmptyState`, `InlineErrorRetry`,
  `LoadingRow`, `StatusTag`, `MeterBar`, `MicroLabel`, `TabBar`, and the two popover hooks. Look there before building one.
- **Motion** honours the system's reduced-motion setting: CSS in `globals.css`, framer-motion through `AppMotionProvider`. An endless
  pulse of opacity or colour must read `useReducedMotion` itself; the provider does not stop it.
- ESLint holds the rules: no colour literal outside the token files, no text under 12 px, no alpha glued to a colour string
  (`poof/no-glued-alpha`), and in `src/**/floor/**` these are errors, not warnings.

## Finding a component

`npm run dev:inspect` starts the app with source positions on every element. Press `;` then `i`: right-click copies
`src/...:LINE` of the component, Alt + right-click the innermost element, Esc leaves. Normal `npm run dev` and builds carry
none of it (`src/app/_dev-inspector/`, `scripts/dev-inspector/`).
