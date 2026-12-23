/** A report a test's passing check can name: a real file in Poof's area for the game, beside the test database. */
import fs from 'node:fs';
import path from 'node:path';
import { pofGameDir } from '@/lib/floor/read/places';

const made: string[] = [];

/** Writes `report.json` for the game and returns the reference a check names it by. */
export function keptReport(gameId: string): string {
  const at = path.join(pofGameDir(gameId), 'report.json');
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, '{}');
  made.push(at);
  return 'report.json';
}

/** Takes away the files this test wrote (the files only, never a folder). */
export function dropReports(): void {
  for (const f of made.splice(0)) if (fs.existsSync(f)) fs.unlinkSync(f);
}
