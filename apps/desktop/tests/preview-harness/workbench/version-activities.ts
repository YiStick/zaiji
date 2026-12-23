/** @file 独立预览的公开活动时刻样本，不含账号字段。 */
import type { VersionActivity } from '../../../src/features/workbench/model/types';

/** 本次布局验收基准日及本期日历默认范围；时间按中国区客户端配置保留。 */
export const PREVIEW_TODAY = '2026-11-10';
export const VERSION_RANGE_START = '2026-10-28';
export const VERSION_RANGE_DAYS = 21;

/** 当前版本名称及来源说明；展示快照而非声称已接入自动同步。 */
export const versionInfo = {
  title: '飞羽凌云',
  period: '10.28—11.10',
  source: '游戏内活动总览 · 11/10 读取',
};

/** 经名称和原始 StartTime、EndTime 核对的活动；分组参考用户提供的游戏截图。 */
export const versionActivities: readonly VersionActivity[] = [
  {
    id: '12230',
    title: '飞羽凌云',
    category: '版本活动',
    start: '2026-10-28',
    end: '2026-11-10',
    startTime: '08:00',
    endTime: '23:59',
  },
  {
    id: '12303',
    title: '曜之阁纳珍礼',
    category: '外观上架',
    start: '2026-09-09',
    end: '2026-11-10',
    startTime: '08:00',
    endTime: '23:59',
  },
  {
    id: '12769',
    title: '狮歌粤韵',
    category: '外观上架',
    start: '2026-11-04',
    end: '2026-11-17',
    startTime: '08:00',
    endTime: '23:59',
  },
  {
    id: '12617',
    title: '式神对对碰',
    category: '外观上架',
    start: '2026-10-28',
    end: '2026-11-17',
    startTime: '08:00',
    endTime: '23:59',
  },
  {
    id: '31158',
    title: '祈胜秘诀',
    category: '精彩活动',
    start: '2026-11-04',
    end: '2026-11-10',
    startTime: '08:00',
    endTime: '23:59',
  },
  {
    id: '12163',
    title: '星辉祈愿',
    category: '精彩活动',
    start: '2026-10-28',
    end: '2026-11-10',
    startTime: '08:00',
    endTime: '23:59',
  },
  {
    id: '10817',
    title: '相逢集结',
    category: '精彩活动',
    start: '2026-11-07',
    end: '2026-11-10',
    startTime: '00:00',
    endTime: '23:59',
  },
  {
    id: '12711',
    title: '锦绣南行',
    category: '精彩活动',
    start: '2026-11-04',
    end: '2026-11-17',
    startTime: '08:00',
    endTime: '23:59',
  },
  {
    id: '12507',
    title: '秋韵漫行',
    category: '精彩活动',
    start: '2026-11-04',
    end: '2026-11-17',
    startTime: '08:00',
    endTime: '23:59',
  },
  {
    // 11 月 25 日维护公告的两天活动，向后翻两周即可验证短条带和公告奖励。
    id: 'preview-soul-selection-20261128',
    title: '御魂自选',
    category: '活动总览',
    start: '2026-11-28',
    end: '2026-11-29',
    startTime: '00:00',
    endTime: '23:59',
  },
];
