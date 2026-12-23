/** @file 验证作者整组上架与 180 天时效门禁边界，防止超期旧码、缺码或错误来源混入目录。 */
import { expect, it } from 'vitest';
import fang from '../src/features/soul-discard/data/fang-schemes.json';
import night from '../src/features/soul-discard/data/night-schemes.json';
import { publishCreatorCollections } from '../src/features/soul-discard/model/creator-publication';

/** 以夜笙两份真实配套构建待发布组。@param entries 待验证条目。@returns 180 天时效与完整性检查结果。 */
function publish(entries: readonly unknown[]) {
  return publishCreatorCollections([{ author: '夜笙从小就很困', tiers: ['中高练度'], entries }], {
    nowDate: '2026-11-27',
    maxAgeDays: 180,
  });
}

it('弃置和强化缺任意一个都整组下架，三档完整配套与通用弃置均正常上架', () => {
  expect(publish(night)).toHaveLength(2);
  expect(publish([night[0]])).toEqual([]);
  expect(publish([night[1]])).toEqual([]);
  expect(publish([])).toEqual([]);
  expect(
    publishCreatorCollections(
      [{ author: 'yys方寒', tiers: ['新手', '中练度', '高练度'], entries: fang }],
      { nowDate: '2026-11-27', maxAgeDays: 180 },
    ),
  ).toHaveLength(6);
  expect(
    publishCreatorCollections(
      [
        {
          author: 'yys方寒',
          tiers: ['新手', '中练度', '高练度'],
          entries: fang.filter((entry) => entry.tier !== '高练度'),
        },
      ],
      { nowDate: '2026-11-27', maxAgeDays: 180 },
    ),
  ).toEqual([]);
});

it.each(['2025-03-19', '2026-05-20', '2027-03-19', '2026-02-30'])(
  '超 180 天或非法方案日期 %s 整组拦截，不因近期核对而冒充有效方案',
  (published) => {
    expect(publish(night.map((entry) => ({ ...entry, published })))).toEqual([]);
  },
);

it.each(['image', 'payload', 'source', 'sourceImage', 'sourceImageSha256'])(
  '缺少 %s 时不保留同组其他条目凑数',
  (key) => {
    expect(publish([{ ...night[0], [key]: undefined }, night[1]])).toEqual([]);
  },
);

it('来源、图片路径、载荷、日期或身份不合法时整组拒绝', () => {
  /** changes 分别覆盖伪链接、占位路径、官网二维码、无效哈希及目录身份冲突。 */
  const changes = [
    { source: 'javascript:alert(1)' },
    { image: '/other.png' },
    { payload: 'https://yys.163.com/' },
    { sourceImageSha256: 'unknown' },
    { checked: '2026-01-01' },
    { author: '其他作者' },
    { id: night[1].id },
    { kind: 'unknown' },
    { tier: '未知' },
  ];
  for (const change of changes) expect(publish([{ ...night[0], ...change }, night[1]])).toEqual([]);
});
