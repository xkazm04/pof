# Poof plugin

One skill, `poof-start`, that starts a new game with Poof: your agent sets up a light copy of
Poof, creates your game in its own folder from a genre starter, opens it so you can play it
first, and then shapes it with you through a few questions.

The steps themselves live in [`START.md`](https://github.com/xkazm04/pof/blob/master/START.md)
in the Poof repo. The skill tells your agent to read that file and follow it, so the plugin
never goes out of date when the steps change.

## Claude Code

Run these two commands inside Claude Code:

```
/plugin marketplace add xkazm04/pof
/plugin install poof@poof
```

Then ask for a game, for example "make me a horror game with Poof", or run `/poof:poof-start`.

From a terminal the same thing is:

```
claude plugin marketplace add xkazm04/pof --sparse .claude-plugin plugins
claude plugin install poof@poof
```

`--sparse` checks out only the plugin folders instead of the whole Poof repo.

To remove it again: `/plugin uninstall poof@poof`, then `/plugin marketplace remove poof`.

## Codex

Codex reads skills from `~/.agents/skills/<name>/SKILL.md`. Copy the `codex/poof-start` folder
from this plugin there:

```
mkdir -p ~/.agents/skills
cp -r plugins/poof/codex/poof-start ~/.agents/skills/
```

(Run this from a copy of the Poof repo, or download `plugins/poof/codex/poof-start/SKILL.md`
into `~/.agents/skills/poof-start/`.) Restart Codex, then ask it to make a game with Poof.

## Any other agent

You do not need the plugin. Copy the one sentence from "Start with an agent" on the Poof
marketplace and paste it into your agent; it points the agent at the same `START.md`.

## What the plugin does not include

No MCP server and no hooks. Poof's MCP tools come with the full studio, which START.md offers
later, once your game is running.
