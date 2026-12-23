/** @file 方案码槽位使用的游戏卡种编号，依据公共结界卡配置的 type 字段。 */
import { DEFAULT_SYNTHESIS_PREFERENCES, keptStarFloor } from './synthesis-preferences';

/** 常规合成产物的卡种，用于材料分流和成品保护。 */
export const CARD_TYPE = { taiyin: 1, umbrella: 2, fish: 3, taiko: 4 } as const;

/** 常规合成可能产出的四类游戏卡种编号。 */
export type RegularCardType = (typeof CARD_TYPE)[keyof typeof CARD_TYPE];

/** 编号来自 realm-card-export-v1/catalog-v3.json，包含游戏预留的卡种。 */
export const GAME_CARD_TYPES: ReadonlyMap<number, string> = new Map([
  [1, '太阴符咒'],
  [2, '伞室内'],
  [3, '斗鱼'],
  [4, '太鼓'],
  [5, '太阳符咒'],
  [6, '伞结界'],
  [7, '夜屏风'],
  [8, '白桃林'],
  [9, '鬼火烧'],
  [10, '葫芦酒'],
  [11, '口水蛙'],
  [12, '孟婆汤'],
  [13, '绵绵冰'],
  [14, '千年笛'],
  [15, '神乐铃'],
  [16, '天雷鼓'],
  [17, '阎琵琶'],
  [18, '炼妖琴'],
  [19, '胧车'],
  [20, '食趣'],
  [21, '蜜意珍馐'],
]);

/** 判断需留用的成品。@param type 游戏卡种编号。@param star 卡片星级。@param preferences 当前角色目标。@returns 按当前留用规则应保留时为真。 */
export function isKeptSynthesisCard(
  type: number,
  star: number,
  preferences = DEFAULT_SYNTHESIS_PREFERENCES,
): boolean {
  if (type === CARD_TYPE.taiko) {
    /** taikoFloor 为空代表太鼓不保护，全部可投入合成。 */
    const taikoFloor = keptStarFloor('taiko', preferences);
    return taikoFloor !== null && star >= taikoFloor;
  }
  if (type === CARD_TYPE.fish) {
    /** fishFloor 为空代表斗鱼不保护，全部可投入合成。 */
    const fishFloor = keptStarFloor('fish', preferences);
    return fishFloor !== null && star >= fishFloor;
  }
  return false;
}
