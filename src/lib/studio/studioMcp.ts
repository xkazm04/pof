/** The Studio's names for the MCP config every session Poof starts uses (`dispatch/pofMcpConfig.ts`), and its log folder. */
import path from 'node:path';
import { agentRunDir } from '@/lib/dispatch/pofMcpConfig';

export {
  ensurePofMcpConfig as ensureStudioMcpConfig, pofMcpConfigForTurn as studioMcpConfigForTurn, pofMcpConfigPath as studioMcpConfigPath,
} from '@/lib/dispatch/pofMcpConfig';

/** Where Studio sessions' terminal logs go (never inside the game worktree). */
export function studioLogDir(env: Readonly<Record<string, string | undefined>> = process.env): string {
  return path.join(agentRunDir(env), 'logs');
}
