/** @file 结界卡 3+1 合成槽单个输入槽位渲染单元。 */
import type { CSSProperties } from "react";
import { Badge } from "@zaiji/ui";
import { GameAssetIcon } from "../icons/GameAssetIcon.tsx";
import {
  resolveRealmCardIcon,
  type RealmCardSlotInput,
} from "./realm-card-slot-helpers.ts";

const HEAD_ROW: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 4,
};

const NAME_ELLIPSIS: CSSProperties = {
  fontWeight: 600,
  fontSize: 13,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

export interface RealmInputSlotCellProps {
  readonly slotIndex: 0 | 1 | 2;
  readonly item: RealmCardSlotInput | null;
  readonly isBase: boolean;
  readonly onSlotClick?: (slotIndex: 0 | 1 | 2) => void;
}

/** 渲染结界卡合成前 3 个素材槽中的单个交互槽位。 */
export function RealmInputSlotCell({
  slotIndex,
  item,
  isBase,
  onSlotClick,
}: RealmInputSlotCellProps) {
  const Tag = onSlotClick ? "button" : "div";
  return (
    <Tag
      type={onSlotClick ? "button" : undefined}
      onClick={onSlotClick ? () => onSlotClick(slotIndex) : undefined}
      className={onSlotClick ? "z-focusable" : undefined}
      style={{
        minWidth: 0,
        padding: 10,
        borderRadius: "var(--z-radius-recessed)",
        background: "var(--z-bg-recessed)",
        border: item
          ? "1px solid var(--z-brand-soft-border)"
          : "1px dashed var(--z-border-strong)",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        gap: 8,
        textAlign: "left",
        cursor: onSlotClick ? "pointer" : "default",
        color: "var(--z-text-1)",
      }}
    >
      <div style={HEAD_ROW}>
        <span style={{ fontSize: 11, color: "var(--z-text-2)" }}>
          素材槽 {slotIndex + 1} {slotIndex < 2 ? "＋" : "⟹"}
        </span>
        <Badge tone={isBase ? "brand" : item ? "info" : "neutral"}>
          {isBase ? "底卡" : item ? `${item.star}★` : "空槽"}
        </Badge>
      </div>
      {item ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <GameAssetIcon
            src={resolveRealmCardIcon(item.name, item.iconSrc, item.star)}
            alt={item.name}
            size="md"
          />
          <div style={{ minWidth: 0 }}>
            <div style={NAME_ELLIPSIS}>
              {item.star}★ {item.name}
            </div>
            <div style={{ fontSize: 11, color: "var(--z-text-2)" }}>
              {item.yieldText ?? (onSlotClick ? "点击移出槽位" : "已填入素材")}
            </div>
          </div>
        </div>
      ) : (
        <div
          style={{
            fontSize: 12,
            color: "var(--z-text-2)",
            padding: "6px 0",
          }}
        >
          ＋ 点选结界卡放入槽 {slotIndex + 1}
        </div>
      )}
    </Tag>
  );
}
