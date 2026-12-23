// "What Poof does" for phones and for desktops without WebGL2 (the Crate at /what-poof-does/ sends them here):
// Ink to Life, src/ink. The onboarding dialog is the shelf's, opened by the page's "Ask your agent" links.
import type { Metadata, Viewport } from 'next';
import { pageMeta } from '@m/content/meta';
import { getPlatform } from '@m/data/load';
import { InkPage } from '@m/ink/InkPage';
import { AgentDialog } from '@m/shelf/agent/AgentDialog';
import { COLORS } from '@m/tokens';

export const metadata: Metadata = pageMeta({
  title: 'What Poof does · Poof',
  description:
    'What Poof does, drawn: your agent unpacks Poof, maps your game, builds it step by step, tests it and ships it. Free, on your own machine.',
  image: { src: '/art/shelf/action.webp', alt: 'A drawn action scene, the cover of Poof' },
});

export const viewport: Viewport = {
  themeColor: COLORS.paper,
  viewportFit: 'cover',
};

/** The two frameworks Poof is building, by name (the close reading of "Make it move" names them). */
const frameworks = getPlatform()
  .frameworks.filter((f) => f.id !== 'more')
  .map((f) => f.name);

export default function WhatPoofDoesPhone() {
  return (
    <>
      <InkPage frameworks={frameworks} />
      <AgentDialog />
    </>
  );
}
