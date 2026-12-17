/** The Floor Plan (WP3): a game's project status drawn as a building plan. Docs: `docs/architecture/project-status.md`. */
export { FloorPlan, FloorPlanEmpty, ONBOARD_LINE } from './FloorPlan';
export { FloorPlanView } from './FloorPlanView';
export { DecisionSheet } from './DecisionSheet';
export { ProblemPanel, MoverChip } from './ProblemPanel';
export { ProblemList, ProblemsView } from './ProblemList';
export { useGameStatus, fetchStatus, isSnapshot, statusUrls, STATUS_GATE_HEADER } from './useGameStatus';
export type { GameStatus, StatusRead, OwnerActionBody, ActionAck } from './useGameStatus';
