/**
 * Where the focus goes when a window over the page closes: back to the control it was on when the window opened. A
 * dialog that is taken out of the page while open loses the browser's own return, and the keyboard would start again
 * at the top. Focus that has already moved on (into a record that opened) is left alone.
 */
export function focusBack(): () => void {
  const from = document.activeElement;
  return () => {
    const now = document.activeElement;
    if (from instanceof HTMLElement && from !== document.body && from.isConnected && (!now || now === document.body || !now.isConnected)) from.focus({ preventScroll: true });
  };
}
