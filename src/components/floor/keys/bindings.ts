/**
 * The Floor Plan's key bindings, ported from the owner-approved prototype (Q0-INVENTORY section 4), each with the
 * prototype line it came from. One registry with scopes replaces seven Esc ladders and three meanings of 1-9.
 *
 * Scopes, innermost first: `dialog` > `find` > `hall` > `item` (the L2 Desk) > `room` (L1) > `map` (L0). A key
 * resolves in the TOP scope only (no fall-through: that is what leaked `[ ]`, `1-3`, `D` and `/` under the Desk);
 * `global` bindings apply under any non-modal top scope that does not bind the same key itself. A `surface` narrows a
 * binding to one surface of its scope (the lore Stripboard inside `room`, the quest map inside `item`, the match
 * compare inside `dialog`) and wins over the scope-wide binding of the same key.
 */

export const KEY_SCOPES = ['map', 'room', 'item', 'hall', 'find', 'dialog'] as const;
export type KeyScope = (typeof KEY_SCOPES)[number];
/** Modal scopes: nothing below them, not even a global key, receives a key. */
export const MODAL_SCOPES: readonly KeyScope[] = ['dialog', 'find'];

export const KEY_SURFACES = ['punchcard', 'lore', 'questmap', 'match'] as const;
export type KeySurface = (typeof KEY_SURFACES)[number];

export interface KeyBinding {
  scope: KeyScope | 'global';
  surface?: KeySurface;
  /** Normalised combos (`registry.ts` `comboOf`): `Escape`, `Mod+k`, `Shift+n`, `Space`, `?`, `1`. */
  keys: readonly string[];
  action: string;
  label: string;
  /** Fires while focus is in a text field (Escape, Enter, Mod+Enter); every other key types into the field. */
  inInputs?: boolean;
  /** Where the prototype bound it. */
  source: string;
}

const DIGITS_1_3 = ['1', '2', '3'];
const DIGITS_1_9 = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export const FLOOR_BINDINGS: readonly KeyBinding[] = [
  /* global */
  { scope: 'global', keys: ['/', 'Mod+k'], action: 'find.open', label: 'Find anything', source: 'app.js:1588, 1600' },
  { scope: 'global', keys: ['?'], action: 'help', label: 'Shortcuts for this view', source: 'app.js:1603; hall.js:559' },

  /* map: the L0 plan */
  // Esc also closes the Propose panel while typing in it (inInputs); one action per digit and per arrow, because a
  // handler receives the binding, not the key (WP-U1, as WP-U2 and WP-U4 did).
  { scope: 'map', keys: ['Escape'], action: 'map.back', label: 'Close the key or Propose, clear the lens, then the wing, then fit', inInputs: true, source: 'app.js:1590-1597' },
  ...DIGITS_1_3.map((d): KeyBinding => ({ scope: 'map', keys: [d], action: `game.switch.${d}`, label: `Switch to game ${d}`, source: 'app.js:1601' })),
  { scope: 'map', keys: ['d'], action: 'demo.toggle', label: 'Demo agents on/off', source: 'app.js:1602' },
  { scope: 'map', keys: ['+', '='], action: 'zoom.in', label: 'Zoom in', source: 'app.js:1608' },
  { scope: 'map', keys: ['-'], action: 'zoom.out', label: 'Zoom out', source: 'app.js:1609' },
  { scope: 'map', keys: ['0'], action: 'zoom.fit', label: 'Fit the plan', source: 'app.js:1610' },
  { scope: 'map', keys: ['ArrowUp'], action: 'map.up', label: 'Move to the room above', source: 'app.js:1526-1535' },
  { scope: 'map', keys: ['ArrowDown'], action: 'map.down', label: 'Move to the room below', source: 'app.js:1526-1535' },
  { scope: 'map', keys: ['ArrowLeft'], action: 'map.left', label: 'Move to the room on the left', source: 'app.js:1526-1535' },
  { scope: 'map', keys: ['ArrowRight'], action: 'map.right', label: 'Move to the room on the right', source: 'app.js:1526-1535' },
  { scope: 'map', keys: ['Enter', 'Space'], action: 'map.open', label: 'Open the room', source: 'app.js:1526-1535' },

  /* room: L1 (Punchcard and the lore Stripboard) */
  { scope: 'room', keys: ['Escape'], action: 'room.back', label: 'Clear the search, else back to the plan', inInputs: true, source: 'catalog.js:314; app.js:1592' },
  ...DIGITS_1_3.map((d): KeyBinding => ({ scope: 'room', keys: [d], action: `game.switch.${d}`, label: `Switch to game ${d}`, source: 'app.js:1601' })),
  { scope: 'room', keys: ['d'], action: 'demo.toggle', label: 'Demo agents on/off (keeps the room filters)', source: 'app.js:1602, 1143' },
  { scope: 'room', keys: ['['], action: 'room.prev', label: 'Previous room in the wing', source: 'app.js:1605' },
  { scope: 'room', keys: [']'], action: 'room.next', label: 'Next room in the wing', source: 'app.js:1605' },
  { scope: 'room', keys: ['f'], action: 'room.search', label: 'Search this room', source: 'catalog.js:313' },
  // One action per direction: a handler receives the binding, not the key (WP-U2, as WP-U4 did for 1-9).
  { scope: 'room', surface: 'punchcard', keys: ['ArrowUp'], action: 'room.up', label: 'Strip +1 (Up = +1, as the prototype), or the row above', source: 'room.js:364, 368-370' },
  { scope: 'room', surface: 'punchcard', keys: ['ArrowDown'], action: 'room.down', label: 'Strip -1, or the row below', source: 'room.js:364, 368-370' },
  { scope: 'room', surface: 'punchcard', keys: ['ArrowRight'], action: 'room.stripNext', label: 'Strip: next entry', source: 'room.js:364' },
  { scope: 'room', surface: 'punchcard', keys: ['ArrowLeft'], action: 'room.stripPrev', label: 'Strip: previous entry', source: 'room.js:364' },
  { scope: 'room', surface: 'punchcard', keys: ['Home'], action: 'room.stripStart', label: 'Strip: first entry', source: 'room.js:364' },
  { scope: 'room', surface: 'punchcard', keys: ['End'], action: 'room.stripEnd', label: 'Strip: last entry', source: 'room.js:364' },
  { scope: 'room', surface: 'punchcard', keys: ['Enter'], action: 'room.open', label: 'Open the row (from search: the first row)', inInputs: true, source: 'room.js:366-367' },
  { scope: 'room', surface: 'lore', keys: ['Escape'], action: 'lore.back', label: 'Clear input, selection, filters, then back', inInputs: true, source: 'lore.js:648-652' },
  { scope: 'room', surface: 'lore', keys: ['f'], action: 'lore.search', label: 'Search the board', source: 'lore.js:655' },
  { scope: 'room', surface: 'lore', keys: ['n'], action: 'lore.nextHole', label: 'Next hole', source: 'lore.js:656' },
  { scope: 'room', surface: 'lore', keys: ['Shift+n'], action: 'lore.prevHole', label: 'Previous hole', source: 'lore.js:656' },
  { scope: 'room', surface: 'lore', keys: ['o'], action: 'lore.open', label: 'Open the selected row', source: 'lore.js:657' },
  { scope: 'room', surface: 'lore', keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], action: 'lore.move', label: 'Move in the grid', source: 'lore.js:634-637' },
  { scope: 'room', surface: 'lore', keys: ['PageUp', 'PageDown'], action: 'lore.page', label: '10 rows', source: 'lore.js:533' },
  { scope: 'room', surface: 'lore', keys: ['Home', 'End'], action: 'lore.ends', label: 'Row ends', source: 'lore.js:533' },
  { scope: 'room', surface: 'lore', keys: ['Enter'], action: 'lore.activate', label: 'Activate', inInputs: true, source: 'lore.js:630, 639' },

  /* item: the L2 Desk */
  { scope: 'item', keys: ['Escape'], action: 'item.back', label: 'Back one desk', source: 'detail.js:439-442' },
  { scope: 'item', keys: ['f'], action: 'item.browse', label: 'Browse records', source: 'detail.js:443' },
  // Brackets only: plain arrows on the Desk belong to its sliders, clips, tabs, maps and graphs.
  { scope: 'item', keys: ['['], action: 'item.prev', label: 'Previous record', source: 'v2: L2Page pager' },
  { scope: 'item', keys: [']'], action: 'item.next', label: 'Next record', source: 'v2: L2Page pager' },
  { scope: 'item', surface: 'questmap', keys: ['+', '='], action: 'questmap.zoomIn', label: 'Zoom the map in', source: 'surface.js:289' },
  { scope: 'item', surface: 'questmap', keys: ['-'], action: 'questmap.zoomOut', label: 'Zoom the map out', source: 'surface.js:290' },
  { scope: 'item', surface: 'questmap', keys: ['0'], action: 'questmap.fit', label: 'Fit the map', source: 'surface.js:291' },

  /* hall: the Match Cut */
  { scope: 'hall', keys: ['Escape'], action: 'hall.back', label: 'Close the rail, clear the search, leave the note, then back to the plan', inInputs: true, source: 'hall.js:549-551' },
  { scope: 'hall', keys: ['/'], action: 'hall.search', label: 'Search the queue', source: 'hall.js:558' },
  { scope: 'hall', keys: ['j', 'ArrowDown', ']'], action: 'hall.next', label: 'Next item', source: 'hall.js:562-563' },
  { scope: 'hall', keys: ['k', 'ArrowUp', '['], action: 'hall.prev', label: 'Previous item', source: 'hall.js:562-563' },
  // One action per digit: a handler receives the binding, not the key, so `n` must be in the action (WP-U4).
  ...DIGITS_1_9.map((d): KeyBinding => ({ scope: 'hall', keys: [d], action: `hall.choose.${d}`, label: `Choose option ${d} (on a voice item: listen to take ${d})`, source: 'hall.js:572-573' })),
  { scope: 'hall', keys: ['n'], action: 'hall.note', label: 'Write a note', source: 'hall.js:565' },
  { scope: 'hall', keys: ['Enter'], action: 'hall.confirm', label: 'Confirm', source: 'hall.js:576' },
  { scope: 'hall', keys: ['Mod+Enter'], action: 'hall.confirm', label: 'Confirm from the note', inInputs: true, source: 'hall.js:552' },
  { scope: 'hall', keys: ['Mod+z'], action: 'hall.undo', label: 'Undo (the doors keep no undo: the Hall says so)', source: 'hall.js:557' },
  { scope: 'hall', keys: ['p'], action: 'hall.pickVoice', label: 'Pick the voice playing', source: 'hall.js:566' },
  { scope: 'hall', keys: ['h'], action: 'hall.record', label: 'Record of this item', source: 'hall.js:567' },
  { scope: 'hall', keys: ['c'], action: 'hall.compare', label: 'Compare at this instant', source: 'hall.js:568' },
  { scope: 'hall', keys: ['Space'], action: 'hall.play', label: 'Play the voice or all clips', source: 'hall.js:569' },

  /* find */
  { scope: 'find', keys: ['Escape'], action: 'find.close', label: 'Close Find', inInputs: true, source: 'catalog.js:308' },
  { scope: 'find', keys: ['ArrowUp'], action: 'find.prev', label: 'Previous hit (wraps)', inInputs: true, source: 'find.js:20' },
  { scope: 'find', keys: ['ArrowDown'], action: 'find.next', label: 'Next hit (wraps)', inInputs: true, source: 'find.js:20' },
  { scope: 'find', keys: ['PageUp'], action: 'find.pageUp', label: '8 hits back', inInputs: true, source: 'find.js:20' },
  { scope: 'find', keys: ['PageDown'], action: 'find.pageDown', label: '8 hits on', inInputs: true, source: 'find.js:20' },
  { scope: 'find', keys: ['Enter'], action: 'find.go', label: 'Open the hit', inInputs: true, source: 'find.js:23' },

  /* dialog: any open dialog; the match compare is its surface */
  { scope: 'dialog', keys: ['Escape'], action: 'dialog.close', label: 'Close', inInputs: true, source: 'hall.js:544; detail.js:439' },
  { scope: 'dialog', surface: 'match', keys: ['1'], action: 'match.pick', label: 'Pick the left (held) take', source: 'match.js:221-227' },
  { scope: 'dialog', surface: 'match', keys: ['2'], action: 'match.pickRight', label: 'Pick the right take', source: 'match.js:221-227' },
  { scope: 'dialog', surface: 'match', keys: ['ArrowRight'], action: 'match.film', label: 'Next in the filmstrip', source: 'match.js:223' },
  { scope: 'dialog', surface: 'match', keys: ['ArrowLeft'], action: 'match.filmBack', label: 'Previous in the filmstrip', source: 'match.js:223' },
  { scope: 'dialog', surface: 'match', keys: ['Space'], action: 'match.play', label: 'Play both', source: 'match.js' },
];
