/** @file 核对官网目录、公告正文、奖励期次及 LBS 线下活动解析边界。 */
import { expect, it } from 'vitest';
import { rewardsForActivity } from '../../src/features/workbench/model/activity-rewards';
import { isOfficialNotice } from '../../src/features/workbench/model/official-notice';
import {
  latestOfficialNotice,
  parseOfficialNotice,
} from '../../src/features/workbench/model/official-notice-parser';

/** 仿官网结构的最小目录，覆盖跨域、测试服和正常的正式服公告。 */
const catalog = `
  <div id="Jlist">
    <a class="link" href="https://example.com/news/update/20261127/23024_1.html" title="11月28日维护更新公告"></a>
    <a class="link" href="/news/update/20261126/23024_2.html" title="体验服11月27日维护更新公告"></a>
    <a class="link" href="//yys.163.com/news/update/20261117/23024_1319827.html" title="《阴阳师》手游11月18日维护更新公告"></a>
    <a class="link" href="//yys.163.com/news/update/20261124/23024_1320575.html" title="《阴阳师》手游11月25日维护更新公告"></a>
  </div>`;

it('按发布日期拿到网易正式服的最新维护公告', () => {
  expect(latestOfficialNotice(catalog)).toEqual({
    title: '《阴阳师》手游11月25日维护更新公告',
    published: '2026-11-24',
    url: 'https://yys.163.com/news/update/20261124/23024_1320575.html',
  });
});

it('以正文中的活动名和开始日期匹配奖励，忽略缺日期的段落且不误报非 LBS 活动', () => {
  const entry = latestOfficialNotice(catalog);
  if (!entry) throw new Error('测试目录缺少公告');
  const html = `
    <h1>${entry.title}</h1><span class="artDate">${entry.published}</span>
    <div class="artText">
      <p>※维护时间<br>2026年11月25日7:30-9:00</p>
      <p>1.「示例活动」活动开启<br>
        ※活动时间<br>11月28日0:00-11月29日23:59<br>
        通关后有机会获得「示例奖励」。
      </p>
      <p>2.「未标日期的活动」活动开启<br>通关后可领取奖励。</p>
    </div>`;
  const notice = parseOfficialNotice(html, entry);
  if (!notice) throw new Error('测试正文解析失败');
  expect(notice.maintenance).toBe('2026-11-25');
  expect(notice.activities).toHaveLength(1);
  expect(notice.lbsEvents).toBeUndefined();
  expect(isOfficialNotice(notice)).toBe(true);
  expect(rewardsForActivity({ title: '示例活动', start: '2026-11-28' }, [notice])).toEqual({
    rewards: ['通关后有机会获得「示例奖励」。'],
    source: { label: '网易官方维护公告', url: entry.url },
  });
  expect(rewardsForActivity({ title: '示例活动', start: '2026-12-05' }, [notice])).toBeUndefined();
  expect(parseOfficialNotice(html.replace('2026-11-24', '2026-11-23'), entry)).toBeNull();
});

it('独立提取单点展馆、多地标跨月、全国多门店降级与缺日期回退的 LBS 活动', () => {
  const entry = latestOfficialNotice(catalog)!;
  const html = `
    <h1>${entry.title}</h1><span class="artDate">${entry.published}</span>
    <div class="artText">
      <p>※维护时间<br>2026年11月25日7:30-9:00</p>
      <p>1.「现世妖约」LBS鬼王活动开启<br>
        ※活动时间：11月28日10:00-11月30日18:00<br>
        ※活动地点：上海新国际博览中心（N3馆）
      </p>
      <p>2. 线下漫展跨月巡游开启<br>
        ※活动时间<br>11月29日-12月2日<br>
        ※活动地点<br>广州保利世贸博览馆、杭州天目里，成都西博城
      </p>
      <p>3. 线下主题快闪联动开启<br>
        ※开放时间：12月1日-5日<br>
        ※活动地址：全国指定门店，详见游戏内活动页
      </p>
      <p>4. 现世鬼王突袭<br>
        ※鬼王地点：武汉国际博览中心
      </p>
      <p>5.「超鬼王来袭」活动开启<br>※活动时间：11月25日维护后-12月1日23:59<br>击败超鬼王可获得积分。</p>
      <p>6. 新皮肤上架商店<br>※活动时间：11月25日维护后<br>皮肤商店限时折扣。</p>
    </div>`;
  const notice = parseOfficialNotice(html, entry);
  if (!notice) throw new Error('LBS 公告解析失败');
  expect(notice.lbsEvents).toEqual([
    {
      title: '「现世妖约」LBS鬼王',
      start: '2026-11-28',
      end: '2026-11-30',
      locations: ['上海新国际博览中心'],
      detail: '上海新国际博览中心（N3馆）',
    },
    {
      title: '线下漫展跨月巡游',
      start: '2026-11-29',
      end: '2026-12-02',
      locations: ['广州保利世贸博览馆', '杭州天目里', '成都西博城'],
      detail: '广州保利世贸博览馆、杭州天目里，成都西博城',
    },
    {
      title: '线下主题快闪联动',
      start: '2026-12-01',
      end: '2026-12-05',
      locations: [],
      detail: '全国指定门店，详见游戏内活动页',
    },
    {
      title: '现世鬼王突袭',
      start: '2026-11-25',
      locations: ['武汉国际博览中心'],
      detail: '武汉国际博览中心',
    },
  ]);
  expect(
    isOfficialNotice({
      ...notice,
      lbsEvents: [
        { title: '非法日期', start: '2026-11-30', end: '2026-11-28', locations: ['杭州天目里'] },
      ],
    }),
  ).toBe(false);
});
