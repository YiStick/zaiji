/** @file 官网逐点面板的离线契约与严格解码，不使用等级插值。 */
import type { PanelStats } from '../model/panel';

/** 顺序为攻击、生命、防御、速度、暴击、总暴伤、命中、抵抗。 */
export type PanelValues = [number, number, number, number, number, number, number, number];
/** 每种觉醒状态单独分片，按二至六星、一级至等级上限排列。 */
export interface HeroPanelTable {
  /** 官网编号及觉醒状态。 */
  id: string;
  awake: boolean;
  /** 五个星级分别包含 20、25、30、35、40 项。 */
  stars: PanelValues[][];
}
/** 选择器轻量索引，默认面板为六星四十级。 */
export interface HeroReference {
  /** 官网编号、展示名及稀有度。 */
  id: string;
  name: string;
  rarity: string;
  /** SP、UR、N 没有觉醒形态。 */
  canAwaken: boolean;
  /** 可觉醒时使用已觉醒形态，否则使用唯一形态。 */
  panel: PanelValues;
}

/** 解码八项属性。@param value 未信任资料。@returns 合法面板或空。 */
export function decodePanel(value: unknown): PanelStats | null {
  if (
    !Array.isArray(value) ||
    value.length !== 8 ||
    !value.every((item) => typeof item === 'number' && Number.isFinite(item) && item >= 0)
  )
    return null;
  /** 字段顺序由数据约定固定，不进行舍入。 */
  const [attack, hp, defense, speed, crit, critDamage, effectHit, effectResist] = value;
  return { attack, hp, defense, speed, crit, critDamage, effectHit, effectResist };
}

/** 校验完整分片。@param value 外部 JSON。@param id 式神编号。@param awake 觉醒状态。@returns 合法分片或空。 */
export function decodeTable(value: unknown, id: string, awake: boolean): HeroPanelTable | null {
  if (!value || typeof value !== 'object') return null;
  /** 外部输入逐字段检查，不信任断言。 */
  const item = value as Record<string, unknown>;
  if (item.id !== id || item.awake !== awake || !Array.isArray(item.stars)) return null;
  if (
    item.stars.length !== 5 ||
    !item.stars.every(
      (levels, index) =>
        Array.isArray(levels) &&
        levels.length === (index + 2) * 5 + 10 &&
        levels.every((panel) => decodePanel(panel) !== null),
    )
  )
    return null;
  return item as unknown as HeroPanelTable;
}
