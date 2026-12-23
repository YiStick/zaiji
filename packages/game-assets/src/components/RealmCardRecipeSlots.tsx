/** @file 结界卡 3+1 合成槽组件 RealmCardRecipeSlots（3 素材槽 + 1 变异/升星产出目标槽）。 */
import type { CSSProperties } from "react";
import { Badge, Button, Card } from "@zaiji/ui";
import { GameAssetIcon } from "../icons/GameAssetIcon.tsx";
import { RealmInputSlotCell } from "./realm-card-slot-cell.tsx";
import {
  resolveRealmCardIcon,
  resolveRecipeOutputPreview,
  type RealmCardRecipeSlotsProps,
  type RealmCardSlotInput,
} from "./realm-card-slot-helpers.ts";

export {
  resolveRealmCardIcon,
  type RealmCardOutputPreview,
  type RealmCardRecipeSlotsProps,
  type RealmCardSlotInput,
} from "./realm-card-slot-helpers.ts";

const HEADER_ROW: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
};

const SLOTS_GRID: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
  gap: 8,
  alignItems: "stretch",
};

const HEAD_ROW: CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 4,
};

/** 渲染结界卡三合一（3 素材输入槽 + 1 变异升星目标产出槽）交互推演台。 */
export function RealmCardRecipeSlots({
  slots,
  expectedOutputText,
  outputSlot,
  onSlotClick,
  onClear,
}: RealmCardRecipeSlotsProps) {
  const normalized: readonly [
    RealmCardSlotInput | null,
    RealmCardSlotInput | null,
    RealmCardSlotInput | null,
  ] = [slots[0] ?? null, slots[1] ?? null, slots[2] ?? null];
  const filled = normalized.filter((s): s is RealmCardSlotInput => s !== null);
  const maxStar =
    filled.length > 0 ? Math.max(...filled.map((s) => s.star)) : 0;
  const baseIdx = normalized.findIndex((s) => s?.star === maxStar);
  const ready = filled.length === 3;
  const out = resolveRecipeOutputPreview(
    filled.length,
    maxStar,
    expectedOutputText,
    outputSlot,
  );

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={HEADER_ROW}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <strong style={{ fontSize: "var(--z-type-group)" }}>
            结界卡 3+1 合成槽 (RealmCardRecipeSlots)
          </strong>
          <Badge tone={ready ? "success" : "neutral"}>
            {ready ? "3+1 配方就绪" : `已放入 ${filled.length}/3`}
          </Badge>
        </div>
        {onClear && filled.length > 0 && (
          <Button size="sm" variant="ghost" onClick={onClear}>
            清空槽位
          </Button>
        )}
      </div>

      <div style={SLOTS_GRID}>
        {([0, 1, 2] as const).map((idx) => {
          const item = normalized[idx];
          const isBase = item !== null && filled.length >= 2 && idx === baseIdx;
          return (
            <RealmInputSlotCell
              key={idx}
              slotIndex={idx}
              item={item}
              isBase={isBase}
              onSlotClick={onSlotClick}
            />
          );
        })}

        <div
          style={{
            minWidth: 0,
            padding: 10,
            borderRadius: "var(--z-radius-recessed)",
            background: ready
              ? "var(--z-brand-soft-bg)"
              : "var(--z-bg-recessed)",
            border: ready
              ? "1.5px solid var(--z-brand-primary)"
              : "1px dashed var(--z-border-default)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <div style={HEAD_ROW}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: ready ? "var(--z-brand-primary)" : "var(--z-text-2)",
              }}
            >
              产出槽 (+1)
            </span>
            <Badge tone={ready ? "brand" : "neutral"}>
              {out.badgeText ?? "变异预期"}
            </Badge>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <GameAssetIcon
              src={resolveRealmCardIcon(
                out.name,
                out.iconSrc,
                ready ? Math.max(4, maxStar) : 6,
              )}
              alt={out.name}
              size="md"
              vaultHalo={ready}
            />
            <div style={{ minWidth: 0 }}>
              <div
                className="z-num"
                style={{ fontWeight: 700, fontSize: 12.5 }}
              >
                {out.starText} · {out.name}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: "var(--z-text-2)",
                  lineHeight: 1.35,
                }}
              >
                预期：{expectedOutputText}
              </div>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
