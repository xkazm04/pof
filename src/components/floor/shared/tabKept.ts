/**
 * What the owner typed and has not sent, kept for this tab (sessionStorage), so a reload or a crash does not lose it:
 * the Hall's answers and a thought both go through here. A convenience of this tab, never the record; blocked or full
 * storage leaves the words in the page only.
 */
export function readTab(key: string): string | null {
  try { return window.sessionStorage.getItem(key); } catch { return null; }
}

/** `null` = nothing is unsent: the entry goes. */
export function writeTab(key: string, value: string | null): void {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
  } catch { /* the words live in this page only */ }
}
