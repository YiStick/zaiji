/** @file 阴阳师 2/4/6 号位御魂主属性标准目录。 */

/** 单个槽位可选主属性项。 */
export interface SoulMainAttrOption {
  /** 与快照 baseAttrs 对应的属性键。 */
  readonly key: string;
  /** 面向玩家的中文主属性名称。 */
  readonly name: string;
}

/** 阴阳师 2/4/6 号位标准主属性选项映射。 */
export const SOUL_MAIN_SLOT_OPTIONS: Readonly<
  Record<number, readonly SoulMainAttrOption[]>
> = {
  2: [
    { key: "attackAdditionRate", name: "攻击加成" },
    { key: "maxHpAdditionRate", name: "生命加成" },
    { key: "defenseAdditionRate", name: "防御加成" },
    { key: "speedAdditionVal", name: "速度" },
  ],
  4: [
    { key: "attackAdditionRate", name: "攻击加成" },
    { key: "maxHpAdditionRate", name: "生命加成" },
    { key: "defenseAdditionRate", name: "防御加成" },
    { key: "debuffEnhance", name: "效果命中" },
    { key: "debuffResist", name: "效果抵抗" },
  ],
  6: [
    { key: "attackAdditionRate", name: "攻击加成" },
    { key: "maxHpAdditionRate", name: "生命加成" },
    { key: "defenseAdditionRate", name: "防御加成" },
    { key: "critRateAdditionVal", name: "暴击" },
    { key: "critPowerAdditionVal", name: "暴击伤害" },
  ],
};
