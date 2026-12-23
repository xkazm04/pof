import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/**
 * Where a request may send generated files: this app's `generated/` tree and the folder of the
 * configured UE project. A path from a request goes straight to `mkdir` and a writer, so any
 * other folder on the machine is refused by name before either runs.
 */
function writeRoots(): string[] {
  const uproject = process.env.POF_UE_UPROJECT?.trim();
  return [join(process.cwd(), 'generated'), ...(uproject ? [dirname(uproject)] : [])];
}

function isInside(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target));
  // Another drive has no relative path, so `relative` hands back an absolute one.
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/** The refusal for a write target outside every root, or null when it may be written. */
export function writeTargetRefusal(field: string, target: string): string | null {
  if (writeRoots().some((root) => isInside(root, target))) return null;
  return `${field} must be inside this app's generated folder or the configured UE project (got "${target}")`;
}
