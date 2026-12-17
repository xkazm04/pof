import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// The app lives at apps/marketplace inside a repo whose root is another Next app (the studio).
// It has no node_modules of its own: next, react and react-dom resolve from the repo root, so
// Turbopack's root must be the repo root or it cannot see them. Pinning it also stops Next from
// guessing a root from lockfiles.
const repoRoot = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');

const nextConfig: NextConfig = {
  // Static export: every route is pre-rendered to out/<route>/index.html. No server, no API.
  output: 'export',
  trailingSlash: true,
  // The image optimizer needs a server; art is pre-sized by scripts/import-art.mjs instead.
  images: { unoptimized: true },
  turbopack: { root: repoRoot },
};

export default nextConfig;
