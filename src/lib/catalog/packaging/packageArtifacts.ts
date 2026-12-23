/**
 * Packaging truth engine — turn a row's sibling artifacts into a REAL package:
 * referenced files verified (stat + sha1) in place, embedded data-URLs materialized as
 * files under `generated/packages/<catalogId>/<entityId>/`, and a `manifest.json` that
 * describes exactly what exists — with `missing[]` for every reference that doesn't
 * (never silently dropped). The manifest is what `packagingVerify` grades: acceptance
 * derives from disk truth, not from the produce payload.
 *
 * fs/crypto resolve via `process.getBuiltinModule` (the `staticVerify` lesson: works in
 * Node CJS+ESM and vitest-jsdom, stays out of the client bundle) and are injectable for
 * tests via `PackagingFsDeps`.
 */
import type { SiblingArtifact } from './collect';
import { collectPackageInputs } from './collect';
import { resolveUeRoot } from '../acceptance/ueStaticCheckers';

export interface ManifestFile {
  /** Package-relative name (materialized) or the original reference (referenced). */
  name: string;
  sourceStep: string;
  origin: 'referenced' | 'materialized';
  /** Where the bytes actually live on disk. */
  path: string;
  bytes: number;
  sha1: string;
}

export interface ManifestMissing {
  path: string;
  sourceStep: string;
  reason: string;
}

export interface ManifestDeclaration {
  /** UE object path (`/Game/...`) declared by a sibling. */
  path: string;
  /** Tier 2 rung A: does the `.uasset`/`.umap` exist under the UE root's Content/?
   *  `null` = unchecked (no UE root resolved). Loading/behavior remains the L3 gates' job. */
  realized: boolean | null;
  diskPath?: string;
}

export interface PackageManifest {
  catalogId: string;
  entityId: string;
  packagedAt: string;
  files: ManifestFile[];
  missing: ManifestMissing[];
  /** UE-side assets declared by siblings, disk-checked against the UE root. */
  ueDeclarations: ManifestDeclaration[];
  /** Why no declaration could be looked up, when that is a fact about the game (it has no Unreal project)
   *  and not about this machine. Set, it holds the package back; absent, unchecked files stay a note. */
  declarationsUnchecked?: string;
}

export interface PackagingFsDeps {
  exists: (path: string) => boolean;
  readFile: (path: string) => Buffer;
  writeFile: (path: string, content: Buffer | string) => void;
  mkdir: (dir: string) => void;
  /** Root for materialized packages (default `generated/packages`). */
  packagesRoot: string;
  now: () => string;
  /** Resolved UE project root for declaration disk-checks; null = declarations unchecked. */
  ueRoot: () => string | null;
  /** Why `ueRoot` is null for the entity's own game (see `PackageManifest.declarationsUnchecked`). */
  unboundReason?: string;
  /** Absolute path of the app's `generated/` dir. An ABSOLUTE reference is staged only under this or the UE root. */
  generatedRoot?: string;
}

const norm = (p: string): string => p.replace(/\\/g, '/');

/** Package dirs are built from catalog/entity ids; refuse anything that is not a plain slug. */
export const isSafePackageId = (id: string): boolean => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) && !id.includes('..');

const under = (path: string, root: string | null | undefined): boolean => {
  if (!root) return false;
  const r = norm(root).replace(/\/+$/, '').toLowerCase();
  return norm(path).toLowerCase().startsWith(`${r}/`);
};

/** Why a file reference may not be packaged, or null when it sits under a project root. */
export function refusedRoot(ref: string, deps: Pick<PackagingFsDeps, 'ueRoot' | 'generatedRoot'>): string | null {
  const n = norm(ref);
  if (n.split('/').includes('..')) return 'referenced path escapes the project (.. segment)';
  const absolute = /^[A-Za-z]:\//.test(n) || n.startsWith('/');
  if (!absolute) return n.startsWith('generated/') ? null : 'referenced path is not under generated/';
  if (under(n, deps.generatedRoot) || under(n, deps.ueRoot())) return null;
  return 'referenced path is outside generated/ and the bound UE root';
}

function builtin<T>(id: string): T {
  const proc = globalThis as unknown as { process?: { getBuiltinModule?: <M>(i: string) => M } };
  const get = proc.process?.getBuiltinModule;
  if (!get) throw new Error('packaging engine is server-only (no Node runtime detected)');
  return get<T>(id);
}

function sha1Hex(buf: Buffer): string {
  const crypto = builtin<{ createHash: (a: string) => { update: (b: Buffer) => { digest: (e: string) => string } } }>('node:crypto');
  return crypto.createHash('sha1').update(buf).digest('hex');
}

/** Build (or rebuild — idempotent) the package for one row from its sibling artifacts. */
export function buildPackage(
  catalogId: string,
  entityId: string,
  siblings: SiblingArtifact[],
  deps: PackagingFsDeps,
): PackageManifest {
  if (!isSafePackageId(catalogId) || !isSafePackageId(entityId)) {
    throw new Error(`refusing to package: unsafe catalog/entity id ("${catalogId}"/"${entityId}")`);
  }
  const inputs = collectPackageInputs(siblings);
  const pkgDir = `${deps.packagesRoot}/${catalogId}/${entityId}`;
  deps.mkdir(pkgDir);

  const files: ManifestFile[] = [];
  const missing: ManifestMissing[] = [];

  // A served artifact whose disk location could not be derived is a REPORTED
  // omission, not a silent one: it reaches `missing[]` exactly like a reference
  // that pointed at nothing, so the package can never claim to be complete while
  // quietly lacking a mesh the step is showing on screen.
  for (const u of inputs.unresolved) {
    missing.push({ path: u.reference, sourceStep: u.sourceStep, reason: u.reason });
  }

  for (const ref of inputs.files) {
    const refused = refusedRoot(ref.path, deps);
    if (refused) {
      missing.push({ path: ref.path, sourceStep: ref.sourceStep, reason: refused });
      continue;
    }
    if (!deps.exists(ref.path)) {
      missing.push({ path: ref.path, sourceStep: ref.sourceStep, reason: 'referenced file not found on disk' });
      continue;
    }
    const buf = deps.readFile(ref.path);
    if (buf.length === 0) {
      missing.push({ path: ref.path, sourceStep: ref.sourceStep, reason: 'referenced file is empty (0 bytes)' });
      continue;
    }
    files.push({ name: ref.path, sourceStep: ref.sourceStep, origin: 'referenced', path: ref.path, bytes: buf.length, sha1: sha1Hex(buf) });
  }

  for (const d of inputs.dataUrls) {
    const buf = Buffer.from(d.base64, 'base64');
    if (buf.length === 0) {
      missing.push({ path: d.name, sourceStep: d.sourceStep, reason: 'embedded data-URL decoded to 0 bytes' });
      continue;
    }
    const path = `${pkgDir}/${d.name}`;
    deps.writeFile(path, buf);
    files.push({ name: d.name, sourceStep: d.sourceStep, origin: 'materialized', path, bytes: buf.length, sha1: sha1Hex(buf) });
  }

  const manifest: PackageManifest = {
    catalogId,
    entityId,
    packagedAt: deps.now(),
    files,
    missing,
    ueDeclarations: inputs.ueDeclarations.map((path) => checkDeclaration(path, deps)),
    ...(deps.unboundReason && inputs.ueDeclarations.length ? { declarationsUnchecked: deps.unboundReason } : {}),
  };
  deps.writeFile(`${pkgDir}/manifest.json`, JSON.stringify(manifest, null, 2));
  return manifest;
}

/** Disk-check one `/Game/...` declaration: `<ueRoot>/Content/<path>.uasset` (or `.umap`).
 *  Same trust model as `cppSymbolExists`: exists = realized; loading is the L3 gates' job. */
function checkDeclaration(path: string, deps: PackagingFsDeps): ManifestDeclaration {
  const root = deps.ueRoot();
  if (!root) return { path, realized: null };
  const rel = path.replace(/^\/Game\//, '').replace(/\.[^/.]+$/, ''); // strip an object suffix like `.DA_Foo`
  const base = `${root.replace(/\\/g, '/')}/Content/${rel}`;
  const uasset = `${base}.uasset`;
  if (deps.exists(uasset)) return { path, realized: true, diskPath: uasset };
  const umap = `${base}.umap`;
  if (deps.exists(umap)) return { path, realized: true, diskPath: umap };
  return { path, realized: false, diskPath: uasset };
}

/** Real-filesystem deps rooted at the app cwd. Server-only. */
export function defaultPackagingFsDeps(): PackagingFsDeps {
  type NodeFs = {
    existsSync: (p: string) => boolean;
    readFileSync: (p: string) => Buffer;
    writeFileSync: (p: string, c: Buffer | string) => void;
    mkdirSync: (p: string, o: { recursive: boolean }) => void;
  };
  type NodePath = { join: (...parts: string[]) => string; isAbsolute: (p: string) => boolean };
  const fs = builtin<NodeFs>('node:fs');
  const path = builtin<NodePath>('node:path');
  const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
  const abs = (p: string) => (path.isAbsolute(p) ? p : path.join(cwd, p));
  return {
    exists: (p) => fs.existsSync(abs(p)),
    readFile: (p) => fs.readFileSync(abs(p)),
    writeFile: (p, c) => fs.writeFileSync(abs(p), c),
    mkdir: (p) => fs.mkdirSync(abs(p), { recursive: true }),
    packagesRoot: 'generated/packages',
    now: () => new Date().toISOString(),
    // Same resolution as the L2 static checkers (POF_UE_ROOT or the default checkout).
    ueRoot: resolveUeRoot,
    generatedRoot: path.join(cwd, 'generated'),
  };
}
