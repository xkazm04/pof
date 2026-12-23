// "What Poof does" on desktop: The Crate (contest poof-what-scroll-r2, winner A/1), lifted from the prototype.
// Phones and devices without WebGL2 are sent to Ink to Life (/what-poof-does/phone/) by the inline script that
// opens the page, before the Crate's script or art loads. See src/crate/ and PROVENANCE.md.
import type { Metadata, Viewport } from 'next';
import { pageMeta } from '@m/content/meta';
import { AgentDialog } from '@m/shelf/agent/AgentDialog';
import { CrateMarkup } from '@m/crate/CrateMarkup';
import { CrateStage } from '@m/crate/CrateStage';
import { SPLIT_SCRIPT } from '@m/crate/deviceSplit';
import '@m/crate/crate.css';

export const metadata: Metadata = pageMeta({
  title: 'What Poof does: one crate, six chapters',
  description:
    'What Poof does, told in one picture that changes as you scroll: your AI agent unpacks a crate, the crate becomes a plan, the plan becomes a game, and the game ships.',
  image: { src: '/art/shelf/action.webp', alt: 'A drawn action scene, the cover of Poof' },
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function WhatPoofDoes() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: SPLIT_SCRIPT }} />
      <div className="crate">
        <CrateMarkup stage={<CrateStage />} />
      </div>
      <AgentDialog />
    </>
  );
}
