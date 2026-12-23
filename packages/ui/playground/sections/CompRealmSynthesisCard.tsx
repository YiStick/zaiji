/** @file 结界卡磁贴与 3+1 合成槽联动推演沙盒卡 CompRealmSynthesisCard。 */
import { useState } from "react";
import { RealmCardRecipeSlots, RealmCardTile } from "@zaiji/game-assets";
import { ResponsiveGrid } from "@zaiji/ui";

interface RealmSample {
  readonly id: string;
  readonly name: string;
  readonly star: 1 | 2 | 3 | 4 | 5 | 6;
  readonly hours: number;
  readonly hourlyYieldText: string;
  readonly iconSrc: string;
}

const REALM_SAMPLES: readonly RealmSample[] = [
  {
    id: "rc1",
    name: "太鼓",
    star: 6,
    hours: 26,
    hourlyYieldText: "67 勾玉/h",
    iconSrc: "/assets/realm-cards/200031.png",
  },
  {
    id: "rc2",
    name: "太阴符咒",
    star: 4,
    hours: 22,
    hourlyYieldText: "高星底卡",
    iconSrc: "/assets/realm-cards/200001.png",
  },
  {
    id: "rc3",
    name: "伞室内",
    star: 2,
    hours: 18,
    hourlyYieldText: "金币变异垫卡",
    iconSrc: "/assets/realm-cards/200011.png",
  },
  {
    id: "rc4",
    name: "斗鱼",
    star: 2,
    hours: 18,
    hourlyYieldText: "体力变异垫卡",
    iconSrc: "/assets/realm-cards/200021.png",
  },
];

function summarizeExpected(picked: readonly (RealmSample | null)[]): string {
  const valid = picked.filter((x): x is RealmSample => x !== null);
  if (valid.length < 3) {
    return `点选上方结界卡磁贴补齐剩余 ${3 - valid.length} 枚素材槽`;
  }
  const maxStar = Math.max(...valid.map((x) => x.star));
  const variantCount = valid.filter((x) => x.name !== "太阴符咒").length;
  if (variantCount >= 2) {
    return `双变异垫底：保底变异产出 ${Math.max(4, maxStar)}★~6★ 太鼓 / 斗鱼`;
  }
  return `升星合成：概率产出 ${Math.min(6, maxStar + 1)}★ 太阴或随机变异卡`;
}

export interface CompRealmSynthesisCardProps {
  readonly onNotify: (msg: string) => void;
}

/** 渲染结界卡磁贴选择与 3+1 合成槽实时交互推演示例。 */
export function CompRealmSynthesisCard({
  onNotify,
}: CompRealmSynthesisCardProps) {
  const [slotIds, setSlotIds] = useState<readonly (string | null)[]>([
    "rc2",
    "rc3",
    "rc4",
  ]);

  const resolvedSlots = slotIds.map(
    (id) => REALM_SAMPLES.find((c) => c.id === id) ?? null,
  );

  const handleTilePick = (cardId: string): void => {
    setSlotIds((prev) => {
      const emptyIdx = prev.findIndex((x) => x === null);
      if (emptyIdx >= 0) {
        return prev.map((v, i) => (i === emptyIdx ? cardId : v));
      }
      return [cardId, prev[1] ?? null, prev[2] ?? null];
    });
  };

  return (
    <>
      <ResponsiveGrid preset="cards">
        {REALM_SAMPLES.map((card) => (
          <RealmCardTile
            key={card.id}
            id={card.id}
            name={card.name}
            star={card.star}
            hours={card.hours}
            hourlyYieldText={card.hourlyYieldText}
            iconSrc={card.iconSrc}
            selected={slotIds.includes(card.id)}
            onSelect={handleTilePick}
          />
        ))}
      </ResponsiveGrid>

      <RealmCardRecipeSlots
        slots={resolvedSlots.map((c) =>
          c
            ? {
                name: c.name,
                star: c.star,
                iconSrc: c.iconSrc,
                yieldText: c.hourlyYieldText,
              }
            : null,
        )}
        expectedOutputText={summarizeExpected(resolvedSlots)}
        onSlotClick={(idx) => {
          setSlotIds((prev) => prev.map((v, i) => (i === idx ? null : v)));
          onNotify(`已移出素材槽 ${idx + 1}`);
        }}
        onClear={() => {
          setSlotIds([null, null, null]);
          onNotify("已清空结界卡 3+1 合成槽");
        }}
      />
    </>
  );
}
