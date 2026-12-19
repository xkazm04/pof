// Opens the agent hand-off dialog from anywhere on a page that mounts <AgentDialog/> (the shelf, the
// Crate, Ink to Life). A window CustomEvent, so the caller needs no React context and no import of the
// dialog itself.
import type { HandoffContext } from './handoff';

export const OPEN_AGENT_EVENT = 'poof:open-agent';

export interface OpenAgentOptions {
  /** What the hand-off sentence carries: genre, framework, inspiration. Omit for the general sentence. */
  readonly source?: HandoffContext;
  /** Open with "What your agent will do" expanded. */
  readonly expanded?: boolean;
}

export function openAgent(options: OpenAgentOptions = {}): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<OpenAgentOptions>(OPEN_AGENT_EVENT, { detail: options }));
}

export type { HandoffContext };
