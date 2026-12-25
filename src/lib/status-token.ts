/**
 * Colorblind-safe status tokens — a three-level semantic ramp that always pairs
 * a color with a **glyph** and a word, so a status is never carried by hue alone
 * (WCAG 1.4.1).
 *
 * Roughly 8% of users cannot reliably distinguish the red/amber/green status
 * triad. A consumer reads its color and icon from the same token here, so the
 * encoding can not drift between surfaces.
 *
 * Color is sourced from `chart-colors` (the single color source of truth); this
 * module adds the glyph layer on top.
 */

import type { LucideIcon } from 'lucide-react';
import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';
import { STATUS_SUCCESS, STATUS_WARNING, STATUS_ERROR, statusBg, statusBorder } from '@/lib/chart-colors';

/**
 * Canonical three-level status ramp:
 *  - `ok`   — healthy / under-budget / recovered / easy
 *  - `warn` — caution / nearing-limit / partial / balanced
 *  - `bad`  — error / over-budget / lost / hard
 */
export type StatusLevel = 'ok' | 'warn' | 'bad';

export interface StatusToken {
  level: StatusLevel;
  /** Solid hex — text, icons, SVG/canvas fills, progress fills. */
  color: string;
  /** Translucent fill (color @ 8%) — badge / card backgrounds. */
  bg: string;
  /** Translucent border (color @ 20%). */
  border: string;
  /** Distinct glyph per level (check / triangle / x): the cue that is not a colour. */
  Icon: LucideIcon;
  /** Short uppercase word — default OK / WARN / OVER (consumers may override). */
  word: string;
  /** Accessible label for `aria-label` / `title`. */
  label: string;
}

export const STATUS_TOKENS: Record<StatusLevel, StatusToken> = {
  ok: {
    level: 'ok',
    color: STATUS_SUCCESS,
    bg: statusBg(STATUS_SUCCESS),
    border: statusBorder(STATUS_SUCCESS),
    Icon: CheckCircle2,
    word: 'OK',
    label: 'OK',
  },
  warn: {
    level: 'warn',
    color: STATUS_WARNING,
    bg: statusBg(STATUS_WARNING),
    border: statusBorder(STATUS_WARNING),
    Icon: AlertTriangle,
    word: 'WARN',
    label: 'Warning',
  },
  bad: {
    level: 'bad',
    color: STATUS_ERROR,
    bg: statusBg(STATUS_ERROR),
    border: statusBorder(STATUS_ERROR),
    Icon: XCircle,
    word: 'OVER',
    label: 'Over limit',
  },
};
