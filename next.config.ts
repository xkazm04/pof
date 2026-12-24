import type { NextConfig } from "next";
import os from "os";
import path from "path";
import { mainCheckout } from "./scripts/tool-path.mjs";

/**
 * This computer's own names on the network, and those of `POF_ALLOWED_HOSTS` (the ones `src/lib/devices/hostName.ts` knows).
 * The dev server otherwise serves its page parts to a page opened at `localhost` only, and a phone stays at "Opening
 * the Floor Plan" for ever. Read once: a new address counts after a restart.
 */
const ownNames = (): string[] => {
  const own = os.hostname().toLowerCase().replace(/\.local$/, "");
  const addresses = Object.values(os.networkInterfaces()).flatMap((list) => list ?? []).filter((a) => a.family === "IPv4" && !a.internal);
  const listed = (process.env.POF_ALLOWED_HOSTS ?? "").split(",").map((name) => name.trim().toLowerCase()).filter(Boolean);
  return [own, `${own}.local`, ...addresses.map((a) => a.address), ...listed];
};

/** A git worktree has no packages of its own: Turbopack must be allowed to read those of the main checkout around it. */
const root = process.env.POF_TURBOPACK_ROOT || mainCheckout(__dirname) || __dirname;

const nextConfig: NextConfig = {
  allowedDevOrigins: ownNames(),
  // Pin the workspace root to THIS checkout. Sibling projects share
  // `C:/Users/kazda/kiro/`, which carries its own `package-lock.json`, so Next's
  // multi-lockfile inference can silently select the PARENT as the root. When it
  // does, `serverExternalPackages` below stops matching and Turbopack tries to
  // bundle better-sqlite3 for the browser — failing with `Can't resolve 'fs'`
  // from `better-sqlite3/lib/database.js`. That surfaces as a Playwright
  // `webServer` timeout with a bare "module-not-found" link and no named module,
  // which is very hard to read back to its cause. Pinning removes the inference.
  turbopack: { root },
  outputFileTracingRoot: root,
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
