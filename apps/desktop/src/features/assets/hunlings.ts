/** @file 根据游戏契灵实例和资料名称生成可搜索的展示记录。 */
import catalog from '../../shared/catalog/data/contract-spirits.json';
import type { HunlingRecord } from '../../shared/types/account-types';
import { markRole } from './hunling-mark-icons';

/** 契灵及术印资料，键为游戏类型编号。 */
const definitions: Record<string, { name: string; desc: string }> = catalog;

/**
 * 让绮彩和满级契灵优先显示，兼具两项的排在最前。
 * @param left 待比较的契灵实例。
 * @param right 待比较的另一只契灵实例。
 * @returns 排序差值；优先条件相同的实例保持原顺序。
 */
function compareHunlings(left: HunlingRecord, right: HunlingRecord): number {
  /** leftScore 和 rightScore 按绮彩和 20 级满级两项条件计分，同分时绮彩优先。 */
  const leftScore = Number(left.shiny === true) + Number(left.lv === 20);
  const rightScore = Number(right.shiny === true) + Number(right.lv === 20);
  return rightScore - leftScore || Number(right.shiny === true) - Number(left.shiny === true);
}

/**
 * 将契灵实例转为展示行，优先展示绮彩与满级，保留重复术印与未知编号。
 * @param records 游戏读取的契灵集合；空值表示未读取。
 * @returns 展示列表或未读取状态。
 */
export function buildHunlings(records: HunlingRecord[] | null | undefined) {
  return (
    records
      ?.slice()
      .sort(compareHunlings)
      .map((item) => ({
        ...item,
        name:
          item.name || definitions[String(item.id)]?.name || `未知契灵（${item.id ?? '未读取'}）`,
        level: item.lv,
        roleName: markRole(item.mark_gid),
        marksText: Array.isArray(item.marks)
          ? item.marks.map((id) => definitions[String(id)]?.name ?? `未知术印（${id}）`).join(' / ')
          : '未读取',
        shinyText: item.shiny === true ? '绮彩' : item.shiny === false ? '普通' : '未读取',
        lockText: item.lock === true ? '已锁定' : item.lock === false ? '未锁定' : '未读取',
      })) ?? null
  );
}
