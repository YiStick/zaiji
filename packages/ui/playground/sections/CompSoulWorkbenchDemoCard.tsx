/** @file 御魂计算工作台组件群演示卡：集成 WorkbenchGrid、BaseStatStrip、RarityFilterPills、SoulFilterSwitches、SoulMainAttrSelector 与 CalculationResultPill。 */
import { useState } from "react";
import {
  BaseStatStrip,
  CalculationResultPill,
  RarityFilterPills,
  SoulFilterSwitches,
  SoulMainAttrSelector,
  type BaseStatStripItem,
} from "@zaiji/game-assets";
import { Card, WorkbenchGrid } from "@zaiji/ui";

/** 演示卡入参。 */
export interface CompSoulWorkbenchDemoCardProps {
  /** 触发右上角通知回调。 */
  readonly onNotify: (msg: string) => void;
}

const INITIAL_STATS: readonly BaseStatStripItem[] = [
  { key: "speed", label: "速度", value: 112 },
  { key: "critDamage", label: "暴击伤害", value: 1.5, percent: true },
  { key: "attack", label: "攻击", value: 4154 },
  { key: "hp", label: "生命", value: 11734.76 },
  { key: "defense", label: "防御", value: 493.92 },
  { key: "effectHit", label: "效果命中", value: 0, percent: true },
  { key: "effectResist", label: "效果抵抗", value: 0, percent: true },
  { key: "crit", label: "暴击", value: 0.12, percent: true },
];

/** 展示御魂计算顶部横栏 + 下方三列工作台组件群的完整联动。 */
export function CompSoulWorkbenchDemoCard({
  onNotify,
}: CompSoulWorkbenchDemoCardProps) {
  const [rarity, setRarity] = useState("全部");
  const [stats, setStats] =
    useState<readonly BaseStatStripItem[]>(INITIAL_STATS);
  const [sixStarOnly, setSixStarOnly] = useState(true);
  const [maxLevel, setMaxLevel] = useState(true);
  const [unequippedOnly, setUnequippedOnly] = useState(false);
  const [excludePresets, setExcludePresets] = useState(false);
  const [mainAttrs, setMainAttrs] = useState<Record<number, string[]>>({
    2: ["attackAdditionRate"],
    4: ["attackAdditionRate"],
    6: ["critRateAdditionVal", "critPowerAdditionVal"],
  });

  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <strong>
          WorkbenchGrid + 御魂计算工作台组件群（1×8 裸面板行 + 三列 + 摘要胶囊）
        </strong>
        <CalculationResultPill
          label="须佐之男"
          metricText="伤害输出 28,412"
          stale
          actionLabel="查看上次结果"
          onOpen={() => onNotify("打开御魂计算超宽 2xl 结果弹框")}
        />
      </div>

      <WorkbenchGrid
        columns="weighted-3"
        headerBand={
          <Card style={{ display: "grid", gap: 8 }}>
            <RarityFilterPills value={rarity} onChange={setRarity} />
            <BaseStatStrip
              items={stats}
              onChange={(key, next) =>
                setStats((prev) =>
                  prev.map((item) =>
                    item.key === key ? { ...item, value: next } : item,
                  ),
                )
              }
            />
          </Card>
        }
      >
        <Card style={{ display: "grid", gap: 8 }}>
          <strong>筛选开关（SoulFilterSwitches）</strong>
          <SoulFilterSwitches
            sixStarOnly={sixStarOnly}
            onSixStarOnlyChange={setSixStarOnly}
            maxLevel={maxLevel}
            onMaxLevelChange={setMaxLevel}
            unequippedOnly={unequippedOnly}
            onUnequippedOnlyChange={setUnequippedOnly}
            excludePresets={excludePresets}
            onExcludePresetsChange={setExcludePresets}
            occupiedCount={12}
          />
        </Card>
        <Card style={{ display: "grid", gap: 8 }}>
          <strong>2/4/6 主属性（SoulMainAttrSelector）</strong>
          <SoulMainAttrSelector value={mainAttrs} onChange={setMainAttrs} />
        </Card>
        <Card>
          <strong>加权第三列（属性上下限区位）</strong>
        </Card>
      </WorkbenchGrid>
    </section>
  );
}
