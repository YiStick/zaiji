/** @file 脱敏结界卡、带技能详情式神与满速多套装御魂样例构造器（仅内存会话使用）。 */

/** 构造结界卡样例实例列表，覆盖低星配对、升星与高星太鼓/斗鱼。 */
export function createSampleRealmCards(): ReadonlyArray<{
  readonly itemId: number;
  readonly uid: string;
}> {
  const groups: ReadonlyArray<readonly [number, number]> = [
    [200001, 24],
    [200002, 18],
    [200003, 6],
    [200004, 32],
    [200005, 4],
    [200006, 2],
    [200014, 8],
    [200015, 6],
    [200024, 3],
    [200025, 4],
    [200026, 1],
    [200034, 2],
    [200035, 3],
    [200036, 2],
  ];
  return groups.flatMap(([itemId, count]) =>
    Array.from({ length: count }, (_, idx) => ({ itemId, uid: `audit-card-${itemId}-${idx}` })),
  );
}

/** 构造含真实技能编号与满级觉醒态的样例式神，确保 SkillList 与 SkillTooltip 可交互悬停。 */
export function createSampleHeroes(): readonly Record<string, unknown>[] {
  const seeds: ReadonlyArray<readonly [string, number, string, readonly number[]]> = [
    ['h-amaterasu-1', 556, '天照', [5561, 5562, 5563]],
    ['h-shiranui-1', 330, '不知火', [3301, 3302, 3303]],
    ['h-susanoo-1', 389, '须佐之男', [3891, 3892, 3893]],
    ['h-asura-1', 364, '阿修罗', [3641, 3642, 3643]],
    ['h-senhime-1', 356, '千姬', [3561, 3562, 3563]],
    ['h-kaguya-1', 372, '因幡辉夜姬', [3721, 3722, 3723]],
  ];
  return seeds.map(([heroUid, heroId, name, skillIds]) => ({
    heroUid,
    heroId,
    name,
    level: 40,
    star: 6,
    awake: 1,
    skills: skillIds.map((skillId) => ({ skill_id: skillId, level: 5 })),
  }));
}

/** 构造严格自洽的 4 腿 +15 强化记录（9 条事件），避免被御魂分析判定为缺强化记录。 */
function buildRolls(
  primaryKey: string,
  primaryStep: number,
  upgradeCount: number,
  otherAttrs: readonly (readonly [string, number])[],
): ReadonlyArray<readonly [string, number]> {
  const rolls: Array<readonly [string, number]> = [];
  for (let i = 0; i < 1 + upgradeCount; i += 1) {
    rolls.push([primaryKey, Number(primaryStep.toFixed(4))]);
  }
  const restUpgrades = 5 - upgradeCount;
  otherAttrs.forEach(([k, v], idx) => {
    const times = idx === 0 ? 1 + restUpgrades : 1;
    const step = Number((v / times).toFixed(4));
    for (let i = 0; i < times; i += 1) rolls.push([k, step]);
  });
  return rolls;
}

/** 按位置返回六星标准主属性字典。 */
function defaultMainAttrs(
  pos: number,
  variant: 'dps' | 'speed' | 'hit' | 'res',
): Record<string, number> {
  if (pos === 1) return { attackAdditionVal: 486 };
  if (pos === 2) return variant === 'dps' ? { attackAdditionRate: 0.55 } : { speedAdditionVal: 57 };
  if (pos === 3) return { defenseAdditionVal: 104 };
  if (pos === 4) {
    if (variant === 'hit') return { debuffEnhance: 0.55 };
    if (variant === 'res') return { debuffResist: 0.55 };
    return { attackAdditionRate: 0.55 };
  }
  if (pos === 5) return { maxHpAdditionVal: 2052 };
  return variant === 'dps' ? { critPowerAdditionVal: 0.89 } : { maxHpAdditionRate: 0.55 };
}

/** 生成单件六星 +15 御魂（带完整强化事件与可选首领固有属性）。 */
function makeSoul(opts: {
  readonly uid: string;
  readonly pos: number;
  readonly suitId: number;
  readonly mainVariant: 'dps' | 'speed' | 'hit' | 'res';
  readonly subSpeed: number;
  readonly fullSpeed?: boolean;
  readonly critRate?: number;
  readonly critPower?: number;
  readonly hit?: number;
  readonly res?: number;
  readonly singleAttr?: number;
}): Record<string, unknown> {
  const speedUpgrades = opts.fullSpeed ? 5 : 4;
  const speedStep = opts.subSpeed / (1 + speedUpgrades);
  const others: Array<readonly [string, number]> = [
    ['critRateAdditionVal', opts.critRate ?? 0.08],
    ['critPowerAdditionVal', opts.critPower ?? 0.04],
    [opts.mainVariant === 'res' ? 'debuffResist' : 'debuffEnhance', opts.hit ?? opts.res ?? 0.04],
  ];
  const randomAttrs: Record<string, number> = { speedAdditionVal: opts.subSpeed };
  for (const [k, v] of others) randomAttrs[k] = v;
  return {
    uid: opts.uid,
    equipId: 100006 + opts.pos * 10000,
    suitId: opts.suitId,
    strongLevel: 15,
    lock: true,
    inHero: true,
    inPlan: true,
    love: false,
    garbage: false,
    ...(opts.singleAttr ? { singleAttr: opts.singleAttr } : {}),
    baseAttrs: defaultMainAttrs(opts.pos, opts.mainVariant),
    randomAttrs,
    randomAttrRolls: buildRolls('speedAdditionVal', speedStep, speedUpgrades, others),
  };
}

/** 构造覆盖满速头/命中尾/抵抗尾、五大一速分组、散件 1~4 速与首领御魂的丰满脱敏御魂库。 */
export function createSampleSouls(): readonly Record<string, unknown>[] {
  const list: Record<string, unknown>[] = [];
  // 1. 满速头（2号位主速 + 5手全中速）、满速命中尾与抵抗尾（4号位主命/抗 + 5手全中速）
  const headTailSeeds: ReadonlyArray<
    readonly [string, number, number, 'speed' | 'hit' | 'res', number]
  > = [
    ['audit-head-1', 2, 300010, 'speed', 17.34],
    ['audit-head-2', 2, 300019, 'speed', 17.08],
    ['audit-head-3', 2, 300030, 'speed', 16.82],
    ['audit-hittail-1', 4, 300019, 'hit', 17.16],
    ['audit-hittail-2', 4, 300002, 'hit', 16.74],
    ['audit-restail-1', 4, 300080, 'res', 17.22],
    ['audit-restail-2', 4, 300012, 'res', 16.68],
  ];
  for (const [uid, pos, suitId, variant, spd] of headTailSeeds) {
    list.push(makeSoul({ uid, pos, suitId, mainVariant: variant, subSpeed: spd, fullSpeed: true }));
  }

  // 2. 五大分组代表套装（每套 1~6 号位成套高速，覆盖基础/命中/抵抗/输出/其他）
  const suitSpecs: ReadonlyArray<readonly [number, 'dps' | 'speed' | 'hit' | 'res', number]> = [
    [300010, 'speed', 16.8], // 招财猫
    [300019, 'hit', 16.5], // 火灵
    [300034, 'speed', 16.2], // 蚌精
    [300080, 'res', 16.6], // 共潜
    [300079, 'speed', 15.9], // 遗念火
    [300012, 'res', 15.8], // 轮入道
    [300002, 'hit', 16.1], // 雪幽魂
    [300035, 'hit', 15.6], // 魅妖
    [300023, 'res', 15.5], // 木魅
    [300039, 'res', 15.3], // 返魂香
    [300030, 'dps', 16.4], // 破势
    [300048, 'dps', 16.0], // 狂骨
    [300083, 'dps', 15.7], // 海月火玉
    [300021, 'speed', 15.4], // 薙魂
    [300032, 'speed', 15.1], // 珍珠
  ];
  for (const [suitId, mode, baseSpd] of suitSpecs) {
    for (let pos = 1; pos <= 6; pos += 1) {
      const subSpeed = Number((baseSpd - pos * 0.25).toFixed(2));
      const mainVariant = pos === 2 && mode !== 'dps' ? 'speed' : mode;
      list.push(
        makeSoul({
          uid: `audit-s-${suitId}-${pos}`,
          pos,
          suitId,
          mainVariant,
          subSpeed,
          fullSpeed: pos === 1 && baseSpd >= 16.4,
          critRate: mode === 'dps' ? 0.14 : 0.05,
          critPower: mode === 'dps' ? 0.12 : 0.04,
          hit: mode === 'hit' ? 0.12 : 0.04,
          res: mode === 'res' ? 0.12 : 0.04,
        }),
      );
    }
  }

  // 3. 首领御魂（带合法 singleAttr 固有属性，避免被判定缺失固有）与待强化胚子
  const bossPieces: ReadonlyArray<readonly [string, number, number, number]> = [
    ['audit-boss-1', 5, 300052, 1],
    ['audit-boss-2', 6, 300052, 4],
    ['audit-boss-3', 5, 300077, 1],
    ['audit-boss-4', 6, 300077, 4],
  ];
  for (const [uid, pos, suitId, singleAttr] of bossPieces) {
    list.push(
      makeSoul({
        uid,
        pos,
        suitId,
        mainVariant: 'dps',
        subSpeed: 13.8,
        critRate: 0.14,
        critPower: 0.12,
        singleAttr,
      }),
    );
  }
  return list;
}
