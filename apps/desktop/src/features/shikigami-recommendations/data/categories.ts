/**
 * @file 式神推荐使用的副本场景分类元数据，与阵容推荐目录分类编号和顺序保持一致。
 */
import type { ShikigamiCategoryId } from '../model/recommendation-types';

/** 单个副本场景分类的编号与中文名称。 */
export interface ShikigamiCategoryMeta {
  /** 分类稳定编号。 */
  readonly id: ShikigamiCategoryId;
  /** 分类中文展示标题。 */
  readonly title: string;
}

/** 六大副本场景分类顺序表，与阵容推荐目录工作表一致。 */
export const SHIKIGAMI_CATEGORIES: readonly ShikigamiCategoryMeta[] = [
  { id: 'souls', title: '御魂副本' },
  { id: 'pacts', title: '契灵副本' },
  { id: 'daily', title: '日常副本' },
  { id: 'weekly', title: '周常副本' },
  { id: 'guild-casual', title: '僵尸寮活动' },
  { id: 'guild-ranked', title: '顺位寮活动' },
];

/** 按场景编号快速查询中文标题的只读映射。 */
export const SHIKIGAMI_CATEGORY_TITLE_MAP: Readonly<Record<ShikigamiCategoryId, string>> = {
  souls: '御魂副本',
  pacts: '契灵副本',
  daily: '日常副本',
  weekly: '周常副本',
  'guild-casual': '僵尸寮活动',
  'guild-ranked': '顺位寮活动',
};
