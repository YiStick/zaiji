/** @file 记录预设关联与大组满级分析的耗时，使用匿名库存，不以机器速度作为单测门槛。 */
import { expect, it } from 'vitest';
import { createPresetMemberResolver } from '../src/features/team-presets/model/preset-members';
import { createBuiltinRulePresets } from '../src/features/soul-discard/model/rule-preset-builtins';
import { analyzeWithRulePreset } from '../src/features/soul-discard/model/rule-preset-engine';
import { presetFixture, presetSnapshot } from './team-presets-fixture';
import { discardSnapshot, discardSoul } from './soul-discard-fixture';

/** 七轮采样覆盖抖动；预设每轮取五次均值，分析每轮只执行一次。 */
const rounds = 7;

/** 采集一次完整业务操作。@param name 场景名。@param action 返回结果校验和的业务操作。@param batch 每轮次数。@returns 无返回值。 */
function measure(name: string, action: () => number, batch: number): void {
  /** samples 保留每次完整操作的耗时；checksum 消费真实结果。 */
  const samples: number[] = [];
  let checksum = action();
  for (let round = 0; round < rounds; round += 1) {
    /** started 使用单调时钟，不包含模块加载与测试环境创建。 */
    const started = performance.now();
    for (let iteration = 0; iteration < batch; iteration += 1) checksum += action();
    samples.push((performance.now() - started) / batch);
  }
  expect(checksum).toBeGreaterThan(0);
  console.info(
    JSON.stringify({
      name,
      rounds,
      batch,
      medianMs: samples.slice().sort((a, b) => a - b)[3],
      samples,
    }),
  );
}

it('记录十二支队伍关联两万件库存的完整耗时', () => {
  /** snapshot 保留需要关联的真实夹具编号，其余匿名库存只增加索引规模。 */
  const snapshot = {
    ...presetSnapshot,
    souls: [
      ...presetSnapshot.souls!,
      ...Array.from({ length: 20_000 }, (_, index) => ({ uid: `inventory-${index}` })),
    ],
  };
  /** teams 模拟默认一页十二支队伍，每队仍按具体实例关联。 */
  const teams = Array.from({ length: 12 }, (_, index) => ({
    ...presetFixture.teams[0],
    id: `team-${index}`,
  }));
  measure(
    'preset-12-teams-20003-souls',
    () => {
      /** resolve 计入首次创建索引成本，避免只测已缓存的理想路径。 */
      const resolve = createPresetMemberResolver(snapshot);
      return teams.reduce((sum, team) => sum + resolve(team).length, 0);
    },
    5,
  );
}, 60_000);

it('记录三千件同组满级御魂的完整分析耗时', () => {
  /** snapshot 只使用匿名合成数据，最大同组规模用于暴露重复库存扫描。 */
  const snapshot = {
    ...discardSnapshot(),
    souls: Array.from({ length: 3_000 }, (_, index) => discardSoul(index)),
  };
  const preset = createBuiltinRulePresets()[1];
  measure(
    'discard-one-group-3000-souls',
    () => analyzeWithRulePreset(snapshot, preset).rows.length,
    1,
  );
}, 60_000);
