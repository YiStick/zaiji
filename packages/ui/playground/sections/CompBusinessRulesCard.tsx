/** @file 业务组件满速头尾、计算约束与整理规则流子卡 CompBusinessRulesCard。 */
import { useState } from "react";
import {
  DamageBonusFields,
  RuleFlowEditor,
  SoulDropWeekStrip,
  SpeedHeadTailCard,
  StatBoundsEditor,
  type RuleImportMergeMode,
  type SoulDiscardRuleItem,
  type StatBoundRule,
} from "@zaiji/game-assets";
import { Card, SplitPane } from "@zaiji/ui";

export interface CompBusinessRulesCardProps {
  readonly onOpenDrawer: () => void;
  readonly onNotify: (msg: string) => void;
}

/** 渲染满速头尾极值、属性上下限、周常掉落与御魂整理规则流。 */
export function CompBusinessRulesCard({
  onOpenDrawer,
  onNotify,
}: CompBusinessRulesCardProps) {
  const [bounds, setBounds] = useState<readonly StatBoundRule[]>([
    { key: "spd", label: "速度区间", precision: 2, min: 156, max: 160 },
    { key: "crit", label: "暴击(%)", precision: 1, min: 100, max: null },
  ]);
  const [dmgBonus, setDmgBonus] = useState({
    extraAtkPct: 45,
    extraDmgPct: 38,
    enemyDefense: 850,
  });
  const [importMode, setImportMode] = useState<RuleImportMergeMode>("append");
  const [rules, setRules] = useState<readonly SoulDiscardRuleItem[]>([
    {
      id: "rf1",
      name: "保护双速六星胚子",
      action: "keep",
      logic: "AND",
      conditions: ["6★", "副属性含速度", "强化 ≤ +3"],
      enabled: true,
      hitCount: 148,
    },
    {
      id: "rf2",
      name: "弃置二四六防御无速",
      action: "discard",
      logic: "AND",
      conditions: ["2/4/6号位", "主属性防御加成", "无速度"],
      enabled: true,
      hitCount: 612,
    },
  ]);

  return (
    <>
      <SplitPane
        preset="56-44"
        primary={
          <SpeedHeadTailCard
            title="散件满速头极值（降序锁高 Top 5）"
            onOpenDrawer={onOpenDrawer}
            items={[
              {
                uid: "u1",
                suitName: "招财猫",
                slot: 2,
                speed: 17.56,
                equippedHero: "镰鼬",
              },
              {
                uid: "u2",
                suitName: "火灵",
                slot: 2,
                speed: 16.92,
                equippedHero: "千姬",
              },
              { uid: "u3", suitName: "蚌精", slot: 2, speed: 16.58 },
            ]}
          />
        }
        secondary={
          <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <strong>StatBoundsEditor & DamageBonusFields</strong>
            <StatBoundsEditor
              bounds={bounds}
              onChange={(key, patch) =>
                setBounds((prev) =>
                  prev.map((b) => (b.key === key ? { ...b, ...patch } : b)),
                )
              }
            />
            <DamageBonusFields {...dmgBonus} onChange={setDmgBonus} />
          </Card>
        }
      />

      <SoulDropWeekStrip
        activeWeekday={5}
        days={[
          { weekday: 1, dayLabel: "周一", suits: ["雪幽魂", "地藏像", "鸣屋"] },
          { weekday: 2, dayLabel: "周二", suits: ["招财猫", "铮", "轮入道"] },
          { weekday: 4, dayLabel: "周四", suits: ["针女", "心眼", "树妖"] },
          { weekday: 5, dayLabel: "周五", suits: ["破势", "狂骨", "海月火玉"] },
        ]}
      />

      <Card>
        <RuleFlowEditor
          rules={rules}
          importMode={importMode}
          onImportModeChange={setImportMode}
          onToggleEnabled={(id, on) =>
            setRules((prev) =>
              prev.map((r) => (r.id === id ? { ...r, enabled: on } : r)),
            )
          }
          onToggleLogic={(id, lg) =>
            setRules((prev) =>
              prev.map((r) => (r.id === id ? { ...r, logic: lg } : r)),
            )
          }
          onExportJson={() => onNotify("已导出御魂整理规则 JSON")}
        />
      </Card>
    </>
  );
}
