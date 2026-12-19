'use client';

import { Command } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { motionSafe } from '@/lib/motion';
import {
  ACCENT_CYAN, OVERLAY_WHITE, STATUS_ERROR,
  OPACITY_5, OPACITY_8, OPACITY_10, OPACITY_12, OPACITY_25,
  GLOW_SM, withOpacity,
} from '@/lib/chart-colors';
import { BlueprintPanel, SectionHeader } from '../_shared/design';
import { useResolvedBindings } from '@/stores/characterBlueprintStore';
import { KEYBOARD_ROWS, type KeyDef } from '@/lib/seed-data/sub_character/data';
import { isMouseKey } from '@/lib/character/input-bindings';

const DRAWN_KEYS = new Set(KEYBOARD_ROWS.flat().map((k) => k.key));
import { KeyboardKey } from './KeyboardKey';
import { MouseWidget } from './MouseWidget';

export function KeyboardVisualization() {
  // Keys, mouse and legend all read the one resolved (persisted) binding state.
  const resolved = useResolvedBindings();
  const conflictCount = resolved.conflicts.size;
  // Legend swatches pulse opacity only — not a positional key, so the root
  // MotionConfig would keep looping them for a motion-sensitive user.
  const prefersReduced = useReducedMotion();
  // A rebind can land on any capturable key (Tab, arrows, F-keys, punctuation);
  // keys the drawn layout lacks get an extra row so no binding vanishes from the map.
  const offMap: KeyDef[] = [...resolved.keyMap.keys()]
    .filter((k) => !DRAWN_KEYS.has(k) && !isMouseKey(k))
    .map((k) => ({ key: k, widthClass: k.length > 2 ? 'px-2 min-w-8' : undefined }));
  return (
    <BlueprintPanel className="p-4">
      <SectionHeader icon={Command} label="Input Binding Map" color={ACCENT_CYAN} />

      <div className="flex gap-6 items-start">
        {/* ── 3D Keyboard ───────────────────────────────────────────────── */}
        <div
          className="rounded-xl border border-border/20 bg-surface/30 p-4 relative"
          style={{ perspective: '800px' }}
        >
          <div style={{ transform: 'rotateX(8deg)' }}>
            <div className="space-y-1.5">
              {KEYBOARD_ROWS.map((row, ri) => (
                <motion.div
                  key={ri}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: ri * 0.06, duration: 0.3 }}
                  className="flex gap-1.5"
                  style={{ paddingLeft: ri === 1 ? 10 : ri === 2 ? 20 : 0 }}
                >
                  {row.map((kd) => (
                    <KeyboardKey
                      key={kd.key}
                      kd={kd}
                      binding={resolved.keyMap.get(kd.key)}
                      conflict={resolved.conflicts.get(kd.key)}
                    />
                  ))}
                </motion.div>
              ))}
              {offMap.length > 0 && (
                <div className="flex gap-1.5 items-center pt-1" data-testid="keyboard-offmap-row">
                  <span className="text-xs font-mono text-text-muted mr-1">Other</span>
                  {offMap.map((kd) => (
                    <KeyboardKey
                      key={kd.key}
                      kd={kd}
                      binding={resolved.keyMap.get(kd.key)}
                      conflict={resolved.conflicts.get(kd.key)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <MouseWidget resolved={resolved} />
      </div>

      {/* ── Legend ───────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-5 mt-4 pt-3 border-t border-border/15">
        <span className="flex items-center gap-2 text-xs font-mono text-text-muted">
          <span
            className="w-4 h-4 rounded-md border"
            style={{
              background: `linear-gradient(180deg, ${withOpacity(ACCENT_CYAN, OPACITY_10)}, ${withOpacity(ACCENT_CYAN, OPACITY_5)})`,
              borderColor: withOpacity(ACCENT_CYAN, OPACITY_25),
              boxShadow: `${GLOW_SM} ${withOpacity(ACCENT_CYAN, OPACITY_12)}`,
            }}
          />
          Bound (tinted by ability category)
        </span>
        <span className="flex items-center gap-2 text-xs font-mono text-text-muted">
          <span
            className="w-4 h-4 rounded-md border"
            style={{
              background: `linear-gradient(180deg, ${withOpacity(OVERLAY_WHITE, OPACITY_5)}, transparent)`,
              borderColor: withOpacity(OVERLAY_WHITE, OPACITY_8),
            }}
          />
          Unbound
        </span>
        {conflictCount > 0 && (
          <span className="flex items-center gap-2 text-xs font-mono text-text-muted">
            <motion.span
              className="w-4 h-4 rounded-md border-2"
              style={{ borderColor: STATUS_ERROR }}
              animate={{ opacity: [0.3, 1, 0.3] }}
              transition={motionSafe({ duration: 1.5, repeat: Infinity }, prefersReduced)}
            />
            <span style={{ color: STATUS_ERROR }}>
              {conflictCount} conflict{conflictCount > 1 ? 's' : ''}
            </span>
          </span>
        )}
        <span className="flex items-center gap-2 text-xs font-mono text-text-muted ml-auto">
          <motion.span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: ACCENT_CYAN }}
            animate={{ opacity: [0.3, 1, 0.3] }}
            transition={motionSafe({ duration: 2, repeat: Infinity }, prefersReduced)}
          />
          {resolved.keyMap.size} keys bound
        </span>
      </div>
    </BlueprintPanel>
  );
}
