# Recipes

A recipe is the plan an agent follows when it works one of the owner's thoughts (a new character, a
quest, a gameplay idea, a device to support). It is data, never code: a `pof.recipe/1` file, parsed
by `RecipeSchema` in `@pof-std/contracts` (`standard/packages/contracts/src/dispatch.ts`).

```
recipes/<kind>.json     Poof's default for one kind: character, quest, gameplay, device
```

The kind `other` has no default: the agent plans it as part 0 of the thought.

## What a recipe holds

- **Parts**, in order. Each part lists what it **produces**: items of type `text`, `image`, `audio`,
  `file` or `production`, each with a one-line `brief` saying what to make.
- A part's **gate**: `review` stops the run and shows the part to the owner; `auto` lets the next part
  start at once. `budgetTurns` bounds the agent's turns in a part (default 40); hitting it stops the
  thought and asks the owner.
- An item's **pick**: `pick: n` asks for n variants, shown in Decision Studio for the owner to choose.
- **apply.gates**: shell commands run in the thought's worktree before its branch merges into the
  game. All must exit 0; a red gate keeps the branch and opens a problem.

## How a game overrides a default

The first thought of a kind in a game starts with part 0, "Fit the recipe": the agent reads the
default and the game, adapts the parts and briefs to the game's tools and formats, fills
`apply.gates` with the game's own checks, and submits it with `setRecipe`. When the owner approves,
Poof saves it as `<game root>/poof/recipes/<kind>.json`, and every later thought of that kind in that
game uses it without a fit. The game's file always wins over the default here; edit it in the game's
repo like any other file.

## Rules

1. **The last part ends in review.** The schema refuses a recipe whose last part is `auto`; nothing
   merges into a game without the owner seeing it.
2. **Pick only where a human choice matters.** Use `pick` for taste (a look, a voice), not for work
   the agent can judge itself; every variant costs a generation and the owner's time.
3. **Gates are the game's own checks.** `apply.gates` runs the commands the game already has (its
   tests, lint, validators). The defaults ship with none because Poof cannot know them; the fit fills
   them in. Never add a check that exists only for Poof.
4. **Briefs are one line and game-agnostic.** A default names no game, engine or character. Tell the
   agent to use the game's existing tools and, when a tool is missing, to say so in the item instead
   of inventing output.
