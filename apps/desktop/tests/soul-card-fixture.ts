/** @file 公共卡片匿名样本，覆盖六种首领固定属性、五星满级、六星零级及未知字段。 */
import type { AccountSnapshot } from '../src/shared/types/account-types';
import catalog from '../src/shared/catalog/data/soul-catalog.json';
import { discardSoul } from './soul-discard-fixture';

/** 前十二件有意组合普通、首领与未知记录，后续三件用于真实分页回归。 */
const names = [
  '狂骨',
  '土蜘蛛',
  '荒骷髅',
  '破势',
  '地震鲶',
  '鬼灵歌伎',
  '蜃气楼',
  '土蜘蛛',
  '土蜘蛛',
  '破势',
  '破势',
  '破势',
];
const fixed = [undefined, 4, 3, undefined, 1, 2, 5, 6, null];

/** 创建可由正式页面消费的独立样本。@returns 十五件匿名御魂快照。 */
export function soulCardSnapshot(): AccountSnapshot {
  return {
    name: '公共卡片验收角色',
    server_id: 10017,
    short_id: 'soul-card-preview',
    captured_at: '2026-11-08T14:00:00Z',
    souls: Array.from({ length: 15 }, (_, index) => {
      /** name 与 suitId 仍以项目核实目录匹配，缺失不能伪造图标。 */
      const name = names[index] ?? '狂骨';
      const id = Object.entries(catalog).find(([, value]) => value === name)?.[0];
      if (!id) throw new Error(`样本套装未收录：${name}`);
      const soul = discardSoul(index);
      return {
        ...soul,
        uid: `soul-card-${index}`,
        name,
        suitId: Number(id),
        equipId: index === 3 ? 120005 : index === 11 ? 120106 : 120006,
        strongLevel: index === 9 ? 0 : index === 10 ? null : 15,
        lock: true,
        singleAttr: fixed[index],
        baseAttrs: { speedAdditionVal: 57 },
        randomAttrs: {
          ...soul.randomAttrs,
          speedAdditionVal: 1.54321 + index / 10,
          critPowerAdditionVal: 0.08123456 + index / 1000,
        },
      };
    }),
    team_presets: { groups: [], teams: [], equipmentError: null },
  };
}
