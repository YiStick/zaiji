/** @file 结界卡 1~6★ 原版图标磁贴与三合一变异预期快速沙盒抽屉。 */
import { useMemo, useState } from 'react';
import { RealmCardRecipeSlots, RealmCardTile } from '@zaiji/game-assets';
import { Button, Drawer, ResponsiveGrid } from '@zaiji/ui';
import { realmCardIcon } from '../../../shared/catalog/realm-card-icons';

interface SampleRealmCard {
  readonly id: string;
  readonly name: string;
  readonly star: 1 | 2 | 3 | 4 | 5 | 6;
  readonly hours: number;
  readonly yieldText: string;
  readonly variant: boolean;
}

const SAMPLE_CARDS: readonly SampleRealmCard[] = [
  { id: 'c1', name: '太阴符咒', star: 1, hours: 16, yieldText: '基础经验', variant: false },
  { id: 'c2', name: '太阴符咒', star: 2, hours: 18, yieldText: '经验提升', variant: false },
  { id: 'c3', name: '太阴符咒', star: 3, hours: 20, yieldText: '中阶经验', variant: false },
  { id: 'c4', name: '胧车', star: 4, hours: 10, yieldText: '结界鳞 + 经验', variant: false },
  { id: 'c5', name: '太鼓', star: 5, hours: 24, yieldText: '勾玉产出', variant: true },
  { id: 'c6', name: '斗鱼', star: 6, hours: 26, yieldText: '体力产出', variant: true },
];

function inferExpectedOutput(picked: readonly SampleRealmCard[]): string {
  if (picked.length < 3) {
    return `还需放入 ${3 - picked.length} 枚结界卡以推演三合一预期`;
  }
  const maxStar = Math.max(...picked.map((c) => c.star));
  const minStar = Math.min(...picked.map((c) => c.star));
  const hasSpecial = picked.some((c) => c.name === '胧车');
  const hasVariant = picked.some((c) => c.variant);
  if (hasVariant || hasSpecial) {
    return `${Math.min(6, maxStar)}★ 变异卡保底 / 概率升星太鼓·斗鱼`;
  }
  if (maxStar >= 4 && minStar <= 2) {
    return '高星垫低星：保底同星或概率变异太鼓/斗鱼/伞室内';
  }
  return `${Math.min(6, maxStar + 1)}★ 升星太阴或随机变异卡`;
}

/** SynthesisQuickRecipeLab 组件属性。 */
export interface SynthesisQuickRecipeLabProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/** 渲染 1~6★ 原版结界卡磁贴与三合一合成槽推演抽屉。 */
export function SynthesisQuickRecipeLab({ open, onClose }: SynthesisQuickRecipeLabProps) {
  const [slotIds, setSlotIds] = useState<string[]>(['c4', 'c1', 'c2']);

  const pickedCards = useMemo(
    () =>
      slotIds
        .map((id) => SAMPLE_CARDS.find((item) => item.id === id) ?? null)
        .filter((item): item is SampleRealmCard => item !== null),
    [slotIds],
  );

  function handleSelectCard(cardId: string): void {
    setSlotIds((prev) => (prev.length >= 3 ? [cardId] : [...prev, cardId]));
  }

  return (
    <Drawer open={open} onClose={onClose} title="三合一结界卡合成槽推演" size="md">
      <div className="synthesis-lab-stack">
        <div className="synthesis-lab-bar">
          <span>点选下方 1~6★ 结界卡磁贴填入合成槽：</span>
          <Button size="sm" variant="ghost" onClick={() => setSlotIds([])}>
            清空槽位
          </Button>
        </div>

        <RealmCardRecipeSlots
          slots={[0, 1, 2].map((idx) => {
            const c = pickedCards[idx];
            return c
              ? {
                  name: c.name,
                  star: c.star,
                  iconSrc: realmCardIcon(c.name, c.star),
                  yieldText: c.yieldText,
                }
              : null;
          })}
          expectedOutputText={inferExpectedOutput(pickedCards)}
          onSlotClick={(slotIdx) => setSlotIds((prev) => prev.filter((_, idx) => idx !== slotIdx))}
        />

        <ResponsiveGrid preset="dense">
          {SAMPLE_CARDS.map((card) => (
            <RealmCardTile
              key={card.id}
              id={card.id}
              name={card.name}
              star={card.star}
              hours={card.hours}
              hourlyYieldText={card.yieldText}
              iconSrc={realmCardIcon(card.name, card.star)}
              selected={slotIds.includes(card.id)}
              onSelect={handleSelectCard}
            />
          ))}
        </ResponsiveGrid>
      </div>
    </Drawer>
  );
}
