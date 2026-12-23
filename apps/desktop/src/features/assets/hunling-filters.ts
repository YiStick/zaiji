/** @file 定义契灵品级、角色和种类筛选及其数据匹配规则。 */
import type { DataRow } from '../../shared/types/account-types';

/** 契灵筛选条件；all 表示不限制该维度。 */
export interface HunlingFilters {
  /** 星级或普通／绮彩外观。 */
  quality: string;
  /** 阴阳师或英杰的术印组编号。 */
  role: string;
  /** 契灵类型编号。 */
  kind: string;
}

/** 默认不限制任何契灵筛选条件。 */
export const defaultHunlingFilters: HunlingFilters = { quality: 'all', role: 'all', kind: 'all' };

/**
 * 按游戏读取的星级、外观、术印组和类型匹配单只契灵。
 * @param row 单只契灵的展示数据。
 * @param filters 当前筛选条件。
 * @returns 是否同时满足三个筛选维度。
 */
export function matchesHunlingFilters(row: DataRow, filters: HunlingFilters): boolean {
  /** quality 根据原始字段区分外观与星级，缺失数据不视为普通。 */
  const quality =
    filters.quality === 'all' ||
    (filters.quality === 'shiny' && row.shiny === true) ||
    (filters.quality === 'normal' && row.shiny === false) ||
    (filters.quality.startsWith('star-') && String(row.star) === filters.quality.slice(5));
  return (
    quality &&
    (filters.role === 'all' || String(row.mark_gid) === filters.role) &&
    (filters.kind === 'all' || String(row.id) === filters.kind)
  );
}
