/** Focus chooses the keyboard mode. Native activation and dialog cancellation stay native. */
export const KEYMAP = [
  { mode: 'studio', key: '/', action: 'search' },
  { mode: 'studio', key: 'Mod+k', action: 'search' },
  { mode: 'studio', key: '?', action: 'help' },
  { mode: 'studio', key: 'Escape', action: 'up' },
  { mode: 'search', key: 'ArrowDown', action: 'next' },
  { mode: 'search', key: 'ArrowUp', action: 'previous' },
  { mode: 'search', key: 'Enter', action: 'open' },
  { mode: 'records', key: 'ArrowDown', action: 'next' },
  { mode: 'records', key: 'ArrowUp', action: 'previous' },
  { mode: 'records', key: 'Home', action: 'first' },
  { mode: 'records', key: 'End', action: 'last' },
  { mode: 'sheet', key: 'ArrowDown', action: 'down' },
  { mode: 'sheet', key: 'ArrowUp', action: 'up' },
  { mode: 'sheet', key: 'ArrowLeft', action: 'previous' },
  { mode: 'sheet', key: 'ArrowRight', action: 'next' },
  { mode: 'sheet', key: 'Home', action: 'first' },
  { mode: 'sheet', key: 'End', action: 'last' },
  { mode: 'viewer', key: '0', action: 'fit' },
  { mode: 'viewer', key: 'ArrowDown', action: 'down' },
  { mode: 'viewer', key: 'ArrowUp', action: 'up' },
  { mode: 'viewer', key: 'ArrowLeft', action: 'left' },
  { mode: 'viewer', key: 'ArrowRight', action: 'right' },
  { mode: 'viewer', key: 'PageUp', action: 'previous' },
  { mode: 'viewer', key: 'PageDown', action: 'next' },
  { mode: 'viewer', key: '+', action: 'enlarge' },
  { mode: 'viewer', key: '=', action: 'enlarge' },
  { mode: 'viewer', key: '-', action: 'shrink' },
  { mode: 'tabs', key: 'ArrowLeft', action: 'previous' },
  { mode: 'tabs', key: 'ArrowRight', action: 'next' },
  { mode: 'tabs', key: 'Home', action: 'first' },
  { mode: 'tabs', key: 'End', action: 'last' },
] as const;

export function keyAction(mode: typeof KEYMAP[number]['mode'],
  event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'defaultPrevented'>) {
  if (event.altKey || event.defaultPrevented) return;
  const key = event.ctrlKey || event.metaKey ? 'Mod+' + event.key.toLowerCase() : event.key;
  return KEYMAP.find(binding => binding.mode === mode && binding.key === key)?.action;
}
