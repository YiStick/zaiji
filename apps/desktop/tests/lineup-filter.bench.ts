/** @file 阵容检索微基准，使用真实离线资料和固定查询，性能数据不作为脆弱的单测阈值。 */
import { expect, it } from 'vitest';
import { lineupRecommendations } from '../src/features/lineup-recommendations/model/recommendation-catalog';
import { filterRecommendations } from '../src/features/lineup-recommendations/model/recommendation-filter';
import type { RecommendationFilters } from '../src/features/lineup-recommendations/model/recommendation-types';

/** queries 覆盖无关键词、规范名称、操作说明、分类与空结果；每轮处理六次完整检索。 */
const queries: readonly RecommendationFilters[] = [
  { query: '', category: '', difficulty: 0 },
  { query: '魂十 瑶音紧那罗', category: '', difficulty: 0 },
  { query: 'X4X', category: '', difficulty: 0 },
  { query: '天照', category: 'souls', difficulty: 0 },
  { query: '普攻', category: 'pacts', difficulty: 4 },
  { query: '不存在的阵容', category: '', difficulty: 0 },
];

/** rounds 和 batch 分别为独立采样轮数与每轮六类查询的重复次数。 */
const rounds = 7;
const batch = 40;

it('记录 135 套资料的六类连续检索耗时', () => {
  /** checksum 消费真实结果，samples 保存每次六类查询的平均毫秒数。 */
  let checksum = 0;
  const samples: number[] = [];
  for (let warmup = 0; warmup < batch; warmup += 1) {
    for (const query of queries) filterRecommendations(lineupRecommendations, query);
  }
  for (let round = 0; round < rounds; round += 1) {
    /** started 为本轮单调时钟起点，不包含资料加载和工作线程启动。 */
    const started = performance.now();
    for (let iteration = 0; iteration < batch; iteration += 1) {
      for (const query of queries)
        checksum += filterRecommendations(lineupRecommendations, query).length;
    }
    samples.push((performance.now() - started) / batch);
  }
  expect(checksum).toBeGreaterThan(0);
  console.info(
    JSON.stringify({
      entries: lineupRecommendations.length,
      queries: queries.length,
      rounds,
      batch,
      medianMs: samples.slice().sort((left, right) => left - right)[3],
      samples,
    }),
  );
});
