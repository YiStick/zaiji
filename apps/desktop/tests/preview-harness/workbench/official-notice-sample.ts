/** @file 工作台预览使用的官网公告样本，不运行桌面网络命令。 */
import type { OfficialNotice } from '../../../src/features/workbench/model/official-notice';

/** 11 月 25 日维护公告的公开元数据及短活动收益。 */
const previewNotice: OfficialNotice = {
  title: '《阴阳师》手游11月25日维护更新公告',
  published: '2026-11-24',
  maintenance: '2026-11-25',
  url: 'https://yys.163.com/news/update/20261124/23024_1320575.html',
  activities: [
    {
      names: ['御魂自选'],
      start: '2026-11-28',
      rewards: ['八岐大蛇副本可自选 4 种掉落御魂，每天前 120 次生效。'],
    },
  ],
};

/** 模拟检查返回已知的官网样本。@returns 一篇公开示例公告。 */
export async function loadPreviewOfficialNotice(): Promise<OfficialNotice> {
  return previewNotice;
}
