/** @file 阵容配置 2.0 一图流看板与配速时间轴抽屉（复用 LineupOneImageBoard 与 SpeedOrderTimeline）。 */
import type { GameRarity, LineupMemberSlot } from '@zaiji/game-assets';
import { LineupOneImageBoard, SpeedOrderTimeline } from '@zaiji/game-assets';
import { Drawer } from '@zaiji/ui';
import type { LineupDocument, LineupVariant, SpeedOrderItem } from '../model/lineup-types';
import { resolveHeroDisplay, resolveRoleDisplay } from '../utils/lineup-display';

/** LineupSpeedAndBoardDrawer 属性。 */
export interface LineupSpeedAndBoardDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly doc: LineupDocument;
  readonly variant: LineupVariant;
  readonly speedOrder: readonly SpeedOrderItem[];
}

/** 渲染阵容一图流紧凑看板与出手顺序配速轴抽屉。 */
export function LineupSpeedAndBoardDrawer({
  open,
  onClose,
  doc,
  variant,
  speedOrder,
}: LineupSpeedAndBoardDrawerProps) {
  const speedMap = new Map(speedOrder.map((item) => [item.slotId, item.sortSpeed]));
  const roleInfo = resolveRoleDisplay(variant.onmyoji.roleId);

  const members: LineupMemberSlot[] = [
    ...variant.slots.map((slot) => {
      const hero = resolveHeroDisplay(slot.heroId);
      return {
        id: slot.id,
        name: hero.name,
        rarity: (hero.rarity || undefined) as GameRarity | undefined,
        suitSummary: slot.soul.enabled ? slot.soul.pattern : '未设御魂',
        speed: speedMap.get(slot.id) ?? null,
        note: slot.note || undefined,
        avatarSrc: hero.avatar,
      };
    }),
    {
      id: 'onmyoji',
      name: roleInfo.name,
      suitSummary: '阴阳师',
      speed: speedMap.get('onmyoji') ?? 128,
      avatarSrc: roleInfo.avatar,
    },
  ];

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="lg"
      title={`${doc.title || '未命名阵容'} · 配速与看板速览`}
      subtitle={`当前档位：${variant.name}`}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <SpeedOrderTimeline members={members} />
        <LineupOneImageBoard
          title={doc.title || '未命名阵容'}
          sceneTag={doc.category}
          members={members}
        />
      </div>
    </Drawer>
  );
}
