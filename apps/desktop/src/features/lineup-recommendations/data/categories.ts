/** @file 阵容分类的稳定编号与中文名称，筛选、卡片及资料校验共同使用。 */
import type { RecommendationCategory } from '../model/recommendation-types';

/** 分类顺序与公开文档工作表一致。 */
export const recommendationCategories: readonly {
  readonly id: RecommendationCategory;
  readonly title: string;
}[] = [
  { id: 'souls', title: '御魂副本' },
  { id: 'pacts', title: '契灵副本' },
  { id: 'daily', title: '日常副本' },
  { id: 'weekly', title: '周常副本' },
  { id: 'guild-casual', title: '僵尸寮活动' },
  { id: 'guild-ranked', title: '顺位寮活动' },
];
