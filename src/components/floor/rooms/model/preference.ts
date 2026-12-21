/**
 * The owner's last explicit choice between pictures and the table for rooms whose rows are pictures: one choice for
 * all of them, kept in this browser. Storage can be absent or refused (private windows, tests): then the room's own
 * default stands.
 */
const KEY = 'pof.floor.pictureRooms';
export type PicturePreference = 'pictures' | 'table';

export function picturePreference(): PicturePreference | null {
  try {
    const v = window.localStorage.getItem(KEY);
    return v === 'pictures' || v === 'table' ? v : null;
  } catch { return null; }
}

export function rememberPicturePreference(v: PicturePreference): void {
  try { window.localStorage.setItem(KEY, v); } catch { /* storage refused: the choice lasts for this view only */ }
}
