// Opens the agent onboarding dialog from anywhere on a page that mounts <AgentDialog/> (the shelf, the
// Crate, Ink to Life). A window CustomEvent, so the caller needs no React context and no import of the
// dialog itself.
import type { AgentSource } from './instructions';

export const OPEN_AGENT_EVENT = 'poof:open-agent';

export interface OpenAgentOptions {
  /** What the handoff carries: a genre (scene) or a framework (spread). Omit for the general handoff. */
  readonly source?: AgentSource;
  /** Open with the instructions reader expanded (the prototype's "Read instructions"). */
  readonly expanded?: boolean;
}

export function openAgent(options: OpenAgentOptions = {}): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<OpenAgentOptions>(OPEN_AGENT_EVENT, { detail: options }));
}

export type { AgentSource };
