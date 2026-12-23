/** @file 公开单人/整队御魂核算与联合求解入口；页面接入与游戏换装另行实现。 */
export { evaluateLoadout } from './model/loadout-evaluation';
export { compareLoadouts } from './model/loadout-improvement';
export { allocateTeam } from './model/team-allocation';
export { searchTeamSouls } from './model/team-search';
export { reviewRemovalBatch } from './model/removal-review';
export { reviewRemovalScenarios } from './model/removal-scenarios';
export { collectSnapshotOccupiedUids } from './model/soul-filters';
export {
  isExactFullCrit,
  critPrecisionState,
  formatCritPrecisionNote,
  createPanelBonus,
} from './model/panel';
export { computeSetDamageBonus, allDamageBonusEntries } from './model/set-damage-bonus';
export { summarizeActiveSets, matchesSetRules } from './model/set-groups';
export type {
  EvaluationProfile,
  LoadoutEvaluation,
  TeamTaskPool,
  TeamRelation,
  TeamAllocation,
} from './model/evaluation-types';
export type { LoadoutImprovement } from './model/loadout-improvement';
export type { TeamAllocationOptions } from './model/team-allocation';
export type {
  TeamSearchMember,
  TeamSearchRequest,
  TeamMemberSearchSummary,
  TeamSearchProgress,
  TeamSearchOutcome,
} from './model/team-search';
export type { RemovalPieceState, RemovalReview } from './model/removal-review';
export type { RemovalScenario, RemovalScenariosReview } from './model/removal-scenarios';
export type { CritPrecisionState, PanelBonus, PanelStats } from './model/panel';
export type {
  ActiveSetSummary,
  Constraint,
  DamageBonusMode,
  DamageBonusOptions,
  Metric,
  SearchOptions,
  SearchOutcome,
  SearchResult,
  SetGroupRule,
} from './model/search-types';
