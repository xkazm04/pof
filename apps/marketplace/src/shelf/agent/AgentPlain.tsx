// The hand-over as plain text, for a page whose script did not run. The story pages' "#agent" links open the dialog
// (AgentDialog); without script they are plain links, and this is the part of the page they lead to.
import type { CSSProperties } from 'react';
import { PLUGIN_COMMANDS, startSentence } from './handoff';

const BOX: CSSProperties = { background: 'var(--paper)', color: 'var(--ink)', padding: '48px 5vw', fontSize: 18, lineHeight: 1.5 };
const COPY: CSSProperties = { margin: '12px 0 28px', padding: 16, border: '2px solid', fontFamily: 'monospace', fontSize: 16, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', userSelect: 'text' };

export function AgentPlain() {
  return (
    <noscript>
      <section id="agent" aria-labelledby="agent-plain" style={BOX}>
        <h2 id="agent-plain" style={{ fontSize: 32, lineHeight: 1.2, marginBottom: 12 }}>Start with an agent</h2>
        <p>Paste this into your AI coding agent, such as Claude Code or OpenAI Codex:</p>
        <p style={COPY}>{startSentence()}</p>
        <p>Using Claude Code? Add Poof as a plugin with these commands, one at a time:</p>
        <pre style={COPY}>{PLUGIN_COMMANDS.join('\n')}</pre>
      </section>
    </noscript>
  );
}
