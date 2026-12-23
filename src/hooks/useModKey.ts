'use client';
import { useSyncExternalStore } from 'react';

const never = () => () => {}; // the platform does not change while a page is open
const read = () => (/mac/i.test(navigator.platform) ? '⌘' : 'Ctrl');

/** The key a shortcut is held with on this computer: "Ctrl", or the command sign on a Mac. The server says "Ctrl". */
export function useModKey(): string {
  return useSyncExternalStore(never, read, () => 'Ctrl');
}
