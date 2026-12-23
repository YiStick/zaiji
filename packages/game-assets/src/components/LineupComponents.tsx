/** @file 阵容一图流看板 LineupOneImageBoard、配速轴 SpeedOrderTimeline 与预设条 PresetEquipmentStrip。 */
import type { ReactNode } from "react";
import { Badge, Card } from "@zaiji/ui";
import type { GameRarity } from "../catalog/rarity-styles.ts";
import { LineupSlotCard } from "./DomainMicroBadges.tsx";

/** 阵容单名出战单位槽位契约。 */
export interface LineupMemberSlot {
  readonly id: string;
  readonly name: string;
  readonly rarity?: GameRarity;
  readonly suitSummary: string;
  readonly speed: number | null;
  readonly note?: string;
  readonly avatarSrc?: string | null;
}

/** LineupOneImageBoard 组件属性。 */
export interface LineupOneImageBoardProps {
  readonly title: string;
  readonly sceneTag?: string;
  readonly members: readonly LineupMemberSlot[];
  readonly qrSlot?: ReactNode;
}

/** 渲染支持导出分享与暗色二维码白静区插槽的阵容一图流看板。 */
export function LineupOneImageBoard({
  title,
  sceneTag,
  members,
  qrSlot,
}: LineupOneImageBoardProps) {
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <div style={{ fontSize: "var(--z-type-section)", fontWeight: 700 }}>
          {title}
        </div>
        {sceneTag && <Badge tone="brand">{sceneTag}</Badge>}
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: qrSlot ? "minmax(0, 1fr) auto" : "1fr",
          gap: 12,
          alignItems: "start",
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))",
            gap: 8,
          }}
        >
          {members.map((m) => (
            <LineupSlotCard key={m.id} member={m} />
          ))}
        </div>
        {qrSlot}
      </div>
    </Card>
  );
}

/** SpeedOrderTimeline 组件属性。 */
export interface SpeedOrderTimelineProps {
  readonly members: readonly LineupMemberSlot[];
}

/** 渲染按行动速度自快到慢排列的出手顺序时间轴。 */
export function SpeedOrderTimeline({ members }: SpeedOrderTimelineProps) {
  const ordered = [...members].sort(
    (a, b) => (b.speed ?? -1) - (a.speed ?? -1),
  );
  return (
    <div
      role="list"
      aria-label="阵容出手配速轴"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 8,
      }}
    >
      {ordered.map((m, i) => (
        <div
          key={m.id}
          role="listitem"
          style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
        >
          {i > 0 && <span style={{ color: "var(--z-text-3)" }}>→</span>}
          <Badge tone={i === 0 ? "brand" : "neutral"}>
            {i + 1}. {m.name} {m.speed === null ? "(未读)" : m.speed.toFixed(1)}
          </Badge>
        </div>
      ))}
    </div>
  );
}

/** PresetEquipmentStrip 玩家预设阵容条属性。 */
export interface PresetEquipmentStripProps {
  readonly presetName: string;
  readonly groupName?: string;
  readonly spiritName?: string;
  readonly members: readonly LineupMemberSlot[];
}

/** 渲染玩家预设方案装备条及契灵核验标签。 */
export function PresetEquipmentStrip({
  presetName,
  groupName,
  spiritName,
  members,
}: PresetEquipmentStripProps) {
  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontWeight: 600 }}>
          {groupName ? `${groupName} / ` : ""}
          {presetName}
        </span>
        <Badge tone={spiritName ? "info" : "neutral"}>
          契灵：{spiritName ?? "未绑定"}
        </Badge>
      </div>
      <SpeedOrderTimeline members={members} />
    </Card>
  );
}
