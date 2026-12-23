/**
 * The `?statePath=` override of the harness reads. These are plain GETs, so any page the browser
 * has open can send one: a network path would make this machine open a connection, and offer the
 * user's Windows login, to a server that page chose. Refused before any file call.
 */
export function statePathError(statePath: string): string | null {
  return /^[\\/]{2}/.test(statePath.trim()) ? 'statePath must be a folder on this machine, not a network path' : null;
}
