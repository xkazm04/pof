/**
 * Prompt text written against PoF's own Unreal module (`Source/PoF/…`, `/Script/PoF.…`,
 * `Saved/Logs/PoF*.log`, "the PoF module"), said for the module of the open project instead.
 *
 * Every other game used to be sent to a folder, a class path and a log file it does not have.
 * For PoF itself the text comes back byte for byte. "PoF" as the name of this app is left alone.
 */
const MODULE_PLACES = /(?:\/Script|Source|Saved\/Logs)\/PoF\b|\bthe PoF(?= module\b)/g;

export const POF_MODULE = 'PoF';

export function pathsForModule(text: string, moduleName: string): string {
  if (moduleName === POF_MODULE) return text;
  return text.replace(MODULE_PLACES, (whole) => whole.slice(0, -POF_MODULE.length) + moduleName);
}
