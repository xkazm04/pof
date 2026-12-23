// Words the story pages build from the facts: small counts, and who can make images and sound today. Both pages print
// them from here, so neither can name a provider in a state the facts no longer give it.
import { FACTS, type Provider, type Status } from './facts';

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** A small count in words ("eight areas"). */
export const inWords = (n: number): string => WORDS[n] ?? String(n);

/** The status of a named provider (image or audio), matched on the start of its name. */
export function providerStatus(list: readonly Provider[], name: string): Status {
  const p = list.find((x) => x.name === name || x.name.startsWith(name + ' '));
  if (!p) throw new Error(`FACTS has no provider "${name}"`);
  return p.status;
}

const named = (list: readonly Provider[], status: Status) => list.filter((p) => p.status === status).map((p) => p.name.replace(/ image generation$/, ''));
const and = (names: readonly string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

const planned = (names: readonly string[], what = '') => (names.length ? ` ${and(names)}${what} ${names.length > 1 && !what ? 'are' : 'is'} planned.` : '');
/** "Leonardo AI and Codex" today, " Higgsfield is planned." after it. */
export const IMAGE = { today: and(named(FACTS.imageProviders, 'today')), planned: planned(named(FACTS.imageProviders, 'planned')) };
/** "ElevenLabs" today, " Codex audio is planned." after it. */
export const AUDIO = { today: and(named(FACTS.audioProviders, 'today')), planned: planned(named(FACTS.audioProviders, 'planned'), ' audio') };
