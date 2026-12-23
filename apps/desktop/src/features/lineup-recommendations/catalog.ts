/** @file 公开阵容推荐离线目录、配装查询与成员解析，供阵容配置页与式神推荐统计复用。 */
export { lineupRecommendations } from './model/recommendation-catalog';
export { getLineupLoadout } from './model/recommendation-loadouts';
export { recommendationMembers } from './model/recommendation-members';
export { recommendationSlots } from './model/recommendation-slots';
export { resolveRecommendationHero } from './model/recommendation-hero';
export type {
  RawLineupLoadout,
  RawMemberLoadout,
  RawOnmyojiLoadout,
} from './model/recommendation-loadouts';
export type {
  LineupRecommendation,
  RecommendationHunling,
  RecommendationMember,
  RecommendationSoulSet,
} from './model/recommendation-types';
