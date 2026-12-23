/** @file 按北京自然日提供常规逢魔首领；来源与核实日期见 docs/逢魔首领日程说明.md。 */
import { parseDate } from './calendar-model';
import { validDay } from './workbench-clock';

/** 普通和极模式分列，不代表当前角色已经解锁对应挑战。 */
interface FengmoBosses {
  /** 当日常规普通首领。 */
  readonly normal: string;
  /** 有明确星期依据的极首领；空值不代表当天绝对没有极模式。 */
  readonly extreme: string | null;
}

/** 按 UTC 星期日到星期六排列，不将历史限时连续开放外推为常规极蜃日程。 */
const bossesByWeekday: readonly FengmoBosses[] = [
  { normal: '夜荒魂', extreme: null },
  { normal: '鬼灵歌伎', extreme: null },
  { normal: '蜃气楼', extreme: '极·蜃气楼' },
  { normal: '土蜘蛛', extreme: '极·土蜘蛛' },
  { normal: '荒骷髅', extreme: '极·荒骷髅' },
  { normal: '地震鲶', extreme: '极·地震鲶' },
  { normal: '胧车', extreme: null },
];

/** 生成当天任务说明。@param today 北京日期键，不从宿主时区取星期。@returns 17 点后的普通及极首领日程，非法日期保持明确未知。 */
export function fengmoTaskDetail(today: string): string {
  if (!validDay(today)) return '17:00 后参与，当日首领待确认';
  /** bosses 仅由已经验证的北京自然日计算星期，不查询角色奖励或资格。 */
  const bosses = bossesByWeekday[parseDate(today).getUTCDay()];
  return `17:00 后 · ${bosses.normal}${bosses.extreme ? ` / ${bosses.extreme}` : ''}`;
}
