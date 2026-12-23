/** @file 将游戏内状态转为只读提示；除方案占用外不以这些状态一票排除满级评分。 */
import type { SoulRecord } from '../../../shared/types/account-types';

/** 返回实际读取为真的状态。@param soul 当前御魂。@returns 玩家可核对的提示，不猜测缺失字段。 */
export function discardGameStateNotes(soul: SoulRecord): string[] {
  /** labels 的状态仅展示，不改变建议分类，也不向游戏写入。 */
  const labels: readonly [keyof SoulRecord, string][] = [
    ['lock', '游戏内已锁定'],
    ['inHero', '当前装备'],
    ['love', '已收藏'],
    ['garbage', '游戏内已弃置'],
  ];
  return labels.filter(([key]) => soul[key] === true).map(([, label]) => label);
}
