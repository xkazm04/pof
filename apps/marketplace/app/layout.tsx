import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { siteUrl } from '@m/content/meta';
import { fontVariables } from '@m/fonts';
import '@m/tokens.css';
import './globals.css';

const site = siteUrl();

export const metadata: Metadata = {
  ...(site ? { metadataBase: site } : {}),
  title: {
    default: 'Poof · the game studio on your own machine',
    template: '%s · Poof',
  },
  description:
    'You direct. Your AI agents build. Poof is a game studio that runs on your own machine. Start with one sentence for your AI coding agent.',
  icons: { icon: '/art/poof.svg' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={fontVariables}>
      <body>{children}</body>
    </html>
  );
}
