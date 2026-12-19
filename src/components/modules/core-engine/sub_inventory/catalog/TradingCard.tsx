'use client';

import { useState, useCallback, useRef, forwardRef } from 'react';
import { Package } from 'lucide-react';
import Image from 'next/image';
import { OVERLAY_WHITE, STATUS_SUCCESS, STATUS_ERROR, STATUS_SUBDUED,
  withOpacity, OPACITY_10, OPACITY_20, OPACITY_5, OPACITY_8, OPACITY_25, OPACITY_12, OPACITY_30,
} from '@/lib/chart-colors';
import { motion, AnimatePresence } from 'framer-motion';
import { BlueprintPanel } from '../../unique-tabs/_design';
import type { ItemData } from '@/lib/seed-data/sub_inventory/data';
import { RARITY_COLORS, ITEM_SETS } from '@/lib/seed-data/sub_inventory/data';
import { TradingCardTooltip } from './TradingCardTooltip';
import { itemPower } from './itemComparison';
import { logger } from '@/lib/logger';

/* ── Pre-compute set membership ──────────────────────────────────────── */
const ITEM_SET_MAP = new Map<string, { setName: string; color: string }>();
for (const set of ITEM_SETS) {
  for (const piece of set.pieces) {
    ITEM_SET_MAP.set(piece.name, { setName: set.name, color: set.color });
  }
}

/* ── Slot icon map ───────────────────────────────────────────────────── */
const SLOT_ICONS: Record<string, string> = {
  Sword: '\u2694', Bow: '\uD83C\uDFF9', Staff: '\uD83E\uDE84', Dagger: '\uD83D\uDDE1',
  Axe: '\uD83E\uDE93', Mace: '\u2692', Polearm: '\u26B1', Baton: '\u26A1',
  Helm: '\uD83E\uDDE2', Chestplate: '\uD83D\uDEE1', Greaves: '\uD83E\uDDBF', Boots: '\uD83D\uDC62',
  Shield: '\uD83D\uDEE1', Ring: '\uD83D\uDC8D', Amulet: '\uD83D\uDCFF',
  Potion: '\uD83E\uDDEA', Elixir: '\u2728',
};

/* ── Trading Card ──────────────────────────────────────────────────────── */

interface TradingCardProps {
  item: ItemData;
  tabIndex?: number;
  onFocus?: () => void;
  /**
   * Keyboard equivalent of clicking the card (opens the item detail drawer).
   * When omitted, Enter falls back to toggling the hover tooltip as before.
   */
  onActivate?: () => void;
}

export const TradingCard = forwardRef<HTMLDivElement, TradingCardProps>(
function TradingCard({ item, tabIndex, onFocus: onFocusProp, onActivate }, ref) {
  // rarity is a free string; an off-ladder value must not paint invalid `undefined…` colours.
  const color = RARITY_COLORS[item.rarity] ?? STATUS_SUBDUED;
  const [showTooltip, setShowTooltip] = useState(false);
  // Keyed by path: a new imagePath retries. Add Item sets imagePath before the CLI has written the
  // file, so a 404 falls back to the same placeholder an image-less item gets.
  const [failedImagePath, setFailedImagePath] = useState<string | null>(null);
  const [isFocusVisible, setIsFocusVisible] = useState(false);
  const hoverTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleMouseEnter = useCallback(() => {
    hoverTimeout.current = setTimeout(() => setShowTooltip(true), 150);
  }, []);
  const handleMouseLeave = useCallback(() => {
    if (hoverTimeout.current) clearTimeout(hoverTimeout.current);
    setShowTooltip(false);
  }, []);
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    // Enter mirrors the mouse click (open details); Space keeps the quick stat tooltip.
    if (e.key === 'Enter') {
      e.preventDefault(); e.stopPropagation();
      if (onActivate) onActivate(); else setShowTooltip(prev => !prev);
    }
    else if (e.key === ' ') { e.preventDefault(); e.stopPropagation(); setShowTooltip(prev => !prev); }
    else if (e.key === 'Escape' && showTooltip) { e.preventDefault(); setShowTooltip(false); }
  }, [showTooltip, onActivate]);
  const handleFocus = useCallback((e: React.FocusEvent<HTMLDivElement>) => {
    if (e.target.matches(':focus-visible')) setIsFocusVisible(true);
    onFocusProp?.();
  }, [onFocusProp]);
  const handleBlur = useCallback(() => { setIsFocusVisible(false); setShowTooltip(false); }, []);

  return (
    <motion.div ref={ref} layout
      initial={{ opacity: 0, scale: 0.8, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.8, y: -20, transition: { duration: 0.2 } }}
      transition={{ type: 'spring', stiffness: 350, damping: 25 }} whileHover={{ y: -5, scale: 1.02 }}
      tabIndex={tabIndex} role="gridcell" aria-label={`${item.name}, ${item.rarity} ${item.type}`}
      onKeyDown={handleKeyDown} onFocus={handleFocus} onBlur={handleBlur}
      className="group relative h-full"
      style={{ perspective: 1000, outline: isFocusVisible ? `2px solid ${color}` : 'none', outlineOffset: isFocusVisible ? '2px' : undefined }}
      onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave}
    >
      <BlueprintPanel color={color} className="h-full flex flex-col border-2 shadow-xl transition-all duration-300"
        noBrackets
      >
        <div className="absolute inset-0 pointer-events-none" style={{ background: `linear-gradient(to bottom right, ${withOpacity(OVERLAY_WHITE, OPACITY_5)}, transparent)` }} />
        <div className="absolute -inset-[100%] -rotate-45 translate-x-[-100%] group-hover:translate-x-[100%] transition-transform duration-1000 pointer-events-none z-20" style={{ background: `linear-gradient(to right, transparent, ${withOpacity(OVERLAY_WHITE, OPACITY_10)}, transparent)` }} />

        {/* Header */}
        <div className="p-4 border-b relative" style={{ borderColor: `${withOpacity(color, OPACITY_20)}`, backgroundColor: `${withOpacity(color, OPACITY_8)}` }}>
          <div className="absolute top-0 right-0 w-24 h-24 blur-2xl rounded-full pointer-events-none opacity-50" style={{ backgroundColor: color }} />
          <div className="relative z-10 flex justify-between items-start">
            <div className="flex items-start gap-2">
              {/* Slot icon */}
              <span className="text-lg leading-none mt-0.5 opacity-70" role="img" aria-label={item.subtype}>
                {SLOT_ICONS[item.subtype] ?? '\uD83D\uDCE6'}
              </span>
              <div>
                <h3 className="text-sm font-bold text-text leading-tight" style={{ textShadow: `0 0 12px ${withOpacity(color, OPACITY_25)}` }}>{item.name}</h3>
                <p className="text-xs font-mono uppercase tracking-[0.15em] mt-1 opacity-80" style={{ color }}>{item.rarity} {item.subtype}</p>
              </div>
            </div>
            {/* Power badge */}
            <div className="flex flex-col items-center px-2 py-1 rounded-md border text-xs font-mono font-bold"
              style={{ borderColor: withOpacity(color, OPACITY_30), backgroundColor: withOpacity(color, OPACITY_12), color }}>
              <span className="text-xs opacity-60 uppercase">PWR</span>
              <span>{itemPower(item)}</span>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="p-4 flex-1 flex flex-col gap-3 relative z-10 bg-surface/50">
          <div className="w-full h-24 rounded-lg bg-surface-deep border flex items-center justify-center relative overflow-hidden group-hover:border-text-muted/50 transition-colors" style={{ borderColor: `${withOpacity(color, OPACITY_12)}` }}>
            {item.imagePath && item.imagePath !== failedImagePath ? (
              <Image src={item.imagePath} width={512} height={512} alt={item.name} className="w-full h-full object-cover"
                onError={() => {
                  logger.warn(`Catalog item image failed to load: ${item.imagePath}`);
                  setFailedImagePath(item.imagePath ?? null);
                }} />
            ) : (
              <motion.div animate={{ rotate: [0, 5, -5, 0] }} transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}>
                <Package className="w-10 h-10 opacity-30" style={{ color }} />
              </motion.div>
            )}
            <div className="absolute inset-0 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-500" style={{ backgroundImage: `radial-gradient(circle at center, ${withOpacity(color, OPACITY_12)} 1px, transparent 1px)`, backgroundSize: '10px 10px' }} />
          </div>
          <div className="flex justify-around items-center py-2 border-y border-border/40">
            {item.stats.map(s => {
              const pct = s.numericValue != null && s.maxValue ? s.numericValue / s.maxValue : 0;
              const statColor = pct >= 0.7 ? STATUS_SUCCESS : pct <= 0.3 ? STATUS_ERROR : undefined;
              return (
                <div key={s.label} className="flex flex-col items-center">
                  <span className="text-xs uppercase font-mono tracking-[0.15em] text-text-muted">{s.label}</span>
                  <span className="text-sm font-mono font-bold mt-0.5" style={{ color: statColor ?? 'var(--text)', textShadow: `0 0 12px ${withOpacity(color, OPACITY_25)}` }}>{s.value}</span>
                </div>
              );
            })}
          </div>
          <p className="text-sm text-text-muted italic leading-relaxed text-center">&ldquo;{item.description}&rdquo;</p>
          {item.effect && (
            <div className="mt-auto p-2.5 rounded-lg border text-sm font-medium text-text bg-surface-deep shadow-inner" style={{ borderColor: `${withOpacity(color, OPACITY_20)}`, backgroundColor: `${withOpacity(color, OPACITY_5)}` }}>
              <span className="font-bold mr-1" style={{ color }}>Equip:</span>
              <span>{item.effect}</span>
            </div>
          )}
          {/* Set indicator */}
          {(() => {
            const setInfo = ITEM_SET_MAP.get(item.name);
            if (!setInfo) return null;
            return (
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-md border text-xs font-mono"
                style={{ borderColor: withOpacity(setInfo.color, OPACITY_25), backgroundColor: withOpacity(setInfo.color, OPACITY_8) }}>
                <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: setInfo.color }} />
                <span style={{ color: setInfo.color }}>Set: {setInfo.setName}</span>
              </div>
            );
          })()}
        </div>
      </BlueprintPanel>

      <AnimatePresence>
        {showTooltip && <TradingCardTooltip item={item} color={color} />}
      </AnimatePresence>
    </motion.div>
  );
});
