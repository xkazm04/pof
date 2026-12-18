/**
 * The `file` store: export downloads a `.poofsave.json` (the SaveDoc itself), import lets the
 * player pick one and validates it with `parseSave` before the game ever sees it.
 *
 * Both run on the HOST page: the game frame is sandboxed without `allow-downloads` and without
 * `allow-same-origin`, so it can neither download nor open a picker on its own. A click inside the
 * frame grants user activation to its ancestors too (HTML user activation v2), so the host's
 * picker opens from the game's button press.
 */
import { parseSave, type SaveDoc } from '@pof-std/contracts';
import { refuse, saveHashMatches, type StoreResult } from './saveDoc.ts';

export interface FileSaveStore {
  available(): Promise<boolean>;
  export(save: SaveDoc): Promise<StoreResult<string>>;
  import(gameId: string): Promise<StoreResult<SaveDoc>>;
}

export interface FileStoreSeams {
  /** Hand `text` to the player as a download named `filename`. */
  download(filename: string, text: string): void;
  /** Let the player pick one file; resolve with its text, or undefined when they cancel. */
  pick(): Promise<string | undefined>;
}

export interface FileStoreOptions {
  seams: FileStoreSeams;
  /** Same meaning as the save store's `maxV`. */
  maxV?: number | ((gameId: string) => number | undefined);
  /** Largest file accepted, in characters. Default 5 MB. */
  maxChars?: number;
}

export const SAVE_FILE_SUFFIX = '.poofsave.json';

export function saveFileName(save: SaveDoc): string {
  return `${save.gameId}-${save.slot}-${save.at.replace(/[:.]/g, '-')}${SAVE_FILE_SUFFIX}`;
}

export function createFileStore(options: FileStoreOptions): FileSaveStore {
  const maxChars = options.maxChars ?? 5_000_000;
  const ceiling = (gameId: string): number | undefined =>
    typeof options.maxV === 'function' ? options.maxV(gameId) : options.maxV;
  return {
    async available() {
      return true;
    },
    async export(save) {
      const parsed = parseSave(save);
      if (!parsed.ok) return refuse('invalid', parsed.issues.map((i) => `${i.path}: ${i.message}`).join('; '));
      if (!saveHashMatches(parsed.value)) return refuse('invalid', 'hash does not match the payload');
      const name = saveFileName(parsed.value);
      try {
        options.seams.download(name, `${JSON.stringify(parsed.value, null, 2)}\n`);
      } catch {
        return refuse('unavailable', 'the download could not start');
      }
      return { ok: true, value: name };
    },
    async import(gameId) {
      let text: string | undefined;
      try {
        text = await options.seams.pick();
      } catch {
        return refuse('unavailable', 'the file picker could not open');
      }
      if (text === undefined) return refuse('refused-by-player', 'no file was picked');
      if (text.length > maxChars) return refuse('invalid', 'the file is too large to be a save');
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        return refuse('invalid', 'the file is not JSON');
      }
      const parsed = parseSave(json);
      if (!parsed.ok) return refuse('invalid', `not a pof.save/1 file: ${parsed.issues.map((i) => `${i.path}: ${i.message}`).join('; ')}`);
      const doc = parsed.value;
      if (doc.gameId !== gameId) return refuse('invalid', `the file is a save of ${doc.gameId}, not ${gameId}`);
      const max = ceiling(gameId);
      if (max !== undefined && doc.v > max) return refuse('newer-version', `save v${doc.v} is newer than v${max}`);
      if (!saveHashMatches(doc)) return refuse('invalid', 'the save fails its hash (damaged or edited)');
      return { ok: true, value: doc };
    },
  };
}

/** Default `download`: a Blob URL clicked through a temporary `<a download>`. */
export function domDownload(doc: Document): FileStoreSeams['download'] {
  return (filename, text) => {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = doc.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    doc.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
}

/** Default `pick`: a hidden `<input type=file>`; the `cancel` event (Chrome 113+, Safari 16.4+) resolves undefined. */
export function domPick(doc: Document): FileStoreSeams['pick'] {
  return () =>
    new Promise<string | undefined>((resolve, reject) => {
      const input = doc.createElement('input');
      input.type = 'file';
      input.accept = `${SAVE_FILE_SUFFIX},application/json`;
      input.style.display = 'none';
      const done = (): void => input.remove();
      input.addEventListener('change', () => {
        const file = input.files?.[0];
        done();
        if (file === undefined) resolve(undefined);
        else file.text().then(resolve, reject);
      });
      input.addEventListener('cancel', () => {
        done();
        resolve(undefined);
      });
      doc.body.appendChild(input);
      input.click();
    });
}
