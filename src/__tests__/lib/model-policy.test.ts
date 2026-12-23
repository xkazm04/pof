/** The model a thought's hidden run is started with: the default, a saved row, and a row that names no known model. */
import { afterEach, describe, expect, it } from 'vitest';
import { buildCliArgs } from '@/lib/claude-terminal/cli-service';
import { getDb } from '@/lib/db';
import { DEFAULT_THOUGHT_MODEL, thoughtModel } from '@/lib/model-policy';

const save = (model: string, effort: string) => {
  getDb().exec('CREATE TABLE IF NOT EXISTS model_policy (task_class TEXT PRIMARY KEY, model TEXT NOT NULL, effort TEXT NOT NULL)');
  getDb().prepare("INSERT OR REPLACE INTO model_policy (task_class, model, effort) VALUES ('agent-session', ?, ?)").run(model, effort);
};
afterEach(() => { getDb().exec('DROP TABLE IF EXISTS model_policy'); });

describe('thoughtModel', () => {
  it('is the default when nothing was ever saved, and creates no table to find out', () => {
    expect(thoughtModel()).toEqual(DEFAULT_THOUGHT_MODEL);
    expect(getDb().prepare("SELECT 1 FROM sqlite_master WHERE name = 'model_policy'").get()).toBeUndefined();
  });

  it('is the saved row, and the default for a row that names no known model or effort', () => {
    save('sonnet', 'high');
    expect(thoughtModel()).toEqual({ model: 'sonnet', effort: 'high' });
    save('gpt-4', 'high');
    expect(thoughtModel()).toEqual(DEFAULT_THOUGHT_MODEL);
    save('opus', 'turbo');
    expect(thoughtModel()).toEqual(DEFAULT_THOUGHT_MODEL);
  });

  it('reaches the command line as --model and --effort, after the base arguments', () => {
    const args = buildCliArgs(DEFAULT_THOUGHT_MODEL);
    expect(args.slice(0, buildCliArgs().length)).toEqual(buildCliArgs());
    expect(args[args.indexOf('--model') + 1]).toBe('opus');
    expect(args[args.indexOf('--effort') + 1]).toBe('medium');
  });
});
