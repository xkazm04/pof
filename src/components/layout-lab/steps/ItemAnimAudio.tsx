'use client';

import { StaticStepFrame } from './StaticStepFrame';
import { CliProduce } from './shared/CliProduce';
import { ChartPanel } from '@/components/layout-lab/ui/ChartPanel';
import { AssetTarget } from './shared/assetHonesty';
import { MeterBar } from '@/components/ui/MeterBar';
import { entitySlug, formatGpuMs, DEFAULT_ANIM_CLIPS, DEFAULT_VFX_VARIANTS, DEFAULT_SFX_CUES } from './itemsSteps';
import type { LabTheme } from '../theme';
import type { StepProps } from './stepProps';

/**
 * Deterministic sample bank for the SFX strip — derived once, not per render.
 *
 * It is a SYNTHETIC sine trace, not the item's audio: the SFX artifact carries cue names
 * and loudness targets only (`itemsSteps.ts` → `{ cues }`), and nothing in this pipeline
 * decodes a SoundCue. It used to render unlabelled beside "Cues · loudness", reading as the
 * produced waveform; the panel now says what it is. When a future produce writes real
 * samples on `data.waveform`, {@link ItemSFX} shows those instead and drops the caveat.
 */
const PLACEHOLDER_SAMPLES = Array.from({ length: 48 }, (_, i) => Math.sin(i * 0.7) * 0.5 + 0.5);

function Row({ t, name, right, on }: { t: LabTheme; name: string; right: string; on: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0', borderTop: `1px solid ${t.line}`, fontSize: 15 }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, color: on ? t.text : t.muted }}>
        <span style={{ width: 8, height: 8, borderRadius: 999, background: on ? t.ok : t.line, flexShrink: 0 }} />{name}
      </span>
      <span className={t.fontMono} style={{ fontSize: 14, color: on ? t.inkDeep : t.muted }}>{on ? right : '—'}</span>
    </div>
  );
}

/** Items · Animations. View: clip set (persisted). Produce: retarget. */
export function ItemAnimations({ t, entity, step }: StepProps) {
  return (
    <StaticStepFrame t={t} entity={entity} step={step} panels={({ art, runProduce, liveEligible, live, stepPrompt }) => {
      const clips = (art?.data?.clips ?? []) as [string, string][];
      const rows = clips.length ? clips : DEFAULT_ANIM_CLIPS;
      const made = clips.length > 0;
      return [
        { label: 'Clip set', node: <div>{rows.map(([n, dur]) => <Row key={n} t={t} name={n} right={dur} on={made} />)}</div> },
        { label: 'Skeleton · source', node: (
          <div style={{ display: 'grid', gap: 10 }}>
            <span className={t.fontMono} style={{ fontSize: 14, color: t.muted }}>skeleton: SK_Mannequin</span>
            <span style={{ fontSize: 14, color: t.muted, lineHeight: 1.55 }}>Clips retarget from the shared mannequin library; per-weapon timing comes from the Attributes step (attack speed).</span>
            {made && art?.ueAssets?.[0] && <AssetTarget t={t} path={art.ueAssets[0]} />}
          </div>
        ) },
        { label: 'Produce', node: (
          <CliProduce t={t} label="Produce anim / retarget" rows={3} liveEligible={liveEligible}
            note={live
              ? 'Live CLI session: this item’s clips were authored for it and graded by the server.'
              : `Stub: records the default clip set and declares A_${entitySlug(entity)}_Equip — nothing is written to the UE project.`}
            buildPrompt={stepPrompt} onComplete={runProduce} />
        ) },
      ];
    }} />
  );
}

/** Items · VFX. View: variant set + GPU budget (persisted). Produce: Niagara. */
export function ItemVFX({ t, entity, step }: StepProps) {
  return (
    <StaticStepFrame t={t} entity={entity} step={step} panels={({ art, runProduce, liveEligible, live, stepPrompt }) => {
      const variants = (art?.data?.variants ?? []) as [string, string][];
      const made = variants.length > 0;
      // No recorded cost is not a cost of 0 ms: no number and no green meter until there is one.
      const cost = typeof art?.data?.cost === 'number' && Number.isFinite(art.data.cost) ? art.data.cost : null;
      const CAP = Number((art?.data?.cap as number) ?? 0.8);
      return [
        { label: 'Variants', node: <div>{(made ? variants : DEFAULT_VFX_VARIANTS).map(([n, s]) => <Row key={n} t={t} name={n} right={s} on={made} />)}</div> },
        { label: 'GPU budget', node: (
          <div style={{ display: 'grid', gap: 8 }}>
            {cost !== null && (
              <MeterBar value={cost} max={CAP} overflow height={16} color={cost <= CAP ? t.ok : t.bad}
                ariaLabel="VFX GPU cost vs frame budget" valueText={`${formatGpuMs(cost, CAP)} ms of ${CAP} ms`} />
            )}
            <span data-testid="vfx-gpu-cost" className={t.fontMono} style={{ fontSize: 14, color: t.muted }}>
              {cost === null ? `No GPU cost recorded yet. The frame budget is ${CAP} ms.` : `${formatGpuMs(cost, CAP)} ms of ${CAP} ms frame budget`}
            </span>
          </div>
        ) },
        { label: 'Produce', node: (
          <CliProduce t={t} label="Produce Niagara" rows={3} liveEligible={liveEligible}
            note={live
              ? 'Live CLI session: this item’s VFX variants and GPU cost were authored for it and graded by the server.'
              : `Stub: records the default variant set and declares NS_${entitySlug(entity)}_Use — nothing is written to the UE project.`}
            buildPrompt={stepPrompt} onComplete={runProduce} />
        ) },
      ];
    }} />
  );
}

/** Items · SFX. View: cue set + loudness + waveform (persisted). Produce: import set. */
export function ItemSFX({ t, entity, step }: StepProps) {
  return (
    <StaticStepFrame t={t} entity={entity} step={step} panels={({ art, runProduce, liveEligible, live, stepPrompt }) => {
      const cues = (art?.data?.cues ?? []) as [string, string][];
      const made = cues.length > 0;
      const rows = made ? cues : DEFAULT_SFX_CUES;
      const recorded = (art?.data?.waveform ?? null) as number[] | null;
      const real = Array.isArray(recorded) && recorded.length > 0;
      return [
        { label: 'Cues · loudness', node: <div>{rows.map(([n, dur]) => <Row key={n} t={t} name={n} right={dur} on={made} />)}</div> },
        { label: real ? 'Waveform' : 'Waveform (placeholder)', node: (
          <div style={{ display: 'grid', gap: 8 }}>
            <ChartPanel t={t} variant="waveform" samples={real ? recorded : PLACEHOLDER_SAMPLES} active={made}
              ariaLabel={real ? 'SFX waveform — recorded samples' : 'placeholder waveform — not the produced audio'} />
            <span data-testid="sfx-waveform-provenance" style={{ fontSize: 14, color: t.muted, lineHeight: 1.55 }}>
              {real
                ? 'Samples recorded on this step’s artifact.'
                : 'Synthetic trace — not the produced audio. This step’s artifact records cue names and loudness targets only; nothing here decodes a SoundCue.'}
            </span>
          </div>
        ) },
        { label: 'Produce', node: (
          <CliProduce t={t} label="Produce SFX cue set" rows={3} liveEligible={liveEligible}
            note={live
              ? 'Live CLI session: this item’s SFX cues were authored for it and graded by the server.'
              : `Stub: records the default cue set and declares SC_${entitySlug(entity)} — nothing is imported to the UE project.`}
            buildPrompt={stepPrompt} onComplete={runProduce} />
        ) },
      ];
    }} />
  );
}
