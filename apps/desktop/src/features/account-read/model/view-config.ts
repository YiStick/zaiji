/**
 * @file 页面导航、数据表头和单元格格式化规则。
 */
import { skillCatalog } from '../../../shared/catalog/skill-catalog';
import type { SkillRecord } from '../../../shared/catalog/skill-model';
import type { DataRow } from '../../../shared/types/account-types';
import { formatGuiwuProgress } from '../../characters/guiwu-progress';

/**
 * labels：读取数据分类及其显示名称。
 */
export const labels: Record<string, string> = {
  heroes: '式神',
  roles: '阴阳师/英杰',
  souls: '御魂',
  hunlings: '契灵',
  inventory: '资产盘点',
  appearance: '外观资产',
  honors: '成就与徽章',
  fragments: '式神碎片',
  skin_fragments: '皮肤碎片',
  realm_cards: '结界卡',
  items: '其他资源',
};
/**
 * roleCols：阴阳师和英杰共用的表格字段和列名。
 */
const roleCols: [string, string][] = [
  ['name', '名称'],
  ['level', '等级'],
  ['spiritName', '御灵'],
  ['spiritLevel', '御灵等级'],
  ['skills', '技能名称 / 等级'],
];
/**
 * cols：各数据分类的表格字段及显示名称。
 */
export const cols: Record<string, [string, string][]> & { realm_cards: [string, string][] } = {
  heroes: [
    ['avatar', '头像'],
    ['canonicalName', '式神名称'],
    ['releaseDate', '上线日期'],
    ['count', '式神数量'],
    ['collected', '当前持有'],
    ['level', '等级'],
    ['star', '星级'],
    ['guiwuSignDays', '签到进度'],
    ['rarity', '稀有度'],
    ['skills', '技能名称 / 等级'],
    ['awake', '觉醒'],
  ],
  roles: roleCols,
  souls: [
    ['name', '御魂'],
    ['position', '位置'],
    ['star', '星级'],
    ['strongLevel', '强化等级'],
    ['baseAttrs', '当前主属性'],
    ['randomAttrs', '当前副属性'],
  ],
  hunlings: [
    ['name', '契灵'],
    ['star', '星级'],
    ['level', '等级'],
    ['shinyText', '品质'],
    ['marksText', '术印'],
    ['lockText', '锁定'],
  ],
  fragments: [
    ['avatar', '式神头像'],
    ['name', '式神名称'],
    ['amount', '碎片数量'],
    ['rarity', '稀有度'],
  ],
  skin_fragments: [
    ['name', '皮肤碎片'],
    ['amount', '数量'],
  ],
  realm_cards: [
    ['name', '结界卡'],
    ['star6', '6 星'],
    ['star5', '5 星'],
    ['star4', '4 星'],
    ['star3', '3 星'],
    ['star2', '2 星'],
    ['star1', '1 星'],
    ['total', '合计'],
  ],
  items: [
    ['name', '资源名称'],
    ['amount', '数量'],
  ],
};
/**
 * 判断读取值是否为技能记录数组。
 * @param value 从表格行读取的字段值。
 * @returns 是否为技能记录列表。
 */
function isSkillRecords(value: unknown): value is SkillRecord[] {
  return Array.isArray(value) && value.every((item) => item !== null && typeof item === 'object');
}

/**
 * 将字段值转换成可展示的文本或数值。
 * @param key 当前列字段名。
 * @param value 当前字段的读取值。
 * @param row 当前表格数据行。
 * @returns 可展示的字段内容，未知技能保留编号。
 */
export const format = (key: string, value: unknown, row: DataRow): string | number | boolean =>
  key === 'guiwuSignDays'
    ? formatGuiwuProgress(row.heroId, row.count, value)
    : key === 'skills'
      ? row.rarity === '素材'
        ? '无技能'
        : row.count === 0
          ? row.referenceSkills?.length
            ? row.referenceSkills.join(' / ') + '（资料名称，等级未知）'
            : '资料缺失'
          : isSkillRecords(value)
            ? value.length
              ? value
                  .map(
                    (s) =>
                      `${skillCatalog[String(row.heroId)]?.[String(s.skill_id)] ?? `未知技能（ID ${s.skill_id}）`}：${s.level}级`,
                  )
                  .join(' / ')
              : '无技能记录'
            : '未识别'
      : key === 'amount' && typeof value === 'number'
        ? value.toLocaleString()
        : key === 'awake'
          ? value === 1
            ? '已觉醒'
            : value === 0
              ? '未觉醒'
              : '—'
          : key === 'lock'
            ? value === true
              ? '已锁定'
              : value === false
                ? '未锁定'
                : '—'
            : value == null
              ? '—'
              : typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
                ? value
                : String(value);
/**
 * description：各数据分类的说明文字。
 */
export const description: Record<string, string> = {
  heroes:
    '先按稀有度分组，再按上线日期从近到远排序；同日按编号排序，日期未知的排在对应分组末尾。技能等级取同种式神中技能等级之和最高的一位。',
  roles: '阴阳师与英杰的技能、御灵和当前等级。',
  souls: '以卡片查看御魂星级、强化等级、主副属性及首领固定属性；特殊编号保留未知。',
  hunlings: '按实例展示契灵、星级、等级、术印和锁定状态。',
  items: '展示未归入其他分类的已读取资源，支持按名称搜索。',
  fragments: '按式神品级与持有数量展示当前持有的碎片（每页 20 项）。',
  skin_fragments: '展示名称与皮肤资料匹配的已持有碎片。',
  realm_cards: '按类型和星级汇总结界卡；未知类型或星级单独显示。',
};
