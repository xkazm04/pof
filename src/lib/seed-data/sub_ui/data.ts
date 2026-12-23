import { STATUS_ERROR, ACCENT_PINK, ACCENT_CYAN, ACCENT_EMERALD, ACCENT_ORANGE, ACCENT_VIOLET } from '@/lib/chart-colors';
import type { GraphNode, GraphEdge, BudgetBar } from '@/types/unique-tab-improvements';
import {
  SCREEN_TRIGGERS, triggerLabel, screenTrigger, performanceBudgets, breakpointWidgets, widgetBindings,
  animCatalog, zLayers, canonicalContexts, widgetPlacements, widgetZColor, zDepthLabels,
} from '@/lib/seed-data/sub_ui/hudRegistry';

/*
 * Widget identity (ids, z-depths, placements, bindings, animations,
 * breakpoints, context membership) and the overlay triggers are owned by
 * `hudRegistry.ts`. The widget tables below are projections of it; edit the
 * registry, not these exports.
 */

/* ── Types ─────────────────────────────────────────────────────────────────── */

export type InputMode = 'Game' | 'UI' | 'GameAndUI';

export interface ScreenNode {
  id: string;
  featureName: string;
  inputMode: InputMode;
  subWidgets: string[];
  description: string;
  trigger?: string;
}

export interface BreakpointWidget {
  widget: string;
  minRes: string;
  scaleMode: string;
  status: 'ok' | 'warn' | 'error';
}

export interface WidgetBinding {
  widget: string;
  attribute: string;
  updateMethod: string;
  frequency: string;
  isStale: boolean;
}

export interface AnimTransition {
  widget: string;
  openAnim: string;
  closeAnim: string;
  duration: string;
  easing: string;
}

export interface ZLayer {
  depth: number;
  label: string;
  widgets: string[];
  color: string;
  hasOverlap?: boolean;
}

export interface HudContext {
  name: string;
  color: string;
  visible: string[];
  hidden: string[];
}

export interface LangExpansion {
  code: string;
  label: string;
  expansion: number;
  overflowWidgets: string[];
}

export interface WidgetPlacement {
  id: string;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zDepth: number;
}

/* ── Screen node definitions ───────────────────────────────────────────────── */

export const HUD_CHILDREN: ScreenNode[] = [
  { id: 'hud-health', featureName: 'GAS attribute binding', inputMode: 'Game', subWidgets: ['WBP_HealthBar', 'WBP_ManaBar'], description: 'Real-time attribute delegates update bar fill percentage', trigger: 'Always visible' },
  { id: 'hud-abilities', featureName: 'Ability cooldown UI', inputMode: 'Game', subWidgets: ['WBP_AbilitySlot x4', 'WBP_CooldownSweep'], description: 'Ability slots with icon, cooldown sweep, keybind label', trigger: 'Always visible' },
];

/** Screen-node id -> flow-node id: the two HUD child rows, plus every trigger screen projected from SCREEN_TRIGGERS (one owner). */
export const SCREEN_TO_FLOW: Record<string, string> = {
  ...Object.fromEntries(HUD_CHILDREN.map(n => [n.id, 'HUD'])),
  ...Object.fromEntries(SCREEN_TRIGGERS.map(t => [t.screen, t.flowNode])),
};

export const HUD_OVERLAYS: ScreenNode[] = [
  { id: 'inventory', featureName: 'Inventory screen', inputMode: 'UI', subWidgets: ['WBP_ItemGrid', 'WBP_Tooltip', 'WBP_EquipPanel'], description: 'Grid inventory with drag-and-drop and equipment panel', trigger: screenTrigger('inventory') },
  { id: 'char-stats', featureName: 'Character stats screen', inputMode: 'UI', subWidgets: ['WBP_StatRow', 'WBP_AttributeTotal'], description: 'All attributes with base + bonus display', trigger: screenTrigger('char-stats') },
  { id: 'pause', featureName: 'Pause/settings menus', inputMode: 'UI', subWidgets: ['WBP_PauseMenu', 'WBP_SettingsPanel'], description: 'Pause menu with graphics, audio, controls settings', trigger: screenTrigger('pause') },
];

export const FLOATING_NODES: ScreenNode[] = [
  { id: 'enemy-bars', featureName: 'Enemy health bars', inputMode: 'GameAndUI', subWidgets: ['WBP_EnemyHealthBar', 'UWidgetComponent'], description: 'Floating UWidgetComponent with fade-in/out behavior', trigger: screenTrigger('enemy-bars') },
  { id: 'damage-numbers', featureName: 'Floating damage numbers', inputMode: 'Game', subWidgets: ['WBP_DamageText', 'WBP_CritText'], description: 'Damage text at hit location, colored by type, crit variant', trigger: screenTrigger('damage-numbers') },
];

/* ── Flow Graph ────────────────────────────────────────────────────────────── */

export const FLOW_NODES: GraphNode[] = [
  { id: 'HUD', label: 'HUD', group: 'Core', color: ACCENT_PINK },
  { id: 'Inventory', label: 'Inventory', group: 'Overlay', color: ACCENT_CYAN },
  { id: 'CharStats', label: 'CharStats', group: 'Overlay', color: ACCENT_EMERALD },
  { id: 'Pause', label: 'Pause', group: 'Overlay', color: ACCENT_ORANGE },
  { id: 'EnemyBars', label: 'EnemyBars', group: 'Floating', color: ACCENT_VIOLET },
  { id: 'DamageNumbers', label: 'DamageNumbers', group: 'Floating', color: STATUS_ERROR },
];

/** HUD -> screen on its trigger; an Input Action screen also closes back to the HUD on the same action. */
export const FLOW_EDGES: GraphEdge[] = [
  ...SCREEN_TRIGGERS.map(t => ({ source: 'HUD', target: t.flowNode, label: triggerLabel(t) })),
  ...SCREEN_TRIGGERS.filter(t => t.action).map(t => ({ source: t.flowNode, target: 'HUD', label: triggerLabel(t), style: 'dashed' as const })),
];

/* ── Performance Budget ────────────────────────────────────────────────────── */

export const PERFORMANCE_BUDGETS: BudgetBar[] = performanceBudgets();

export const BREAKPOINT_WIDGETS: BreakpointWidget[] = breakpointWidgets();

/* ── Widget Bindings ───────────────────────────────────────────────────────── */

export const WIDGET_BINDINGS: WidgetBinding[] = widgetBindings();

/* ── Animation Catalog ─────────────────────────────────────────────────────── */

export const ANIM_CATALOG: AnimTransition[] = animCatalog();

/* ── Z-Layers ──────────────────────────────────────────────────────────────── */

export const Z_LAYERS: ZLayer[] = zLayers();

/* ── Localization ──────────────────────────────────────────────────────────── */

export const LANGUAGES: LangExpansion[] = [
  { code: 'EN', label: 'English', expansion: 100, overflowWidgets: [] },
  { code: 'DE', label: 'German', expansion: 135, overflowWidgets: ['Tooltip', 'QuestTracker'] },
  { code: 'FR', label: 'French', expansion: 125, overflowWidgets: ['Tooltip'] },
  { code: 'JA', label: 'Japanese', expansion: 90, overflowWidgets: [] },
  { code: 'ZH', label: 'Chinese', expansion: 85, overflowWidgets: [] },
];

/* ── HUD Context Modes ─────────────────────────────────────────────────────── */

/** Every context with its widget names resolved to registry ids. */
export const HUD_CONTEXTS: HudContext[] = canonicalContexts();

/* ── Widget Placements ─────────────────────────────────────────────────────── */

export const WIDGET_PLACEMENTS: WidgetPlacement[] = widgetPlacements();

/** Depth colour per widget id, straight from the registry depth table (no per-widget overrides). */
export const WIDGET_Z_COLOR: Record<string, string> = widgetZColor();

export const Z_DEPTH_LABELS: Record<number, { label: string; color: string }> = zDepthLabels();
