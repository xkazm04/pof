/**
 * Deterministic fixtures for the STANDALONE prompt builders (`src/lib/prompts/`).
 *
 * One representative invocation per builder file, so both rails can iterate the
 * same table instead of duplicating fixtures:
 * - `standalone-builder-knowledge.test.ts` — asserts module knowledge routing
 *   reaches every builder (Direction 1);
 * - `task-prompt-golden.test.ts` — byte-pins each builder's output (Direction 3).
 *
 * Every fixture is a plain literal (no `Date.now()`, no randomness) so the
 * produced prompt is a pure function of `ProjectContext`.
 */

import { Boxes } from 'lucide-react';
import type { ProjectContext } from '@/lib/prompt-context';
import type { SubModuleId } from '@/types/modules';

import type { LevelDesignDocument, RoomNode } from '@/types/level-design';
import type { TestSuite } from '@/types/ai-testing';
import type { PPStudioEffect } from '@/types/post-process-studio';

import { buildRoomCodegenPrompt } from '@/lib/prompts/level-design';
import { buildMaterialConfiguratorPrompt } from '@/lib/prompts/material-configurator';
import { buildAnimationChecklistPrompt } from '@/lib/prompts/animation-checklist';
import { buildPostProcessPrompt } from '@/lib/prompts/post-process';
import { toStackSpec, type PostProcessStackSpec } from '@/lib/post-process-studio/stack-spec';
import { buildGenerateTestsPrompt } from '@/lib/prompts/ai-testing';

// ── Fixtures ────────────────────────────────────────────────────────────────

const ROOM: RoomNode = {
  id: 'room-1',
  name: 'Crypt Antechamber',
  type: 'combat',
  description: 'A cramped stone antechamber lit by guttering braziers.',
  encounterDesign: 'Two waves of skeletons, the second flanking from the side alcoves.',
  difficulty: 3,
  pacing: 'rising',
  x: 0,
  y: 0,
  linkedFiles: [],
  spawnEntries: [
    { id: 'sp-1', enemyClass: 'AARPGSkeleton', count: 3, spawnDelay: 0, wave: 1 },
    { id: 'sp-2', enemyClass: 'AARPGSkeletonArcher', count: 2, spawnDelay: 4, wave: 2 },
  ],
  tags: ['crypt', 'tutorial'],
};

const LEVEL_DOC: LevelDesignDocument = {
  id: 1,
  name: 'Crypt of the First King',
  description: 'The opening dungeon.',
  designNarrative: 'A descent from the chapel into the flooded royal crypt.',
  rooms: [ROOM],
  connections: [],
  difficultyArc: ['room-1'],
  pacingNotes: 'Rising tension into the boss antechamber.',
  syncStatus: 'unlinked',
  syncReport: [],
  lastGeneratedAt: null,
  lastCodeHash: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

/** Shared with the task-prompt golden rail — the `level-sync` task carries a whole doc. */
export { LEVEL_DOC as GOLDEN_LEVEL_DOC };

const MATERIAL_CONFIG: Parameters<typeof buildMaterialConfiguratorPrompt>[0] = {
  surfaceType: 'metal',
  features: ['emissive'],
  outputType: 'master',
  params: {
    roughness: { name: 'Roughness', min: 0, max: 1, defaultValue: 0.35, step: 0.01 },
    metallic: { name: 'Metallic', min: 0, max: 1, defaultValue: 1, step: 0.01 },
  },
};

/**
 * Shared with the `material-configurator` TASK golden: routing the builder through
 * the CLITask rail must not change one byte of the composed prompt.
 */
export { MATERIAL_CONFIG as GOLDEN_MATERIAL_CONFIG };

const ANIMATION_STEP: Parameters<typeof buildAnimationChecklistPrompt>[0] = {
  id: 'anim-3',
  number: 3,
  title: 'Locomotion blend space',
  type: 'code',
  icon: Boxes,
  description: 'Author the 2D locomotion blend space and drive it from the AnimInstance.',
  details: [
    'Create BS_Locomotion with Speed and Direction axes.',
    'Drive the axes from NativeUpdateAnimation.',
  ],
  prompt: 'Generate the UARPGAnimInstance that drives BS_Locomotion.',
};

const PP_EFFECT: PPStudioEffect = {
  id: 'bloom',
  name: 'Bloom',
  category: 'lighting',
  ueClass: 'FPostProcessSettings',
  description: 'Halo bleed from bright pixels.',
  enabled: true,
  priority: 0,
  gpuCostMs: 0.4,
  params: [
    {
      name: 'Intensity',
      description: 'Overall bloom strength.',
      type: 'float',
      defaultValue: 0.675,
      value: 1.2,
      min: 0,
      max: 8,
      step: 0.01,
      ueProperty: 'BloomIntensity',
    },
  ],
};

/**
 * Shared with the `post-process` TASK golden: the rail task must compose the
 * builder's output byte-for-byte. A disabled effect pins the omission line and
 * the preset name pins the preset note.
 */
export const GOLDEN_PP_SPEC: PostProcessStackSpec = toStackSpec(
  [PP_EFFECT, { ...PP_EFFECT, id: 'motion-blur', name: 'Motion Blur', enabled: false, priority: 1 }],
  '1080p',
  'Fantasy Bloom',
);

const TEST_SUITE: TestSuite = {
  id: 1,
  name: 'Skeleton Aggro Suite',
  description: 'Perception + chase behaviour for the crypt skeleton.',
  targetClass: 'AARPGEnemyAIController',
  scenarios: [
    {
      id: 1,
      suiteId: 1,
      name: 'Sees player at 50m',
      description: 'Player walks into the sight cone at 50 metres.',
      stimuli: [
        {
          id: 'st-1',
          type: 'perception_sight',
          label: 'Player enters sight at 50m',
          description: 'Spawn the player inside the sight cone at 5000 units.',
          params: { distance: '5000' },
        },
      ],
      expectedActions: [
        { id: 'ea-1', action: 'Enter Chase state', btNode: 'BTT_Chase', timeoutSeconds: 3 },
      ],
      status: 'ready',
      lastRunOutput: '',
      lastRunAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

// ── The table ───────────────────────────────────────────────────────────────

/** One representative invocation of a standalone builder. */
export interface StandaloneBuilderCase {
  /** Stable id — also the golden-snapshot name. Keep in sync with the file name. */
  name: string;
  /** The module the builder authors for (drives the expected knowledge routing). */
  module: SubModuleId;
  build: (ctx: ProjectContext) => string;
}

/**
 * Every standalone builder file, one representative call each. Adding a builder
 * file without adding it here fails `standalone-builder-knowledge.test.ts`'s
 * coverage guard.
 */
export const STANDALONE_BUILDERS: StandaloneBuilderCase[] = [
  { name: 'level-design', module: 'level-design', build: (ctx) => buildRoomCodegenPrompt(ROOM, LEVEL_DOC, ctx) },
  { name: 'material-configurator', module: 'materials', build: (ctx) => buildMaterialConfiguratorPrompt(MATERIAL_CONFIG, ctx) },
  { name: 'animation-checklist', module: 'animations', build: (ctx) => buildAnimationChecklistPrompt(ANIMATION_STEP, ctx) },
  { name: 'post-process', module: 'materials', build: (ctx) => buildPostProcessPrompt(GOLDEN_PP_SPEC, ctx) },
  { name: 'ai-testing', module: 'ai-behavior', build: (ctx) => buildGenerateTestsPrompt(TEST_SUITE, ctx) },
];
