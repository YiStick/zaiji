/** @file 验证档案卡的资源编号、明确零值与异常快照边界。 */
import { expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import {
  profileDuelRank,
  profileDuelScoreIcon,
} from '../src/features/account-read/model/profile-duel-rank';
import {
  formatProfileNumber,
  profileResourceAmount,
} from '../src/features/account-read/model/profile-resources';

it('按精确编号读取余额，保留零值，不混入同名资源', () => {
  /** snapshot 是虚构资源记录，字符串编号与数字编号采用同一匹配规则。 */
  const snapshot = {
    items: [
      { id: '900016', amount: 1200 },
      { id: 900003, amount: 0 },
      { id: 900002, amount: 4500 },
      { id: 123, name: '勾玉', amount: 999 },
    ],
  };
  expect(profileResourceAmount(snapshot, 900016)).toBe(1200);
  expect(profileResourceAmount(snapshot, 900003)).toBe(0);
  expect(profileResourceAmount(snapshot, 900002)).toBe(4500);
});

it('未读取、未匹配、读取失败或重复记录均不伪造余额', () => {
  expect(profileResourceAmount({}, 900002)).toBeNull();
  expect(profileResourceAmount({ items: [] }, 900002)).toBeNull();
  expect(profileResourceAmount({ items: null }, 900002)).toBeNull();
  expect(
    profileResourceAmount(
      { items: [{ id: 900002, amount: 4 }], errors: { items: '失败' } },
      900002,
    ),
  ).toBeNull();
  expect(
    profileResourceAmount(
      {
        items: [
          { id: 900002, amount: 4 },
          { id: '900002', amount: 8 },
        ],
      },
      900002,
    ),
  ).toBeNull();
  for (const amount of [-1, NaN, Infinity, 1.5]) {
    expect(profileResourceAmount({ items: [{ id: 900002, amount }] }, 900002)).toBeNull();
  }
});

it('格式化真实零值、单位与未知积分', () => {
  expect(formatProfileNumber(0)).toBe('0');
  expect(formatProfileNumber(1800, '分')).toBe('1,800 分');
  expect(formatProfileNumber(undefined)).toBe('未读取');
  expect(formatProfileNumber(-1)).toBe('未读取');
});

it.each([
  [1001, '一段', 'rank-1'],
  [1200, '二段', 'rank-2'],
  [1400, '三段', 'rank-3'],
  [1600, '四段', 'rank-4'],
  [1800, '五段', 'rank-5'],
  [2000, '六段', 'rank-6'],
  [2199, '六段', 'rank-6'],
  [2200, '七段', 'rank-7'],
  [2399, '七段', 'rank-7'],
  [2400, '八段', 'rank-8'],
  [2699, '八段', 'rank-8'],
  [2700, '九段', 'rank-9'],
  [2999, '九段', 'rank-9'],
  [3000, '名士及以上', 'stars'],
  [5000, '名士及以上', 'stars'],
])('个人斗技积分 %i 使用 %s 的游戏图片 %s', (score, name, asset) => {
  /** icon 是与实际段位对应的本地图片，文件名独立于游戏图集中的内部编号。 */
  const icon = `/assets/duel-ranks/${asset}.png`;
  expect(profileDuelRank(score)).toMatchObject({ name, icon });
  expect(existsSync(`public${icon}`)).toBe(true);
});

it.each([null, undefined, 0, 1000, -1, 2200.5, NaN, Infinity])(
  '积分 %s 不足以判断段位，使用通用图标',
  (score) => {
    expect(profileDuelRank(score)).toBeUndefined();
    expect(existsSync(`public${profileDuelScoreIcon}`)).toBe(true);
  },
);
