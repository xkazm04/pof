import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // Pin the workspace root to THIS directory. Sibling projects share
  // `C:/Users/kazda/kiro/`, which carries its own `package-lock.json`, so Next's
  // multi-lockfile inference can silently select the PARENT as the root. When it
  // does, `serverExternalPackages` below stops matching and Turbopack tries to
  // bundle better-sqlite3 for the browser — failing with `Can't resolve 'fs'`
  // from `better-sqlite3/lib/database.js`. That surfaces as a Playwright
  // `webServer` timeout with a bare "module-not-found" link and no named module,
  // which is very hard to read back to its cause. Pinning removes the inference.
  turbopack: { root: process.env.POF_TURBOPACK_ROOT || __dirname },
  outputFileTracingRoot: process.env.POF_TURBOPACK_ROOT || __dirname,
  serverExternalPackages: ['better-sqlite3'],
  // The Floor Plan lived at /layout until 2026-12-23; links to a room or a matter keep their query (`?g=&at=`).
  redirects: async () => [{ source: '/layout', destination: '/', permanent: false }],
  // The dev badge sits on the Floor Plan's footer (bottom left); build errors still open their overlay.
  devIndicators: false,
  // `npm run build` has just type-checked with TypeScript 7; Next would repeat it with v6, which took over half the build.
  // A bare `next build` does not set the flag and still checks.
  typescript: { ignoreBuildErrors: process.env.POF_TYPES_CHECKED === "1" },
  experimental: {
    // Tree-shake large/barrel packages so each route only bundles the exports it
    // actually uses. lucide-react ships hundreds of icon modules and framer-motion
    // is imported across many client components — without this they bloat the
    // shared client chunk.
    optimizePackageImports: ['lucide-react', 'framer-motion'],
    // `src/proxy.ts` runs before every API route, and Next then hands the route only this much of a body, cut without an
    // error. The default of 10 MB would cut a large story graph or report.
    proxyClientMaxBodySize: '100mb',
  },
};

// DevInspector — dev-only source-location stamping (press `;` then `i`, then
// right-click a component to copy its `src/.../File.tsx:LINE`). Opt-in: the
// Turbopack loader is only registered when launched via `npm run dev:inspect`
// (which sets DEV_INSPECT=1), so a normal `npm run dev` and every production
// build are completely unaffected. See scripts/dev-inspector/.
// Resolved from __dirname, like the root pin above: the launch directory must not
// decide where the loader lives or which root its source locations are relative to.
if (process.env.DEV_INSPECT === "1") {
  const loader = path.join(__dirname, "scripts", "dev-inspector", "source-loc-loader.cjs");
  nextConfig.turbopack = {
    ...nextConfig.turbopack,
    rules: {
      ...nextConfig.turbopack?.rules,
      "*.tsx": { loaders: [{ loader, options: { rootDir: __dirname } }] },
      "*.jsx": { loaders: [{ loader, options: { rootDir: __dirname } }] },
    },
  };
}

export default nextConfig;
