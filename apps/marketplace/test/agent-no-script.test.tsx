// Without script the story pages are plain HTML: every link within the page has to lead to a part that is there.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CrateMarkup } from '@m/crate/CrateMarkup';
import { InkPage } from '@m/ink/InkPage';
import { PLUGIN_COMMANDS, startSentence } from '@m/shelf/agent/handoff';

const PAGES = {
  'the crate': () => renderToStaticMarkup(createElement(CrateMarkup, { stage: null })),
  'the phone story': () => renderToStaticMarkup(createElement(InkPage, { frameworks: [] })),
};
const text = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');

describe.each(Object.entries(PAGES))('%s without script', (_name, html) => {
  it('the agent links lead to the sentence and the plugin commands', () => {
    const page = html();
    expect(page).toContain('href="#agent"');
    expect(page.match(/ id="agent"/g) ?? []).toHaveLength(1);
    const part = page.slice(page.indexOf(' id="agent"'));
    expect(text(part)).toContain(startSentence());
    for (const c of PLUGIN_COMMANDS) expect(text(part)).toContain(c);
  });

  it('keeps it out of a page whose script runs, where the dialog answers', () => {
    const at = html().indexOf(' id="agent"');
    const before = html().slice(0, at);
    expect(before.lastIndexOf('<noscript>')).toBeGreaterThan(before.lastIndexOf('</noscript>'));
  });
});
