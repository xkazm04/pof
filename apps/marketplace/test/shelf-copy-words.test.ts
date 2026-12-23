// The shelf's words for a visitor who never heard of Poof: no insider terms with nothing near them, no
// placeholder address in visible text, no "open source" stated as a present fact (it is planned), and the
// decision techniques stay unnamed. The repository address reaches the page only through the hand-off sentence
// (src/shelf/agent/handoff.ts), never as a literal in a page.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const files = {
  cover: read('../src/shelf/cover/Cover.tsx'),
  back: read('../src/shelf/BackCover.tsx'),
  mast: read('../src/shelf/Masthead.tsx'),
  copy: read('../src/shelf/content/copy.ts'),
  spread: read('../src/shelf/make/Spread.tsx'),
  scenes: read('../src/shelf/layers/scenes.tsx'),
  dialog: read('../src/shelf/agent/AgentDialog.tsx'),
  layout: read('../app/layout.tsx'),
};
const visible = Object.values(files).join('\n');

describe('shelf copy for a first-time visitor', () => {
  it('shows no placeholder address in visible text', () => {
    for (const [name, src] of Object.entries(files)) expect(src, name).not.toMatch(/POOF_REPO_URL/);
  });

  it('never states "open source" as a present fact', () => {
    expect(visible).not.toMatch(/open[- ]source/i);
  });

  it.each([/one question at a time/i, /you click(?:,)? and the agent applies/i, /drafts? becomes? ink/i, /one question per/i])(
    'never names the decision technique: %s',
    (re) => { expect(visible).not.toMatch(re); },
  );

  it.each([/craft judges/i, /genre packs/i, /Provenance recorded/i, /broker frame/i, /Studio key art/i, /Stage A of a prototype/i])(
    'drops the insider phrase: %s',
    (re) => { expect(visible).not.toMatch(re); },
  );

  it('names what an agent is in the dialog, and hands over one sentence instead of files', () => {
    expect(files.dialog).toMatch(/AI coding agent \(such as Claude Code or OpenAI Codex\)/);
    expect(files.dialog).not.toMatch(/SKILL\.md|AGENTS\.md|download/i);
    expect(visible).not.toMatch(/isn[’']t published|not published yet|nothing installs/i);
  });

  it('uses no em dash in a rendered line or in the showcase data', () => {
    const lines = visible.split('\n').filter((l) => !/^\s*(?:\/\/|\*|\/\*|\{\/\*)/.test(l)).join('\n');
    expect(lines).not.toMatch(/—/);
    expect(read('../data/showcase.json')).not.toMatch(/—/);
  });

  it('uses the leaves-the-site arrow only for links that leave the site', () => {
    expect(files.mast).not.toMatch(/name="external"/);
  });

  it('keeps the owner\'s product words', () => {
    expect(files.copy).toMatch(/Know-how|Decision story|Web action|Poof/);
  });
});
