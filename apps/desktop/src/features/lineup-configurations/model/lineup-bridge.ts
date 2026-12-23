/**
 * @file 跨模块纯转换桥接统一入口：汇总预设转换、推荐库转换及御魂计算器整队请求生成。
 */
export { buildSoulCalculatorHandoff } from './lineup-bridge-calculator';
export type {
  SoulCalculatorHandoffMember,
  SoulCalculatorHandoffPayload,
} from './lineup-bridge-calculator';
export { convertPresetToLineupDocument } from './lineup-bridge-preset';
export { convertRecommendationToLineupDocument } from './lineup-bridge-recommendation';
export type { RecommendationBridgeInput } from './lineup-bridge-recommendation';
