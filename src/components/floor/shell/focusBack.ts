import { useCallback, useRef } from 'react';

/**
 * Where the focus goes when a window over the page closes: back to the control it was on when the window opened. A
 * dialog that is taken out of the page while open loses the browser's own return, and the keyboard would start again
 * at the top. Focus that has already moved on (into a record that opened) is left alone.
 *
 * Call what the hook gives in the window's mount effect, before the effect moves the focus, and return its answer as the
 * cleanup. The opener is remembered once per opening: `next dev` runs every effect twice, and the second run would
 * otherwise take the window's own control for it.
 */
export function useFocusBack(): () => () => void {
  const opener = useRef<Element | null>(null);
  return useCallback(() => {
    const from = (opener.current ??= document.activeElement);
    return () => {
      const now = document.activeElement;
      if (from instanceof HTMLElement && from !== document.body && from.isConnected && (!now || now === document.body || !now.isConnected)) from.focus({ preventScroll: true });
    };
  }, []);
}
