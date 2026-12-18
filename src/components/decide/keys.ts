/**
 * The page's keyboard guards. Shortcuts (arrows step, 1-4 pick option A-D, Enter submits) never fire while the owner
 * types, inside a dialog (Focus, the jump menu) or a spike frame; Enter also leaves buttons, links and selects alone,
 * since Enter already activates them.
 */
const TYPING = 'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"], iframe';
const CONTROL = `${TYPING}, button, a[href], summary`;

export const isTyping = (t: EventTarget | null): boolean => t instanceof Element && !!t.closest(TYPING);
export const isControl = (t: EventTarget | null): boolean => t instanceof Element && !!t.closest(CONTROL);

/** A plain key press: no modifier held and not already handled. */
export const isPlainKey = (e: KeyboardEvent): boolean => !e.defaultPrevented && !e.altKey && !e.ctrlKey && !e.metaKey;
