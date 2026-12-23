/** @file 御魂计算 Web Worker 的请求与响应消息契约，兼容单人精算与整队联合配装。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { SearchOptions, SearchOutcome } from './search-types';
import type { TeamSearchOutcome, TeamSearchProgress, TeamSearchRequest } from './team-search';

/** 发送给 search.worker.ts 的单人或整队计算请求。 */
export type SearchWorkerRequest =
  | { type?: 'single-search'; souls: SoulRecord[]; options: SearchOptions }
  | { type: 'team-search'; souls: SoulRecord[]; request: TeamSearchRequest };

/** search.worker.ts 回传的进度或结果消息。 */
export type SearchWorkerResponse =
  | { type: 'progress'; visited: number; checked: number }
  | { type: 'result'; outcome: SearchOutcome }
  | { type: 'team-progress'; progress: TeamSearchProgress }
  | { type: 'team-result'; outcome: TeamSearchOutcome };
