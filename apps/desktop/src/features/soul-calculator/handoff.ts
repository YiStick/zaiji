/** @file 对外公开阵容配置到御魂计算器的跨页交接契约与发送/接收通道。 */
export {
  LINEUP_HANDOFF_EVENT,
  LINEUP_HANDOFF_STORAGE_KEY,
  decodeLineupHandoff,
  gameMetricIdToMetric,
  gameTwoPieceEnumToDirection,
  handoffMemberToSearchOptions,
  handoffToTeamSearchRequest,
} from './model/lineup-handoff';
export {
  clearLineupHandoff,
  consumeLineupHandoff,
  publishLineupHandoff,
  readLineupHandoff,
  subscribeLineupHandoff,
} from './services/lineup-handoff';
export type { LineupHandoffMember, LineupHandoffPayload } from './model/lineup-handoff';
