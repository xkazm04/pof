/** Where each physical control stands on the drawn pad and keyboard. Ids are the source's own (`FaceButton_Left`, `KeyW`). */
export const PAD = { w: 1040, h: 548 } as const;
export interface Spot { x: number; y: number; r: number; side: 'left' | 'right'; order: number }

const CENTER = { left: [418, 236], dpad: [468, 338], right: [572, 338], face: [644, 236] } as const;
export const PAD_SPOTS: Readonly<Record<string, Spot>> = {
  LeftTriggerAxis: { x: 404, y: 78, r: 0, side: 'left', order: 0 },
  LeftShoulder: { x: 404, y: 118, r: 0, side: 'left', order: 1 },
  Special_Left: { x: 484, y: 196, r: 9, side: 'left', order: 2 },
  Left2D: { x: CENTER.left[0], y: CENTER.left[1], r: 40, side: 'left', order: 3 },
  LeftThumbstick: { x: CENTER.left[0], y: CENTER.left[1], r: 22, side: 'left', order: 4 },
  DPad_Up: { x: CENTER.dpad[0], y: CENTER.dpad[1] - 26, r: 12, side: 'left', order: 5 },
  DPad_Left: { x: CENTER.dpad[0] - 26, y: CENTER.dpad[1], r: 12, side: 'left', order: 6 },
  DPad_Right: { x: CENTER.dpad[0] + 26, y: CENTER.dpad[1], r: 12, side: 'left', order: 7 },
  DPad_Down: { x: CENTER.dpad[0], y: CENTER.dpad[1] + 26, r: 12, side: 'left', order: 8 },
  RightTriggerAxis: { x: 636, y: 78, r: 0, side: 'right', order: 0 },
  RightShoulder: { x: 636, y: 118, r: 0, side: 'right', order: 1 },
  Special_Right: { x: 556, y: 196, r: 9, side: 'right', order: 2 },
  FaceButton_Top: { x: CENTER.face[0], y: CENTER.face[1] - 32, r: 15, side: 'right', order: 3 },
  FaceButton_Left: { x: CENTER.face[0] - 32, y: CENTER.face[1], r: 15, side: 'right', order: 5 },
  FaceButton_Right: { x: CENTER.face[0] + 32, y: CENTER.face[1], r: 15, side: 'right', order: 4 },
  FaceButton_Bottom: { x: CENTER.face[0], y: CENTER.face[1] + 32, r: 15, side: 'right', order: 6 },
  RightX: { x: CENTER.right[0], y: CENTER.right[1], r: 40, side: 'right', order: 7 },
  RightY: { x: CENTER.right[0], y: CENTER.right[1], r: 40, side: 'right', order: 8 },
  RightThumbstick: { x: CENTER.right[0], y: CENTER.right[1], r: 22, side: 'right', order: 9 },
};

export interface Cap { code: string; text: string; x: number; y: number; w: number; h: number }
export const BOARD = { w: 1056, h: 486 } as const;

const U = 68; const GAP = 5; const H = 76;
const ROWS: readonly (readonly [string, string, number?][])[] = [
  [['Backquote', '`', 0.8], ...'1234567890'.split('').map((c) => [`Digit${c}`, c] as [string, string])],
  [['Tab', 'Tab', 1.2], ...'QWERTYUIOP'.split('').map((c) => [`Key${c}`, c] as [string, string])],
  [['CapsLock', 'Caps', 1.45], ...'ASDFGHJKL'.split('').map((c) => [`Key${c}`, c] as [string, string])],
  [['ShiftLeft', 'Left Shift', 1.85], ...'ZXCVBNM'.split('').map((c) => [`Key${c}`, c] as [string, string]), ['Comma', ','], ['Period', '.']],
  [['ControlLeft', 'Ctrl', 1.2], ['MetaLeft', 'Win'], ['AltLeft', 'Alt', 1.1], ['Space', 'Space', 5.2]],
];
export const CAPS: readonly Cap[] = [
  { code: 'Escape', text: 'Esc', x: 14, y: 14, w: 76, h: 58 },
  ...ROWS.flatMap((row, r) => {
    let x = 14;
    return row.map(([code, text, units]): Cap => {
      const w = Math.round((units ?? 1) * U) + ((units ?? 1) > 1 ? GAP : 0);
      const cap = { code, text, x, y: 14 + 58 + GAP * 2 + r * (H + GAP), w, h: H };
      x += w + GAP;
      return cap;
    });
  }),
  ...([['ArrowUp', '\u2191', 1, 0], ['ArrowLeft', '\u2190', 0, 1], ['ArrowDown', '\u2193', 1, 1], ['ArrowRight', '\u2192', 2, 1]] as const).map(([code, text, c, r]) => ({ code, text, x: 842 + c * 69, y: 14 + 58 + GAP * 2 + (3 + r) * (H + GAP), w: 64, h: H })),
];
/** Mouse parts, listed beside the drawn mouse from top to bottom. */
export const MOUSE = [['MouseLeft', 'Left button'], ['MouseRight', 'Right button'], ['MouseWheelAxis', 'Wheel'], ['MouseMiddle', 'Wheel press'], ['MouseXY', 'Moving the mouse']] as const;
