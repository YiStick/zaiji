/** @file 独立维护御魂常规掉落副本与星期指引表，供「去提升」推荐刷取方向而不越界引用日历内部模块。 */
import { bossSuitNames, suitNameOf } from '../../../shared/catalog/soul-suit-index';

/** 单套御魂的常规获取渠道提示。 */
export interface SoulDropHint {
  /** 套装编号与标准名称。 */
  readonly suitId: string;
  readonly suitName: string;
  /** 来源分类：常规副本 / 逢魔首领 / 秘魂屋与金蛇皮。 */
  readonly sourceType: 'dungeon' | 'boss' | 'shop';
  /** 推荐副本及对应星期文案。 */
  readonly summary: string;
  /** 涉及的星期标签（如 `['周一', '周末']`）。 */
  readonly weekdays: readonly string[];
}

/** 国服常规御魂副本掉落映射（无原型冻结字典，依据已核对的八岐大蛇/业原火/永生之海/日轮之陨轮换表）。 */
const DUNGEON_DROP_MAP: Readonly<Record<string, { summary: string; weekdays: readonly string[] }>> =
  Object.freeze(
    Object.assign(
      Object.create(null) as Record<string, { summary: string; weekdays: readonly string[] }>,
      {
        '300002': { summary: '八岐大蛇（周一 / 周末全池）', weekdays: ['周一', '周六', '周日'] },
        '300020': { summary: '八岐大蛇（周一 / 周末全池）', weekdays: ['周一', '周六', '周日'] },
        '300026': { summary: '八岐大蛇（周一 / 周末全池）', weekdays: ['周一', '周六', '周日'] },
        '300003': { summary: '八岐大蛇（周一 / 周末全池）', weekdays: ['周一', '周六', '周日'] },
        '300006': { summary: '八岐大蛇（周二 / 周末全池）', weekdays: ['周二', '周六', '周日'] },
        '300010': { summary: '八岐大蛇（周二 / 周末全池）', weekdays: ['周二', '周六', '周日'] },
        '300018': { summary: '八岐大蛇（周二 / 周末全池）', weekdays: ['周二', '周六', '周日'] },
        '300007': { summary: '八岐大蛇（周二 / 周末全池）', weekdays: ['周二', '周六', '周日'] },
        '300008': { summary: '八岐大蛇（周三 / 周末全池）', weekdays: ['周三', '周六', '周日'] },
        '300009': { summary: '八岐大蛇（周三 / 周末全池）', weekdays: ['周三', '周六', '周日'] },
        '300027': { summary: '八岐大蛇（周三 / 周末全池）', weekdays: ['周三', '周六', '周日'] },
        '300035': { summary: '八岐大蛇（周三 / 周末全池）', weekdays: ['周三', '周六', '周日'] },
        '300011': { summary: '八岐大蛇（周四 / 周末全池）', weekdays: ['周四', '周六', '周日'] },
        '300022': { summary: '八岐大蛇（周四 / 周末全池）', weekdays: ['周四', '周六', '周日'] },
        '300024': { summary: '八岐大蛇（周四 / 周末全池）', weekdays: ['周四', '周六', '周日'] },
        '300036': { summary: '八岐大蛇（周四 / 周末全池）', weekdays: ['周四', '周六', '周日'] },
        '300013': { summary: '八岐大蛇（周五 / 周末全池）', weekdays: ['周五', '周六', '周日'] },
        '300014': { summary: '八岐大蛇（周五 / 周末全池）', weekdays: ['周五', '周六', '周日'] },
        '300015': { summary: '八岐大蛇（周五 / 周末基础池）', weekdays: ['周五', '周六', '周日'] },
        '300030': { summary: '八岐大蛇（周五 / 周末全池）', weekdays: ['周五', '周六', '周日'] },
        '300034': { summary: '魂土悲鸣（周一 / 周末）', weekdays: ['周一', '周六', '周日'] },
        '300049': { summary: '魂土悲鸣（周二 / 周末）', weekdays: ['周二', '周六', '周日'] },
        '300012': { summary: '魂土悲鸣（周三 / 周末）', weekdays: ['周三', '周六', '周日'] },
        '300004': { summary: '魂土悲鸣（周四 / 周末）', weekdays: ['周四', '周六', '周日'] },
        '300048': { summary: '魂土悲鸣（周五 / 周末）', weekdays: ['周五', '周六', '周日'] },
        '300019': { summary: '八岐大蛇（周末基础池 / 金蛇皮自选）', weekdays: ['周六', '周日'] },
        '300089': { summary: '神罚（周一 / 周末专属）', weekdays: ['周一', '周六', '周日'] },
        '300087': { summary: '神罚（周二 / 周末专属）', weekdays: ['周二', '周六', '周日'] },
        '300090': { summary: '神罚（周三 / 周末专属）', weekdays: ['周三', '周六', '周日'] },
        '300086': { summary: '神罚（周四 / 周末专属）', weekdays: ['周四', '周六', '周日'] },
        '300088': { summary: '神罚（周五 / 周末专属）', weekdays: ['周五', '周六', '周日'] },
        '300085': { summary: '神罚（周末专属）', weekdays: ['周六', '周日'] },
        '300056': { summary: '虚无（周一 / 周末专属）', weekdays: ['周一', '周六', '周日'] },
        '300059': { summary: '虚无（周二 / 周末专属）', weekdays: ['周二', '周六', '周日'] },
        '300055': { summary: '虚无（周三 / 周末专属）', weekdays: ['周三', '周六', '周日'] },
        '300060': { summary: '虚无（周四 / 周末专属）', weekdays: ['周四', '周六', '周日'] },
        '300057': { summary: '虚无（周五 / 周末专属）', weekdays: ['周五', '周六', '周日'] },
        '300058': { summary: '虚无（周末专属）', weekdays: ['周六', '周日'] },
        '300023': { summary: '业原火（每日全天）', weekdays: ['每日'] },
        '300021': { summary: '业原火（每日全天）', weekdays: ['每日'] },
        '300039': { summary: '业原火（每日全天）', weekdays: ['每日'] },
        '300079': { summary: '永生之海（周一 / 周四 / 周日）', weekdays: ['周一', '周四', '周日'] },
        '300080': { summary: '永生之海（周一 / 周五 / 周日）', weekdays: ['周一', '周五', '周日'] },
        '300081': { summary: '永生之海（周二 / 周六 / 周日）', weekdays: ['周二', '周六', '周日'] },
        '300082': { summary: '永生之海（周二 / 周四 / 周日）', weekdays: ['周二', '周四', '周日'] },
        '300083': { summary: '永生之海（周三 / 周五 / 周日）', weekdays: ['周三', '周五', '周日'] },
        '300084': { summary: '永生之海（周三 / 周六 / 周日）', weekdays: ['周三', '周六', '周日'] },
        '300073': { summary: '日轮之陨 1-3 层（每日全天）', weekdays: ['每日'] },
        '300074': { summary: '日轮之陨 1-3 层（每日全天）', weekdays: ['每日'] },
        '300075': { summary: '日轮之陨 1-3 层（每日全天）', weekdays: ['每日'] },
        '300076': { summary: '日轮之陨 1-3 层（每日全天）', weekdays: ['每日'] },
        '300092': { summary: '日轮之陨 · 日蚀（每日全天）', weekdays: ['每日'] },
        '300093': { summary: '日轮之陨 · 日蚀（每日全天）', weekdays: ['每日'] },
      },
    ),
  );

/**
 * 查询指定套装的推荐刷取渠道与星期提示。
 * @param suitId 御魂套装编号。
 * @returns 获取渠道提示对象。
 */
export function getSoulDropHint(suitId: string): SoulDropHint {
  const suitName = suitNameOf(suitId, `未知套装(${suitId})`);
  if (bossSuitNames.has(suitName)) {
    return {
      suitId,
      suitName,
      sourceType: 'boss',
      summary: '逢魔之时 / 逢魔之魂兑换（每日）',
      weekdays: ['每日'],
    };
  }
  const found = Object.hasOwn(DUNGEON_DROP_MAP, suitId) ? DUNGEON_DROP_MAP[suitId] : undefined;
  if (found) {
    return {
      suitId,
      suitName,
      sourceType: 'dungeon',
      summary: found.summary,
      weekdays: found.weekdays,
    };
  }
  return {
    suitId,
    suitName,
    sourceType: 'shop',
    summary: '秘魂屋 / 金蛇皮自选兑换',
    weekdays: ['随时'],
  };
}
