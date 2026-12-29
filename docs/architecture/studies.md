# Studies of the design

A game's design outgrows what anybody holds in their head. A **study** reads all of it and says one thing about it, for the owner
on a page and for an agent through `poof_study_get`. It changes nothing and asks no model.

| Study | Says | Document |
|---|---|---|
| `book` | the whole design as one document, in the order somebody reads it | [book](studies/book.md) |
| `loose-ends` | what is named and not there, what is there twice, what leads nowhere | [loose ends](studies/loose-ends.md) |
| `balance` | the numbers of a collection beside each other, and the ones that stand out | [balance](studies/balance.md) |
| `since` | what was added, changed and decided since a day, and what it touches | [since](studies/since.md) |

## How one is built

- `src/lib/studies/world.ts`: `StudyWorld`, all a study is given: the [game net](game-net.md) (`nodes`, `edges`, `lost`), the records whole, the
  history, and `now`. It is plain data. `read.ts` makes it, on the server.
- `src/lib/studies/<id>/study.ts` exports `study: Study`, a pure function of that world and what the address asks for. It throws
  `StudyAsk` with a sentence for the person when that makes no sense. `all.ts` names the four.
- `GET /api/games/<game>/study/<id>` answers with what the function returns.
- `src/components/studies/<id>/Page.tsx` draws the answer. The frame around it (`StudiesRoom.tsx`) reads, and says when it is reading, when
  that failed and with what. The page is given `data`, `busy`, and `ask({ name: value })`, which asks again; it says itself
  when there is nothing to show. The rooms are `studies` and `study-<id>`.
- Its look is the one of the pages beside the rooms: `src/components/floor/shared/Page.module.css` (`sums`, `list`, `found`, `facts`, `say`), and a CSS
  module of its own for what is not there, in tokens only. A node's name is a link where the node has an `href` (`NetDoor` in
  `src/components/floor/net/GameNet.tsx`). It works on a phone (390 px) and with the keyboard, and stays quick with 2,000 rows.

**A study knows of no other.** It changes files only in its two folders, its tests (`src/__tests__/lib/studies/<id>.test.ts`,
`src/__tests__/components/studies/<id>.test.tsx`) and its document. What is shared stands already.
