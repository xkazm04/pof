/**
 * Is this text written for a programmer? (pure). Text with a code name, a file path, a task id or a command is read
 * under Sources only (ROUND2 rule 4): the read models ask here before a text becomes part of a page.
 *
 *  - `isInternalWording(text)`  true when any word of it is one;
 *  - `internalWords(text)`      which words made it so (for a sweep test that must say what it found);
 *  - `readable(text)`           the text without its internal parts: a bracket that holds one goes, a sentence that
 *                               holds one goes, the rest stays as written; undefined when nothing is left.
 */

/** Written like code, yet names a reader knows. */
const NAMES = /^(?:Mc|Mac|De|Di|Du|La|Le|Van|Von|Fitz)[A-Z][a-z]+$|^(?:YouTube|PlayStation|PlayCanvas|GitHub|JavaScript|TypeScript|OpenAI|ElevenLabs|MetaHuman|MetaHumans|MetaSound|MetaSounds|BioWare|StarCraft|WebGL|WebGL2|WebGPU|WebAudio|DirectX|iPhone|iPad|macOS|SpeedTree|PoF|AoE|DoT|DoTs|HoT|HoTs|LoS|LoD|LoDs|PvP|PvE|XPs|NPCs|IDs|PoE|PoE2)$/;

/** Each shape of an internal word. Every hit is checked against `NAMES`. */
const SHAPES: readonly RegExp[] = [
  /\b[a-z]{2,}\d*(?:[A-Z][a-z0-9]+)+\w*/g, // stateMinDwell
  /\bb[A-Z][a-z]+[A-Za-z]*\b/g, // bLootDispensed
  /\b[A-Z][a-z]+\d*(?:[A-Z]+[a-z0-9]+)+\w*/g, // LootDropComponent
  /\b[A-Z]{2,}[a-z]{2,}\w*/g, // UARPGLoot, AARPGNPCActor
  /(?<![\w/])\w*[A-Za-z]\w*_[\w*]+/g, // UGE_Gen_Dazed, shot_*
  /\b[A-Z][a-z]{2,}(?:\.[A-Z][A-Za-z]{2,})+\b/g, // State.Dazed
  /(?<!\w)\/(?:Script|Game|Engine|api)\/[\w./-]+/g, // /Script/jinx.JinxLocomotionComponent
  /\b[A-Za-z]:[\\/][\w. \\/-]+/g, // C:\Users\...
  /\b(?:res|user|file):\/\/\S*/g, // res://scenes
  /(?<![\w.])\.{0,2}\/?(?:[\w-]+\/)+[\w-]+\.[a-z]\w{0,4}\b/g, // data/tables/x.json
  /\b[\w-]+\.(?:json|jsonl|gd|tscn|tres|md|mjs|cjs|js|ts|tsx|py|h|cpp|cs|uasset|umap|tsv|csv|yaml|yml|toml|wav|ogg|png|gif|webp|glb|fbx|db)\b/g,
  /\$\{?[A-Za-z_]{3,}\}?/g, // $GODOT_BIN
  /(?<=^|\s)--[a-z][\w-]+/g, // --headless
  /\b(?:npm|npx|pnpm|git|node|python|godot) (?:run|install|commit|push|-\w|[\w./-]+\.(?:mjs|js|py|gd))\S*/g,
  /\w+::\w+|\w+\(\)|(?<=\s)(?:->|=>|==|!=|>=|<=|&&|\|\|)(?=\s)/g,
  /(?<![\w-])(?:n|w|wp)\d{1,3}(?![\w-])/g, // n49: a night's task
  /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/g, // a commit
];

/** The words that make a text internal, in reading order; empty for a text anybody can read. */
export function internalWords(text: string): string[] {
  const hits: [number, string][] = [];
  for (const re of SHAPES) for (const m of text.matchAll(re)) if (!NAMES.test(m[0])) hits.push([m.index, m[0]]);
  return [...new Set(hits.sort((a, b) => a[0] - b[0]).map((x) => x[1]))];
}

export const isInternalWording = (text: string | undefined | null): boolean => !!text && internalWords(text).length > 0;

const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** What a reader can read of it: brackets and sentences that hold an internal word are left out, nothing is reworded. */
export function readable(text: string | undefined | null): string | undefined {
  if (!text) return undefined;
  if (!isInternalWording(text)) return text;
  const open = text.replace(/\s*[([][^()[\]]*[)\]]/g, (b) => (isInternalWording(b) ? '' : b));
  const kept = open.split(/(?<=[.!?]["'\u201D\u2019)]?)\s+|\n+/).filter((t) => t.trim() && !isInternalWording(t));
  const out = kept.join(' ').trim();
  return /[a-z]{3}/i.test(out) ? upper(out) : undefined;
}
