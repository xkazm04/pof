/**
 * The check on a build request before it may reach a process. UE target names are interpolated into the
 * target and into the `.uproject` path. Client-safe (no Node imports).
 */
const BUILD_TARGET_NAME_RE = /^[A-Za-z0-9_]+$/;

/** Returns the refusal reason, or null when the pair may reach a spawn. The build route asks it for `start` and `rebuild`. */
export function validateBuildTarget(targetName: string, projectPath: string): string | null {
  if (!BUILD_TARGET_NAME_RE.test(targetName)) return 'targetName must be alphanumeric/underscore only';
  if (projectPath.includes('..')) return 'projectPath must not contain ".."';
  return null;
}
