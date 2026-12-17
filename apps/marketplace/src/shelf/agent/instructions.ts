// The onboarding files the agent dialog hands over (prototype studio.js `agents` and `instructions`),
// verbatim. Preview only: the first line is the literal POOF_REPO_URL and the text tells the agent to stop
// until that address is real.
import { POOF_REPO_URL } from '@m/content/facts';

/** What the dialog was opened from. A genre scene carries the genre; a spread carries its framework. */
export type AgentSource =
  | {
      readonly kind: 'genre';
      readonly framework: { readonly id: string; readonly name: string };
      readonly genre: { readonly name: string; readonly hook: string; readonly ask: string; readonly knows: readonly string[] };
    }
  | { readonly kind: 'framework'; readonly framework: { readonly id: string; readonly name: string } };

export interface AgentFile {
  readonly name: string;
  readonly file: string;
  readonly action: string;
  readonly icon: 'download' | 'copy';
}

export const AGENTS: readonly [AgentFile, AgentFile, AgentFile] = [
  { name: 'Claude Code', file: 'SKILL.md', action: 'Download skill', icon: 'download' },
  { name: 'OpenAI Codex', file: 'AGENTS.md', action: 'Download instructions', icon: 'download' },
  { name: 'Any agent', file: 'Copy prompt', action: 'Copy to clipboard', icon: 'copy' },
];

const HEADS = ['# Poof studio skill', '# Poof project instructions', 'Help me start a game with Poof.'] as const;
const FIRST = ['Use this skill when I ask to start a Poof game.', 'Work in the project folder I approve.', 'Check with me before changing my files.'] as const;

/** The text of file `i` (0 SKILL.md, 1 AGENTS.md, 2 the prompt), carrying the page's genre or framework. */
export function instructions(i: 0 | 1 | 2, source: AgentSource | undefined): string {
  const choice =
    source?.kind === 'genre'
      ? `Use the ${source.framework.name} framework for this ${source.genre.name.toLowerCase()} idea.\n${source.genre.hook}\nMy first direction — “${source.genre.ask}”\nRead these craft subjects before you build — ${source.genre.knows.join(', ')}.`
      : source?.kind === 'framework'
        ? `Choose ${source.framework.name} and agree on the ${source.framework.id === 'web-action' ? 'one move at the heart of a short run' : 'first choice and two consequences'} with me.`
        : 'Ask me to choose Decision story (one branching scene) or Web action (one short real-time run).';
  return `clone ${POOF_REPO_URL}

${HEADS[i]}

Preview only. Stop until I replace ${POOF_REPO_URL} with the published repository address.

${FIRST[i]} Clone into a new local folder and read the repository’s setup guide. Follow its documented steps to start the studio on my machine. Confirm it opens.

${choice}

Check that the framework is available. If pending, leave a design brief and stop. Otherwise load the project context and craft rules, build one playable scene, run it and report what you observed.`;
}

/** The label under the dialog's title naming what the handoff carries (`Racing · Web action`). */
export function directionLabel(source: AgentSource | undefined): string {
  if (!source) return '';
  return source.kind === 'genre' ? `${source.genre.name} · ${source.framework.name}` : source.framework.name;
}
