/** Server-only: the files a Combat lab read will date, asked of git together before the read so no page waits on it. */
import { floorGame } from '../game';
import { primeDates } from './history';
import { combatPointers } from './results';
import { sessionFiles } from './sessions';
import { tableFiles } from './sides';

export async function primeCombat(gameId: string): Promise<void> {
  try {
    const game = floorGame(gameId);
    if (!game.ok) return;
    const { root } = game.data;
    await primeDates([...combatPointers(game.data).map((p) => ({ root, rel: p.file })), ...tableFiles(game.data), ...sessionFiles(game.data)]);
  } catch { /* the read itself says what is wrong */ }
}
