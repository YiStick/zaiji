/** @file 满速头尾极值卡片 SpeedHeadTailCard（降序 Top 5 锁高 + 0 枚诚实态引导）。 */
import { useMemo, useState } from "react";
import { Badge, Button, Card } from "@zaiji/ui";

/** 单枚高速度御魂条目。 */
export interface SpeedSoulChipItem {
  readonly uid: string;
  readonly suitName: string;
  readonly slot: 1 | 2 | 3 | 4 | 5 | 6;
  readonly speed: number;
  readonly equippedHero?: string;
}

/** SpeedHeadTailCard 组件属性。 */
export interface SpeedHeadTailCardProps {
  readonly title: string;
  readonly items: readonly SpeedSoulChipItem[];
  readonly potentialEmbryoCount?: number;
  readonly onOpenDrawer?: () => void;
}

/** 渲染严格降序、锁死高度不内嵌滚动条的散件/招财一速头尾卡片。 */
export function SpeedHeadTailCard({
  title,
  items,
  potentialEmbryoCount = 0,
  onOpenDrawer,
}: SpeedHeadTailCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);

  const sorted = useMemo(
    () => [...items].sort((a, b) => b.speed - a.speed),
    [items],
  );
  const topMax = sorted[0];
  const overflowCount = Math.max(0, sorted.length - 5);
  const visibleItems =
    sorted.length > 6 && !expanded ? sorted.slice(0, 5) : sorted;
  const activeItem =
    sorted.find((x) => x.uid === selectedUid) ?? sorted[0] ?? null;

  return (
    <Card style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 8,
        }}
      >
        <div style={{ fontSize: "var(--z-type-card)", fontWeight: 600 }}>
          {title}
        </div>
        <div
          className="z-num"
          style={{ fontSize: "var(--z-type-kpi)", fontWeight: 700 }}
        >
          {topMax ? `+${topMax.speed.toFixed(2)}` : "0 枚"}
        </div>
      </div>

      {sorted.length === 0 ? (
        <div
          style={{
            padding: 10,
            borderRadius: "var(--z-radius-recessed)",
            background: "var(--z-bg-recessed)",
            fontSize: "var(--z-type-meta)",
            color: "var(--z-text-2)",
          }}
        >
          当前实读 0 枚满速；另有 {potentialEmbryoCount} 枚 4
          手双速潜力胚子待强化核验。
        </div>
      ) : (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {visibleItems.map((item) => (
              <button
                key={item.uid}
                type="button"
                onClick={() => setSelectedUid(item.uid)}
                className="z-chip z-focusable"
                data-active={activeItem?.uid === item.uid ? "true" : "false"}
              >
                <span>
                  {item.suitName}·{item.slot}号
                </span>
                <strong className="z-num">+{item.speed.toFixed(2)}</strong>
              </button>
            ))}
            {sorted.length > 6 && !expanded && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setExpanded(true)}
              >
                +{overflowCount} 枚 · 展开
              </Button>
            )}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "var(--z-type-meta)",
              color: "var(--z-text-2)",
            }}
          >
            <span>
              {activeItem?.equippedHero
                ? `装备式神：${activeItem.equippedHero}`
                : "当前状态：未装备闲置"}
            </span>
            <div
              style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
            >
              <Badge tone="neutral">共 {sorted.length} 枚</Badge>
              {onOpenDrawer && (
                <Button size="sm" variant="ghost" onClick={onOpenDrawer}>
                  抽屉全览 →
                </Button>
              )}
            </div>
          </div>
        </>
      )}
    </Card>
  );
}
