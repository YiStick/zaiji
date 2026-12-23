/** @file 游戏原生六号位御魂轮盘 SoulSlotWheel（左弧 1→2→3，右弧自下而上 4→5→6）。 */
import { Badge } from "@zaiji/ui";
import { isSixPieceEligibleSuit } from "../catalog/soul-suits-catalog.ts";

/** 御魂计算器 5 种套装组合模式。 */
export type SoulSetComposeMode =
  "4+2" | "4+boss2" | "2+2+2" | "6-piece" | "rainbow";

/** 单个御魂槽位摘要。 */
export interface SoulWheelSlotData {
  readonly slot: 1 | 2 | 3 | 4 | 5 | 6;
  readonly suitName?: string;
  readonly mainStat?: string;
  readonly level?: number;
}

/** SoulSlotWheel 组件属性。 */
export interface SoulSlotWheelProps {
  readonly slots: readonly SoulWheelSlotData[];
  readonly activeSlot?: 1 | 2 | 3 | 4 | 5 | 6;
  readonly onSelectSlot?: (slot: 1 | 2 | 3 | 4 | 5 | 6) => void;
  readonly primarySuitName?: string;
  readonly composeMode?: SoulSetComposeMode;
}

/** 原版固定方位百分比：左弧自上而下 1→2→3，右弧自下而上 4→5→6（外层静态锚点防抖动）。 */
const SLOT_ANCHORS: Readonly<
  Record<1 | 2 | 3 | 4 | 5 | 6, { readonly left: string; readonly top: string }>
> = {
  1: { left: "26%", top: "20%" },
  2: { left: "14%", top: "50%" },
  3: { left: "26%", top: "80%" },
  4: { left: "74%", top: "80%" },
  5: { left: "86%", top: "50%" },
  6: { left: "74%", top: "20%" },
} as const;

const SLOT_ORDER: readonly (1 | 2 | 3 | 4 | 5 | 6)[] = [1, 2, 3, 4, 5, 6];

/** 渲染忠实游戏原版六号位方位的御魂轮盘。 */
export function SoulSlotWheel({
  slots,
  activeSlot,
  onSelectSlot,
  primarySuitName,
  composeMode = "4+2",
}: SoulSlotWheelProps) {
  const bySlot = new Map(slots.map((s) => [s.slot, s]));
  const sixEligible = primarySuitName
    ? isSixPieceEligibleSuit(primarySuitName)
    : false;

  return (
    <div className="z-slot-wheel" role="group" aria-label="六号位御魂轮盘">
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          transform: "translate(-50%, -50%)",
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 4,
        }}
      >
        <span style={{ fontSize: "var(--z-type-group)", fontWeight: 700 }}>
          {primarySuitName ?? "自由配装"}
        </span>
        <Badge
          tone={composeMode === "6-piece" || sixEligible ? "brand" : "neutral"}
        >
          {composeMode === "6-piece" ? "六件套模式" : composeMode}
        </Badge>
      </div>

      {SLOT_ORDER.map((slotNo) => {
        const anchor = SLOT_ANCHORS[slotNo];
        const info = bySlot.get(slotNo);
        const active = activeSlot === slotNo;
        return (
          <div
            key={slotNo}
            className="z-slot-anchor"
            style={{ left: anchor.left, top: anchor.top }}
          >
            <button
              type="button"
              data-active={active ? "true" : "false"}
              aria-pressed={active}
              aria-label={`${slotNo}号位${info?.suitName ? ` ${info.suitName}` : " 空置"}`}
              onClick={() => onSelectSlot?.(slotNo)}
              className="z-slot-btn z-focusable"
            >
              <span className="z-num" style={{ fontSize: 11, fontWeight: 700 }}>
                {slotNo}号
              </span>
              <span
                style={{
                  fontSize: 10,
                  color: "var(--z-text-2)",
                  maxWidth: 44,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {info?.mainStat ?? "未装"}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
