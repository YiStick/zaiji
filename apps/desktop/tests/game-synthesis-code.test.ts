/** @file 验证游戏结界卡分享码解码、保护合理升星备用、低效审计、重复模板复用与逆序抢料检测。 */
import { expect, it } from 'vitest';
import { auditGameSynthesisScheme } from '../src/features/realm-card-synthesis/model/game-synthesis-audit';
import { decodeGameSynthesisCode } from '../src/features/realm-card-synthesis/model/game-synthesis-code';
import { optimizeGameSynthesis } from '../src/features/realm-card-synthesis/model/game-synthesis-optimization';
import { buildSynthesisInventory } from '../src/features/realm-card-synthesis/model/synthesis-inventory';
import { buildSynthesisPlan } from '../src/features/realm-card-synthesis/model/synthesis-plan';
import { DEFAULT_SYNTHESIS_PREFERENCES } from '../src/features/realm-card-synthesis/model/synthesis-preferences';

/** makeCode 构造虚构的分享码。@param bytes 二进制样本。@param names 方案标题列表。@returns 分享文本。 */
function makeCode(bytes: number[], names: string): string {
  return `${Buffer.from(bytes).toString('base64')}|${Buffer.from(names).toString('base64')}|YXV0aG9y##附带说明`;
}

it('读取一字节及三字节掩码，拒绝损坏记录，并准确检查共享材料与低效白烧风险', () => {
  const code = makeCode(
    [0x15, 0x11, 2, 2, 2, 0x31, 0x26, 0x1c, 0xfe, 0x1f, 2, 0, 0, 0x04, 0, 0x28],
    '普通升星&六星洗卡',
  );
  const decoded = decodeGameSynthesisCode(code);
  expect(decoded.schemes.map((scheme) => scheme.name)).toEqual(['普通升星', '六星洗卡']);
  expect(decoded.schemes[1].slots.map((slot) => slot.star)).toEqual([1, 2, 6]);
  expect(decoded.schemes[1].slots[0].types).toContain(19);
  expect(decoded.schemes[1].slots[2].types).toEqual([2, 19, 21]);
  expect(() => decodeGameSynthesisCode('不是方案码')).toThrow('完整结界卡方案码');
  expect(() => decodeGameSynthesisCode(makeCode([0x31, 0x16, 4], '截断'))).toThrow('槽位格式');
  expect(() => decodeGameSynthesisCode(makeCode([0x11, 0x17, 4, 4, 4], '超星级'))).toThrow(
    '无效的材料星级',
  );
  expect(() => decodeGameSynthesisCode(makeCode([0x11, 0x16, 4, 4, 4], '甲&乙'))).toThrow(
    '名称数量',
  );

  const stock = buildSynthesisInventory([
    { uid: 'a', itemId: 200011 },
    { uid: 'b', itemId: 200021 },
    { uid: 'c', itemId: 200016 },
    { uid: 'd', itemId: 200036 },
  ]);
  if (!stock) throw new Error('样本库存缺失');
  const { schemes } = decodeGameSynthesisCode(
    makeCode(
      [
        0x11, 0x16, 4, 4, 4, 0x11, 0x16, 12, 4, 4, 0x11, 0x16, 14, 4, 20, 0x16, 0x44, 4, 4, 4, 0x15,
        0x42, 4, 4, 4,
      ],
      '重复辅料&分配辅料&保留风险&六星白烧&五星白烧',
    ),
  );
  expect(auditGameSynthesisScheme(schemes[0], stock).available).toBe(0);
  expect(auditGameSynthesisScheme(schemes[1], stock)).toEqual({
    available: 1,
    pool: 'variant',
    issues: [],
  });
  expect(auditGameSynthesisScheme(schemes[2], stock).issues).toEqual([
    '槽位 3 建议取消 6 星太鼓，避免消耗留用卡。',
    '这套方案可能混用太阴与非太阴，合成前建议按材料类别分开。',
  ]);
  expect(auditGameSynthesisScheme(schemes[3], stock).issues[0]).toContain('6 星已达最高星');
  expect(auditGameSynthesisScheme(schemes[4], stock).issues[0]).toContain('平均星级不足以升星');
});

it('保护唯一合理升星备用方案，优先牺牲同池重复方案补缺，并识别逆序抢料冲突', () => {
  const stock = buildSynthesisInventory(
    [200011, 200011, 200013, 200013, 200015, 200016, 200004, 200004, 200004].map(
      (itemId, index) => ({ uid: String(index), itemId }),
    ),
  );
  if (!stock) throw new Error('样本库存缺失');
  /** 0: 唯一 3+3+3（保护作备用且排在洗五星 5+3+3 之前会提示抢 3 星），2: 重复 6+1+1（优先改写补缺）。 */
  const { schemes } = decodeGameSynthesisCode(
    makeCode(
      [
        0x13, 0x33, 4, 4, 4, 0x11, 0x16, 4, 4, 4, 0x16, 0x11, 4, 4, 4, 0x11, 0x16, 4, 4, 20, 0x12,
        0x26, 4, 4, 4,
      ],
      '三星升星&洗六星&六星重复&成品风险&六星备用',
    ),
  );
  const advice = optimizeGameSynthesis(schemes, stock, buildSynthesisPlan(stock));
  expect(advice.schemes.map((entry) => entry.action)).toEqual([
    'standby',
    'keep',
    'edit',
    'review',
    'standby',
  ]);
  expect(advice.steps.map((step) => [step.sourceIndex, step.originallyMissing])).toEqual([
    [1, false],
    [2, true],
    [null, true],
  ]);
  /** 第 1 条 3+3+3 排在由第 3 条改写后的 5+3+3 之前，双方共享 3 星且 3+3+3 优先级更低，触发调序冲突。 */
  expect(advice.orderConflicts).toHaveLength(1);
  expect(advice.orderConflicts[0]).toMatchObject({
    earlierIndex: 0,
    laterIndex: 2,
    pool: 'variant',
    sharedStars: [3],
  });
  expect(advice.schemes[0].orderHint).toContain('第 3 条之后');
  expect(advice.schemes[0].summary.role).toBe('upgrade-5');
  expect(advice.schemes[1].summary.purposeLabel).toBe('保 6 星洗太鼓');

  /** 零步骤计划下无风险方案均保持 standby，冲突检测也正常识别 4+4+4 排在 5+4+4 前抢 4 星。 */
  const ladderSchemes = decodeGameSynthesisCode(
    makeCode(
      [0x14, 0x44, 4, 4, 4, 0x15, 0x43, 4, 4, 4, 0x13, 0x21, 4, 4, 4, 0x12, 0x11, 4, 4, 4],
      '四星冲六&三四五冲六&升四星&升三星',
    ),
  ).schemes;
  const ladderOpt = optimizeGameSynthesis(ladderSchemes, stock, {
    preferences: DEFAULT_SYNTHESIS_PREFERENCES,
    total: 0,
    steps: [],
    remaining: stock,
  });
  expect(ladderOpt.schemes.map((entry) => entry.action)).toEqual([
    'standby',
    'standby',
    'standby',
    'standby',
  ]);
  expect(ladderOpt.schemes.map((entry) => entry.summary.role)).toEqual([
    'upgrade-6',
    'upgrade-6',
    'upgrade-4',
    'upgrade-3',
  ]);
  expect(ladderOpt.orderConflicts[0]).toMatchObject({
    earlierIndex: 0,
    laterIndex: 1,
    sharedStars: [4],
  });
});

it('关闭兼留开关时将另一种达标卡纳入库存与槽位，并修正争用勾选', () => {
  const cards = [200035, 200025, 200011, 200011].map((itemId, index) => ({
    uid: String(index),
    itemId,
  }));
  const fishKeep = { ...DEFAULT_SYNTHESIS_PREFERENCES, target: 'fish', keepOther: true } as const;
  const fishOnly = { ...fishKeep, keepOther: false };
  expect(buildSynthesisInventory(cards, fishKeep)?.variant[5]).toBe(0);
  const stock = buildSynthesisInventory(cards, fishOnly);
  if (!stock) throw new Error('样本库存缺失');
  const { schemes } = decodeGameSynthesisCode(makeCode([0x11, 0x15, 4, 4, 4], '洗五星'));
  const advice = optimizeGameSynthesis(schemes, stock, buildSynthesisPlan(stock, fishOnly));
  expect(advice.schemes[0].action).toBe('edit');
  expect(advice.steps[0].targetSlots?.[2].types).toContain(4);
  expect(advice.steps[0].targetSlots?.[2].types).not.toContain(3);

  const sharedStock = buildSynthesisInventory(
    [200011, 200011, 200021, 200021, 200015, 200016].map((itemId, index) => ({
      uid: String(index),
      itemId,
    })),
  );
  if (!sharedStock) throw new Error('样本库存缺失');
  const sharedSchemes = decodeGameSynthesisCode(
    makeCode([0x11, 0x16, 4, 4, 4, 0x11, 0x15, 4, 4, 4], '六星限材&五星限材'),
  ).schemes;
  const sharedAdvice = optimizeGameSynthesis(
    sharedSchemes,
    sharedStock,
    buildSynthesisPlan(sharedStock),
  );
  expect(sharedAdvice.schemes.map((entry) => [entry.action, entry.audit.available])).toEqual([
    ['edit', 1],
    ['edit', 1],
  ]);
  expect(sharedAdvice.steps[0].targetSlots?.[0].types).toEqual(expect.arrayContaining([2, 3]));
});
