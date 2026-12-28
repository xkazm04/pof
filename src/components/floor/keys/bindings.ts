/**
 * The Floor Plan's key bindings, ported from the owner-approved prototype (Q0-INVENTORY section 4), each with the
 * prototype line it came from. `label` is what the owner reads in the shortcuts dialog: plain words, what the key does. One registry with scopes replaces seven Esc ladders and three meanings of 1-9.
 *
 * Scopes, innermost first: `dialog` > `find` > `hall` > `item` (the L2 Desk) > `room` (L1) > `map` (L0). A key
 * resolves in the TOP scope only (no fall-through: that is what leaked `[ ]`, `1-3`, `D` and `/` under the Desk);
 * `global` bindings apply under any non-modal top scope that does not bind the same key itself. A `surface` narrows a
 * binding to one surface of its scope (the lore Stripboard or a full lore record inside `room`, a map (`questmap`: story maps and
 * zone maps), a state diagram (`diagram`) or a record opened at one of its production steps (`steps`) inside `item`, the match
 * compare inside `dialog`) and wins over the scope-wide binding of the same key.
 */

export const KEY_SCOPES = ['map', 'room', 'item', 'hall', 'find', 'dialog'] as const;
export type KeyScope = (typeof KEY_SCOPES)[number];
/** Modal scopes: nothing below them, not even a global key, receives a key. */
export const MODAL_SCOPES: readonly KeyScope[] = ['dialog', 'find'];

export const KEY_SURFACES = ['punchcard', 'lore', 'story', 'combat', 'lorerecord', 'questmap', 'diagram', 'picture', 'steps', 'match', 'keys'] as const;
export type KeySurface = (typeof KEY_SURFACES)[number];

export interface KeyBinding {
  scope: KeyScope | 'global';
  surface?: KeySurface;
  /** Normalised combos (`registry.ts` `comboOf`): `Escape`, `Mod+k`, `Shift+n`, `Space`, `?`, `1`. */
  keys: readonly string[];
  action: string;
  label: string;
  /** The shortcuts dialog shows bindings of one scope with the same `line` as one row ("1 to 9", the four arrows). */
  line?: string;
  /** A focused button, link or list keeps this key for itself (Enter presses the button, not the first hit). */
  yields?: boolean;
  /** Fires while focus is in a text field (Escape, Enter, Mod+Enter); every other key types into the field. */
  inInputs?: boolean;
  /** Where the prototype bound it. */
  source: string;
}

const ARROWS = [['ArrowUp', 'up'], ['ArrowDown', 'down'], ['ArrowLeft', 'left'], ['ArrowRight', 'right']] as const;
const DIGITS_1_9 = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export const FLOOR_BINDINGS: readonly KeyBinding[] = [
  /* global */
  { scope: 'global', keys: ['/', 'Mod+k'], action: 'find.open', label: 'Find anything', source: 'app.js:1588, 1600' },
  { scope: 'global', keys: ['t'], action: 'thought.send', label: 'Send a thought', source: 'v2: ThoughtComposer' },
  { scope: 'global', keys: ['?'], action: 'help', label: 'This list of shortcuts', source: 'app.js:1603; hall.js:559' },

  /* map: the L0 plan */
  // Esc also closes the Propose panel while typing in it (inInputs); one action per digit and per arrow, because a
  // handler receives the binding, not the key (WP-U1, as WP-U2 and WP-U4 did).
  { scope: 'map', keys: ['Escape'], action: 'map.back', label: 'Step back: close a panel, clear the filter, leave the wing, fit the plan', inInputs: true, source: 'app.js:1590-1597' },
  ...DIGITS_1_9.map((d): KeyBinding => ({ scope: 'map', keys: [d], action: `game.switch.${d}`, label: `Switch to game ${d}`, line: 'Switch game', source: 'app.js:1601' })),
  { scope: 'map', keys: ['d'], action: 'demo.toggle', label: 'Show or hide the demo agents', source: 'app.js:1602' },
  { scope: 'map', keys: ['+', '='], action: 'zoom.in', label: 'Zoom in', source: 'app.js:1608' },
  { scope: 'map', keys: ['-'], action: 'zoom.out', label: 'Zoom out', source: 'app.js:1609' },
  { scope: 'map', keys: ['0'], action: 'zoom.fit', label: 'Fit the plan', source: 'app.js:1610' },
  { scope: 'map', keys: ['ArrowUp'], action: 'map.up', label: 'Move to the room above', line: 'Move between rooms', source: 'app.js:1526-1535' },
  { scope: 'map', keys: ['ArrowDown'], action: 'map.down', label: 'Move to the room below', line: 'Move between rooms', source: 'app.js:1526-1535' },
  { scope: 'map', keys: ['ArrowLeft'], action: 'map.left', label: 'Move to the room on the left', line: 'Move between rooms', source: 'app.js:1526-1535' },
  { scope: 'map', keys: ['ArrowRight'], action: 'map.right', label: 'Move to the room on the right', line: 'Move between rooms', source: 'app.js:1526-1535' },
  { scope: 'map', keys: ['Enter', 'Space'], action: 'map.open', label: 'Open the room', source: 'app.js:1526-1535' },

  /* room: L1 (Punchcard and the lore Stripboard) */
  { scope: 'room', keys: ['Escape'], action: 'room.back', label: 'Clear the search, then back to the plan', inInputs: true, source: 'catalog.js:314; app.js:1592' },
  ...DIGITS_1_9.map((d): KeyBinding => ({ scope: 'room', keys: [d], action: `game.switch.${d}`, label: `Switch to game ${d}`, line: 'Switch game', source: 'app.js:1601' })),
  { scope: 'room', keys: ['d'], action: 'demo.toggle', label: 'Show or hide the demo agents', source: 'app.js:1602, 1143' },
  { scope: 'room', keys: ['['], action: 'room.prev', label: 'Previous room in the wing', line: 'Previous or next room in the wing', source: 'app.js:1605' },
  { scope: 'room', keys: [']'], action: 'room.next', label: 'Next room in the wing', line: 'Previous or next room in the wing', source: 'app.js:1605' },
  { scope: 'room', keys: ['f'], action: 'room.search', label: 'Search this room', source: 'catalog.js:313' },
  // One action per direction: a handler receives the binding, not the key (WP-U2, as WP-U4 did for 1-9).
  { scope: 'room', surface: 'punchcard', keys: ['ArrowUp'], action: 'room.up', label: 'The row above; on the coverage strip, the next entry', line: 'Move between rows or pictures, or along the coverage strip', source: 'room.js:364, 368-370' },
  { scope: 'room', surface: 'punchcard', keys: ['ArrowDown'], action: 'room.down', label: 'The row below; on the coverage strip, the previous entry', line: 'Move between rows or pictures, or along the coverage strip', source: 'room.js:364, 368-370' },
  { scope: 'room', surface: 'punchcard', keys: ['ArrowRight'], action: 'room.stripNext', label: 'Next entry on the coverage strip', line: 'Move between rows or pictures, or along the coverage strip', source: 'room.js:364' },
  { scope: 'room', surface: 'punchcard', keys: ['ArrowLeft'], action: 'room.stripPrev', label: 'Previous entry on the coverage strip', line: 'Move between rows or pictures, or along the coverage strip', source: 'room.js:364' },
  { scope: 'room', surface: 'punchcard', keys: ['Home'], action: 'room.stripStart', label: 'First entry on the coverage strip', line: 'First or last row, or entry on the coverage strip', source: 'room.js:364' },
  { scope: 'room', surface: 'punchcard', keys: ['End'], action: 'room.stripEnd', label: 'Last entry on the coverage strip', line: 'First or last row, or entry on the coverage strip', source: 'room.js:364' },
  { scope: 'room', surface: 'punchcard', keys: ['Enter'], action: 'room.open', label: 'Open the row; from the search field, the first row', inInputs: true, source: 'room.js:366-367' },
  { scope: 'room', surface: 'lore', keys: ['Escape'], action: 'lore.back', label: 'Step back: clear the search, the selection, the filters, then leave', inInputs: true, source: 'lore.js:648-652' },
  { scope: 'room', surface: 'lore', keys: ['f'], action: 'lore.search', label: 'Search the board', source: 'lore.js:655' },
  { scope: 'room', surface: 'lore', keys: ['n'], action: 'lore.nextHole', label: 'Next missing detail or event', line: 'Next missing detail or event; with Shift, the previous one', source: 'lore.js:656' },
  { scope: 'room', surface: 'lore', keys: ['Shift+n'], action: 'lore.prevHole', label: 'Previous missing detail or event', line: 'Next missing detail or event; with Shift, the previous one', source: 'lore.js:656' },
  { scope: 'room', surface: 'lore', keys: ['o'], action: 'lore.open', label: 'Open the page of the selected row', source: 'lore.js:657' },
  { scope: 'room', surface: 'lore', keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], action: 'lore.move', label: 'Move around the board', source: 'lore.js:634-637' },
  { scope: 'room', surface: 'lore', keys: ['PageUp', 'PageDown'], action: 'lore.page', label: 'Ten rows up or down', source: 'lore.js:533' },
  { scope: 'room', surface: 'lore', keys: ['Home', 'End'], action: 'lore.ends', label: 'Start or end of the row', source: 'lore.js:533' },
  { scope: 'room', surface: 'lore', keys: ['Enter'], action: 'lore.activate', label: 'Select what is focused', inInputs: true, source: 'lore.js:630, 639' },
  { scope: 'room', surface: 'lorerecord', keys: ['Escape'], action: 'lore.back', label: 'Back to the lore board', source: 'v2: LoreRecord' },
  { scope: 'room', surface: 'lorerecord', keys: ['['], action: 'lore.prevRecord', label: 'Previous record of this kind', line: 'Previous or next record of this kind', source: 'v2: LoreRecord' },
  { scope: 'room', surface: 'lorerecord', keys: [']'], action: 'lore.nextRecord', label: 'Next record of this kind', line: 'Previous or next record of this kind', source: 'v2: LoreRecord' },
  { scope: 'room', surface: 'lorerecord', keys: ['o'], action: 'lore.open', label: 'Open its own page', source: 'v2: LoreRecord' },
  { scope: 'room', surface: 'lorerecord', keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], action: 'lore.move', label: 'Move around the board', source: 'v2: LoreRecord' },
  { scope: 'room', surface: 'lorerecord', keys: ['PageUp', 'PageDown'], action: 'lore.page', label: 'Ten rows up or down', source: 'v2: LoreRecord' },
  { scope: 'room', surface: 'lorerecord', keys: ['Home', 'End'], action: 'lore.ends', label: 'Start or end of the row', source: 'v2: LoreRecord' },
  { scope: 'room', surface: 'lorerecord', keys: ['Enter'], action: 'lore.activate', label: 'Select what is focused', source: 'v2: LoreRecord' },

  { scope: 'room', surface: 'story', keys: ['Escape'], action: 'story.back', label: 'Step back: the chosen quest, then the filter, then the plan', inInputs: true, source: 'v2: Story map' },
  { scope: 'room', surface: 'story', keys: ['f'], action: 'story.search', label: 'Find a quest, a person or a place', source: 'v2: Story map' },
  { scope: 'room', surface: 'story', keys: ['n'], action: 'story.next', label: 'Next quest of the filter, else the next problem', line: 'Next quest of the filter, else the next problem; with Shift, the previous one', source: 'v2: Story map' },
  { scope: 'room', surface: 'story', keys: ['Shift+n'], action: 'story.prev', label: 'Previous quest of the filter, else the previous problem', line: 'Next quest of the filter, else the next problem; with Shift, the previous one', source: 'v2: Story map' },
  { scope: 'room', surface: 'story', keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], action: 'story.move', label: 'Move between quests: along the row, or to the nearest above and below', source: 'v2: Story map' },
  { scope: 'room', surface: 'story', keys: ['Home', 'End'], action: 'story.ends', label: 'Start or end of the row', source: 'v2: Story map' },
  { scope: 'room', surface: 'story', keys: ['Enter'], action: 'story.activate', label: 'Choose the quest; from the search field, the first one found', inInputs: true, yields: true, source: 'v2: Story map' },
  { scope: 'room', surface: 'combat', keys: ['Escape'], action: 'combat.back', label: 'Step back: the search, then what is chosen, then the plan', inInputs: true, source: 'v2: Combat lab' },
  { scope: 'room', surface: 'combat', keys: ['f'], action: 'combat.search', label: 'Find a weapon or an enemy', source: 'v2: Combat lab' },
  { scope: 'room', surface: 'combat', keys: ['n'], action: 'combat.next', label: 'Next pair of the list', line: 'Next pair that is different in the other test run, or still alive; with Shift, the previous one', source: 'v2: Combat lab' },
  { scope: 'room', surface: 'combat', keys: ['Shift+n'], action: 'combat.prev', label: 'Previous pair of the list', line: 'Next pair that is different in the other test run, or still alive; with Shift, the previous one', source: 'v2: Combat lab' },
  { scope: 'room', surface: 'combat', keys: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], action: 'combat.move', label: 'Move in the grid', source: 'v2: Combat lab' },
  { scope: 'room', surface: 'combat', keys: ['Home', 'End'], action: 'combat.ends', label: 'Start or end of the row', source: 'v2: Combat lab' },
  { scope: 'room', surface: 'combat', keys: ['Enter'], action: 'combat.activate', label: 'Choose what is focused; from the search field, the first one found', inInputs: true, yields: true, source: 'v2: Combat lab' },

  /* item: the L2 Desk */
  { scope: 'item', keys: ['Escape'], action: 'item.back', label: 'One step back', source: 'detail.js:439-442' },
  { scope: 'item', keys: ['f'], action: 'item.browse', label: 'Browse every record of the game', source: 'detail.js:443' },
  // Brackets only: plain arrows on the Desk belong to its sliders, clips, tabs, maps and graphs.
  { scope: 'item', keys: ['['], action: 'item.prev', label: 'Previous record', line: 'Previous or next record', source: 'v2: L2Page pager' },
  { scope: 'item', keys: [']'], action: 'item.next', label: 'Next record', line: 'Previous or next record', source: 'v2: L2Page pager' },
  ...(['questmap', 'diagram', 'picture'] as const).flatMap((surface): KeyBinding[] => [
    { scope: 'item', surface, keys: ['+', '='], action: `${surface}.zoomIn`, label: 'Zoom in', source: 'surface.js:289' },
    { scope: 'item', surface, keys: ['-'], action: `${surface}.zoomOut`, label: 'Zoom out', source: 'surface.js:290' },
    { scope: 'item', surface, keys: ['0'], action: `${surface}.fit`, label: 'Fit it to the page', source: 'surface.js:291' },
  ]),
  ...ARROWS.flatMap(([key, way]): KeyBinding[] => [
    { scope: 'item', surface: 'questmap', keys: [key], action: `questmap.${way}`, label: `Move the map ${way}`, line: 'Move the map', source: 'v2: MapPieceStage' },
    { scope: 'item', surface: 'questmap', keys: [`Shift+${key}`], action: `questmap.${way}Far`, label: `Move the map ${way}, a larger step`, line: 'Move it in larger steps', source: 'v2: MapPieceStage' },
    { scope: 'item', surface: 'diagram', keys: [key], action: `diagram.${way}`, label: `The nearest box or row ${way === 'up' ? 'above' : way === 'down' ? 'below' : `on the ${way}`}`, line: 'Go to the nearest box or row', source: 'v2: Diagram' },
  ]),
  { scope: 'item', surface: 'diagram', keys: ['Enter'], action: 'diagram.select', label: 'Select it, to read it in full', yields: true, source: 'v2: Diagram' },
  { scope: 'item', surface: 'diagram', keys: ['Escape'], action: 'diagram.clear', label: 'Clear the selection, then back to the room', source: 'v2: Diagram' },
  { scope: 'item', surface: 'steps', keys: ['Escape'], action: 'steps.overview', label: 'Back to the whole record, then to the room', source: 'v2: pipeline record' },

  /* hall: the Match Cut */
  { scope: 'hall', keys: ['Escape'], action: 'hall.back', label: 'Step back: clear the search, leave the note, then back to the plan', inInputs: true, source: 'hall.js:549-551' },
  { scope: 'hall', keys: ['/'], action: 'hall.search', label: 'Search the queue', source: 'hall.js:558' },
  { scope: 'hall', keys: ['j', 'ArrowDown', ']'], action: 'hall.next', label: 'Next item', line: 'Next or previous item', source: 'hall.js:562-563' },
  { scope: 'hall', keys: ['k', 'ArrowUp', '['], action: 'hall.prev', label: 'Previous item', line: 'Next or previous item', source: 'hall.js:562-563' },
  // One action per digit: a handler receives the binding, not the key, so `n` must be in the action (WP-U4).
  ...DIGITS_1_9.map((d): KeyBinding => ({ scope: 'hall', keys: [d], action: `hall.choose.${d}`, label: `Choose option ${d}; for a voice, play take ${d}`, line: 'Choose an option, or play a voice take', source: 'hall.js:572-573' })),
  { scope: 'hall', keys: ['y'], action: 'hall.keep', label: 'Keep the chosen option', source: 'v3: keep several' },
  { scope: 'hall', keys: ['x'], action: 'hall.drop', label: 'Drop the chosen option', source: 'v3: keep several' },
  { scope: 'hall', keys: ['f'], action: 'hall.finish', label: 'Finish with what you kept', source: 'v3: keep several' },
  { scope: 'hall', keys: ['n'], action: 'hall.note', label: 'Write a note', source: 'hall.js:565' },
  { scope: 'hall', keys: ['Enter'], action: 'hall.confirm', label: 'Confirm the choice', source: 'hall.js:576' },
  { scope: 'hall', keys: ['Mod+Enter'], action: 'hall.confirm', label: 'Confirm from the note', inInputs: true, source: 'hall.js:552' },
  { scope: 'hall', keys: ['Mod+z'], action: 'hall.undo', label: 'Explains how to change a recorded answer', source: 'hall.js:557' },
  { scope: 'hall', keys: ['p'], action: 'hall.pickVoice', label: 'Pick the voice that is playing', source: 'hall.js:566' },
  { scope: 'hall', keys: ['h'], action: 'hall.record', label: 'History and sources of this item', source: 'hall.js:567' },
  { scope: 'hall', keys: ['c'], action: 'hall.compare', label: 'Compare two options side by side', source: 'hall.js:568' },
  { scope: 'hall', keys: ['Space'], action: 'hall.play', label: 'Play or pause the voice or the clips', source: 'hall.js:569' },

  /* find */
  { scope: 'find', keys: ['Escape', 'Mod+k'], action: 'find.close', label: 'Close Find', inInputs: true, source: 'catalog.js:308' },
  { scope: 'find', keys: ['ArrowUp'], action: 'find.prev', label: 'Previous result', line: 'Move between results', yields: true, inInputs: true, source: 'find.js:20' },
  { scope: 'find', keys: ['ArrowDown'], action: 'find.next', label: 'Next result', line: 'Move between results', yields: true, inInputs: true, source: 'find.js:20' },
  { scope: 'find', keys: ['PageUp'], action: 'find.pageUp', label: 'Eight results back', line: 'Eight results at a time', inInputs: true, source: 'find.js:20' },
  { scope: 'find', keys: ['PageDown'], action: 'find.pageDown', label: 'Eight results on', line: 'Eight results at a time', inInputs: true, source: 'find.js:20' },
  { scope: 'find', keys: ['Enter'], action: 'find.go', label: 'Open the result', yields: true, inInputs: true, source: 'find.js:23' },

  /* dialog: any open dialog; the match compare is its surface */
  { scope: 'dialog', keys: ['Escape'], action: 'dialog.close', label: 'Close', inInputs: true, source: 'hall.js:544; detail.js:439' },
  { scope: 'dialog', surface: 'keys', keys: ['?'], action: 'dialog.close', label: 'Close this list', source: 'v2: KeysDialog' },
  { scope: 'dialog', surface: 'match', keys: ['1'], action: 'match.pick', label: 'Pick the left one', line: 'Pick the left or the right one', source: 'match.js:221-227' },
  { scope: 'dialog', surface: 'match', keys: ['2'], action: 'match.pickRight', label: 'Pick the right one', line: 'Pick the left or the right one', source: 'match.js:221-227' },
  { scope: 'dialog', surface: 'match', keys: ['ArrowRight'], action: 'match.film', label: 'Next option in the strip', line: 'Next or previous option in the strip', source: 'match.js:223' },
  { scope: 'dialog', surface: 'match', keys: ['ArrowLeft'], action: 'match.filmBack', label: 'Previous option in the strip', line: 'Next or previous option in the strip', source: 'match.js:223' },
  { scope: 'dialog', surface: 'match', keys: ['Space'], action: 'match.play', label: 'Play both', source: 'match.js' },
];
