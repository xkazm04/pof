import { getDb } from '@/lib/db';

/**
 * Which Claude model and thinking effort a thought's hidden run is started with (`--model`, `--effort`). The owner's
 * own Claude Code session is not affected: it keeps the model it was opened with.
 *
 * A row `agent-session` in `model_policy` replaces the default. The page that wrote those rows is gone; a row saved
 * before then still counts.
 */
export interface ModelChoice {
  model: 'haiku' | 'sonnet' | 'opus' | 'fable';
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
}

export const DEFAULT_THOUGHT_MODEL: ModelChoice = { model: 'opus', effort: 'medium' };

const MODELS: readonly string[] = ['haiku', 'sonnet', 'opus', 'fable'];
const EFFORTS: readonly string[] = ['low', 'medium', 'high', 'xhigh', 'max'];

export function thoughtModel(): ModelChoice {
  const db = getDb();
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'model_policy'").get()) return DEFAULT_THOUGHT_MODEL;
  const row = db.prepare("SELECT model, effort FROM model_policy WHERE task_class = 'agent-session'").get() as
    | { model: string; effort: string }
    | undefined;
  return row && MODELS.includes(row.model) && EFFORTS.includes(row.effort) ? (row as ModelChoice) : DEFAULT_THOUGHT_MODEL;
}
