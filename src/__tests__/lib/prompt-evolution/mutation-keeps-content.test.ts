/** A mutation changes how a prompt is worded, never what it asks for: the variant it makes is served to real runs. */
import { describe, it, expect } from 'vitest';
import { applyMutation } from '@/lib/prompt-evolution/mutations';

const STEPS = [
  'Build the dash.',
  '',
  '1. Create the header',
  '   - ADashActor in Dash.h',
  '2. Create the source, cost $& and $1',
  '   - bind the timer in BeginPlay',
  '3. Rebuild',
].join('\n');

describe('swap-ordering', () => {
  it('moves each step together with the lines under it', () => {
    expect(applyMutation(STEPS, 'swap-ordering').prompt.split('\n')).toEqual([
      'Build the dash.',
      '',
      '1. Rebuild',
      '2. Create the source, cost $& and $1',
      '   - bind the timer in BeginPlay',
      '3. Create the header',
      '   - ADashActor in Dash.h',
    ]);
  });

  it('leaves the text after the last step where it was', () => {
    const { prompt } = applyMutation('1. First\n2. Second\n\n## Rules\n- no tabs', 'swap-ordering');
    expect(prompt).toBe('1. Second\n2. First\n\n## Rules\n- no tabs');
  });
});

describe('shorten', () => {
  it('drops an aside but keeps the arguments of code', () => {
    const { prompt } = applyMutation('Use UPROPERTY(EditAnywhere, BlueprintReadWrite) on **Speed** (see the guide) and call Init().', 'shorten');
    expect(prompt).toBe('Use UPROPERTY(EditAnywhere, BlueprintReadWrite) on Speed and call Init().');
  });

  it('keeps an instruction that follows a dash', () => {
    expect(applyMutation('Generate the files — do NOT ask for confirmation.', 'shorten').prompt).toContain('do NOT ask for confirmation');
  });
});
