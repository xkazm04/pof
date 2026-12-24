# Pages and shared UI

Poof has five pages. The Floor Plan is the start page; the other four are opened from it and lead back to it. How the
Floor Plan itself works is in [floor-plan.md](floor-plan.md).

| Page | What it is | Address | Code |
|---|---|---|---|
| `/` | the Floor Plan of one game | `?g=<game>&at=<place>` | `src/components/floor/` |
| `/voice` | takes to approve, parts to cast | `?g=<game>&from=<place>[&cast=<character>]` | `src/components/voice/` |
| `/art` | old picture rounds, to look at | `?g=<game>&from=<place>` | `src/components/art/` |
| `/sim` | the combat lab: a game's own tables, time to kill, arena sessions | `?g=<game>&from=<place>` | `src/components/sim/` |
| `/story` | the story map | `[?g=<game>&from=<place>]` | `src/components/story/` |

There is no login, no settings page and no menu of pages. `/layout`, the Floor Plan's older address, redirects to `/` and keeps
its query (`next.config.ts`).

## Which game

`components/floor/home/FloorHome.tsx` opens the game in `?g=`, else the one opened last in this browser
(`floor/shell/currentGame.ts`), else the first one that can be read. `HomeNotice` speaks up when there is nothing to open: no game
yet, a game this Poof does not know, a folder that cannot be read, or a list that did not load. It offers a request to copy for
the owner's agent (it points at [bring-a-game-into-poof.md](../agents/bring-a-game-into-poof.md)) and a form that adds a
folder by hand (`POST /api/games`). Choosing another game rewrites the address in place, so Back does not undo it.

## The way back

`from` is a place as the Floor Plan's own address spells it. `src/lib/floor/pageBack.ts` reads it and gives the link its words:
back to the room, back to the Hall, or the Floor Plan. A malformed `from` is dropped, never an error.

## The page list, crashes and unknown addresses

`src/lib/shell/surfaces.ts` lists every page with its name, one line about it, whether it opens without a game, and what a
crash on it may truthfully say. `src/app/error.tsx` is the only error boundary: it takes its words from there, promises
something about unsaved work only where that is true, and never tries again by itself. `src/app/not-found.tsx` offers the pages
that open without a game. **A new page gets a row there in the same change.** Inside the Floor Plan a record or a room
that throws is held by `SurfaceBoundary` (`floor/l2/SurfaceBoundary.tsx`), so the plan goes on working.

## Work rooms: Voice and Art

Voice is where only the owner may write; Art only shows old picture rounds. `openWorkroom` (`src/lib/workroom/openWorkroom.ts`) finds the game, the id
its stores are kept under, the place to go back to and the game's theme, before the page renders; a game without the room gets the
reason in words. `src/components/workroom/` holds the frame (`Workroom`) and the controls they share, the list on the side that Art
uses (`Roster`), and Voice's page token (`gate.ts`, see [runtime-patterns.md](runtime-patterns.md)) and unsent text
(`keptText.ts`). What the rooms do is in [game-workspaces.md](game-workspaces.md).

## The combat lab

The server renders `/sim` with its first read in it (`serveCombatLab`); the browser reads again through
`GET /api/games/<game>/combat-lab` every 20 seconds (`UI_TIMEOUTS.combatLabPoll`) while the page is open. It only reads.

## The story map

`/story` draws the campaign of a game whose quests are packages (its data id is `gtai`), else a graph imported as `pof.storygraph/1`
([storygraph-standard.md](storygraph-standard.md)). The drawing is an orrery (`src/lib/story/orrery/`). A graph with choices can be
walked by a story engine (`POST /api/story/walk`), and the result is drawn over the map.

## Styling

- **The Floor Plan, Voice, Art and the combat lab** use the Floor Plan's tokens. `src/components/floor/tokens/tokens.ts` is the
  source; `node scripts/floor/gen-tokens.mjs` writes `tokens.generated.css` from it (`tokens.test.ts` fails when they differ).
  A game's own look comes over them: the theme that its agent stored in the game folder, applied by `tokens/applyTheme.ts`
  and `src/lib/workroom/themeStyle.ts`. `floor/shell/paint.ts` remembers it, so the next visit paints in it at once.
- **The app around them** (`/story`, the error and not-found pages) uses the dark tokens of `src/app/globals.css`: grounds, borders,
  three text tones that all pass AA, three durations and the type scale. `npm run check:tokens` keeps its status colours
  related to those of `src/lib/chart-colors.ts`.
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
