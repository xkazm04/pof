/**
 * The guard of letting devices in and out: the owner at the computer Poof runs on. An approved device is not the owner
 * here, so a lost phone cannot let in a second one.
 */
import { statusGateRefusal } from '@/lib/game-status/gate';
import { isThisComputer } from './peer';

type Headers = { get(name: string): string | null };

export const ownerHereRefusal = (h: Headers): string | null =>
  isThisComputer(h) ? statusGateRefusal(h) : 'Only the computer Poof runs on can allow, refuse, list or remove a device.';
