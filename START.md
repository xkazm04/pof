# START.md: start a new game with Poof

**For an AI coding agent.** Your user pasted a sentence like *"Set up Poof from https://github.com/xkazm04/pof by
following START.md, then start my {genre} game with the {framework} starter, inspired by {showcase title}."* (or
*"...then help me pick one of its 16 game starters."*). This file is everything you need. You do not need any other
file to finish it.

- **What it does:** fetches a light copy of Poof, creates the user's game in its own folder from a genre starter,
  opens it in the browser so the user plays it, then reshapes it with the user, one question at a time.
- **How long:** about a minute from a fresh machine to a playable game (the download and install take about 20 to
  40 seconds on a good connection).
- **What it installs, and where:**
  - the light copy of Poof in `~/poof` (only the `standard/` and `docs/knowledge/` folders: about 40 MB to download,
    most of it the art of the 16 starters, plus about 320 MB of npm packages in `~/poof/standard/node_modules`);
  - the user's game in `~/poof-games/<name>`, with its own git history.
  - Nothing else. No system software, no global npm packages.

## Binding rules (read these first)

1. **The game lives in its own folder** (`~/poof-games/<name>`). Never edit, add or delete files inside the Poof copy
   (`~/poof`). `poof-start` refuses to create a game inside it.
2. **The user plays first.** After the game opens, change nothing until the user has played it and told you what
   they want.
3. **If something fails, stop.** Show the user the exact error and the step it came from. Do not improvise a
   different setup (no other folder, no other package manager, no global installs, no `sudo`).
4. **Do not install system software silently.** If git or Node is missing, tell the user what to install and wait.
5. **Ask one question at a time**, and only about things the user can see change.
6. **The game stays original.** "Inspired by" a showcase game means its mood, pace and look. Never copy names,
   characters, art or levels of an existing game.

## 1. What you will do, and what the user sees

1. Check that git, Node and npm are there (step 2).
2. Fetch the light copy of Poof into `~/poof` (step 3).
3. Pick the starter for the user's genre (step 4).
4. Create the game and open it: the user sees a small, finished game in the browser, about a minute after they
   pasted the sentence (step 5).
5. The user plays. Then you shape the game with up to 5 short questions, and the user reloads and sees each change
   (step 6).
6. Later, if the user wants more (characters, story, assets, tests, publishing), offer the full Poof studio (step 7).

## 2. Requirements check

Run these and read the versions:

```
git --version
node --version
npm --version
```

- **git**: any recent version. Missing: ask the user to install it from https://git-scm.com/downloads.
- **Node 22.18 or newer** (Node 24 LTS is the safe choice). Poof runs its TypeScript files directly with Node, which
  needs 22.18+. Older or missing: ask the user to install Node 24 LTS from https://nodejs.org.
- **npm** comes with Node.

If anything is missing or too old, stop here, tell the user exactly what to install, and wait for them.

## 3. Fetch the light copy

If `~/poof` already exists, ask the user before you touch it: if it is an earlier light copy of Poof, run
`git pull` in it and go on to `npm install`; otherwise ask for another folder.

**bash / zsh (macOS, Linux, Git Bash):**

```
git clone --depth 1 --filter=blob:none --sparse https://github.com/xkazm04/pof ~/poof
cd ~/poof
git sparse-checkout set standard docs/knowledge
cd standard
npm install --no-audit --no-fund
```

**PowerShell (Windows):**

```
git clone --depth 1 --filter=blob:none --sparse https://github.com/xkazm04/pof "$HOME\poof"
cd "$HOME\poof"
git sparse-checkout set standard docs/knowledge
cd standard
npm install --no-audit --no-fund
```

The clone downloads only what the light start needs. The install takes about 20 seconds.

## 4. Pick the starter

The starters are listed in `~/poof/standard/starters/index.json`. Each entry has a `genre` id, a `title`, a one-line
`pitch`, a `framework` and a `status`.

- **Map the user's genre to a `genre` id.** "Racing", "kart" and "car game" are `racing`; "visual novel" is
  `visual-novel`; "turn-based tactics" is `tactics`; and so on. The {framework} in the user's sentence
  (`web-action` or `decision-story`) must match the entry's `framework`; if it does not, trust the genre and say so.
- **No match, or unclear, or the user asked to pick:** show the user the titles with their pitches (one per line) and
  let them choose. Do not choose for them.
- **`status` is `pending`:** that starter is not ready yet. Tell the user, and offer the ready ones (`status:
  "ready"`). If none is ready, say so and stop.

## 5. Create the game and open it

From `~/poof/standard`, in bash or PowerShell:

```
node packages/start/src/cli.ts <genre> --name "<the user's title, or the genre's title>"
```

(`npm run start-game -- <genre> --name "..."` does the same in bash.) It copies the starter to
`~/poof-games/<name>`, writes the game's `pof.game.json`, makes the first git commit there, and starts the player.
It prints the game folder, a local URL (`http://127.0.0.1:4519/` unless that port is busy), and
"Play it first. Then tell your agent what to change."

- **The player keeps running** until Ctrl+C. Start the command as a background process if your tool can (it stops
  when your session ends). If your tool cannot keep a process running, add `--no-play`, and ask the user to run the
  play command it prints in a terminal of their own.
- **Open the printed URL** in the user's browser if you can; otherwise give it to them to click.
- **The user plays first.** Change nothing yet. Wait until they tell you what they think.

Exit codes: `0` created; `1` bad arguments; `2` unknown genre (it prints the list); `3` the starter is not ready yet;
`4` the game folder was refused (it exists and is not empty, or it is inside `~/poof`): pick another `--name` or
`--dir`; `5` the starters list is broken; `6` the game was created but the player did not start (it prints why and
the command to retry).

To play again later: `node ~/poof/standard/packages/engine-play/src/cli.ts ~/poof-games/<name>`.

## 6. Shape it with the user

Read these first, in this order:

1. The game's `SHAPE.md` (in the game folder): which file and which key changes what (hero, goal, look,
   difficulty, twist), and what needs code. `theme.json` holds every value a user is likely to want changed.
2. The genre playbook and the mechanics guide closest to the genre. The marketplace genre ids do not match the file
   names one to one; use this table, and when a genre is not in it, choose by the game's main verb (talk and choose,
   fight, race, plan):

| Genre id | Playbook in `docs/knowledge/genres/` | Mechanics guide in `docs/knowledge/mechanics/` |
|---|---|---|
| visual-novel, dating-sim, story-rpg | decision-hero-story.md | narrative-choice.md |
| detective, horror | decision-hero-story.md | adventure-immersive.md, narrative-choice.md |
| survival | decision-hero-story.md | strategy-4x.md (resources), fundamentals.md |
| strategy | browser-strategy.md, hex-tbs.md | strategy-4x.md |
| tabletop-rpg | mm-dnd-rpg.md | crpg-party.md |
| crpg | crpg-fallout.md | crpg-party.md |
| jrpg | jrpg.md | jrpg.md |
| tactics | hex-tbs.md, battle-chess.md | tactics-cards.md |
| shooter, mech | mech-shooter.md | shooter-action.md |
| racing | wasteland-racing.md | racing-vehicular.md |
| roguelite | browser-arpg.md | arpg-soulslike.md |
| platformer | (none) | fundamentals.md, adventure-immersive.md |

Then ask **up to 5 short questions, one at a time**. Each one is about something the user will see change: the
hero, the goal, the look, the difficulty, a twist. Offer two or three concrete options and accept any answer. After
each answer:

1. Edit `theme.json` (or the code, when `SHAPE.md` says the change needs code). Keep the change small.
2. Ask the user to reload the page and look.
3. Commit in the game's folder: `git add -A` and `git commit -m "<what changed>"` (inside the game folder only,
   never in `~/poof`).

If the user says it is good, stop asking. Five questions is a limit, not a goal.

## 7. When the user wants more

The full Poof is a local web app: the Floor Plan of the game, with its areas, characters, story and assets, what is
decided and what waits for the user. You go on building the game; Poof shows it and takes the user's decisions. It needs
the full install (about 1.5 GB). Offer it only when the user asks for more than reshaping. To turn the light copy into a full
one, from `~/poof`:

```
git sparse-checkout disable
npm install
```

(`git sparse-checkout disable` downloads the rest of the repository; without git-lfs installed, the marketplace
pictures stay as small placeholder files, which the studio does not need.) Then follow
`docs/agents/bring-a-game-into-poof.md` in `~/poof`: the user starts the studio in their own terminal, and you
register the game folder with it.

## 8. Remember

- **The game lives in its own folder** (`~/poof-games/<name>`, its own git). **Never edit files inside the Poof copy
  (`~/poof`).**
- The user plays first; then one question at a time.
- **If something fails, show the user the exact error and the step. Do not improvise a different setup.**
