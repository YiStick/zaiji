/**
 * @file 共享槽位精细检查器外壳：模式 A 嵌入右栏吸顶面板，模式 B 直接复用到右侧滑出抽屉中。
 */
import { memo } from 'react';
import { Button, IconButton } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import type { LineupVariant, OnmyojiSlotConfig, ShikigamiSlotConfig } from '../model/lineup-types';
import { resolveHeroDisplay, resolveRoleDisplay } from '../utils/lineup-display';
import { LineupOnmyojiInspector } from './LineupOnmyojiInspector';
import { LineupShikigamiInspector } from './LineupShikigamiInspector';

/** 共享槽位检查器外壳入参。 */
interface LineupSlotInspectorProps {
  /** 当前激活档位与选中槽位标识（slot-1..slot-5 或 onmyoji）。 */
  readonly variant: LineupVariant;
  readonly selectedSlotId: string;
  /** 是否以抽屉形态显示（显示关闭按钮）。 */
  readonly inDrawer?: boolean;
  /** 关闭抽屉回调（仅模式 B 使用）。 */
  readonly onCloseDrawer?: () => void;
  /** 更新式神或阴阳师配置的回调。 */
  readonly onUpdateSlot: (
    slotId: string,
    updater: (prev: ShikigamiSlotConfig) => ShikigamiSlotConfig,
  ) => void;
  readonly onUpdateOnmyoji: (updater: (prev: OnmyojiSlotConfig) => OnmyojiSlotConfig) => void;
  /** 打开式神/替补/御魂/契灵网格选择器。 */
  readonly onPickMainHero: (slotId: string) => void;
  readonly onPickSubHero: (slotId: string) => void;
  readonly onPickSoul: (slotId: string, target: 'mainSet' | 'subSet' | 'thirdSet') => void;
  readonly onPickHunling: () => void;
  /** 单槽位发送至御魂计算器，以及底部阵容码与一图流导出入口。 */
  readonly onSendSingleCalc: (slotId: string) => void;
  readonly onOpenCodeModal: () => void;
  readonly onOpenExportModal: () => void;
}

/**
 * 渲染当前选中槽位的完整检查器面板，供专业工作台右栏与沉浸画布抽屉零重复共用。
 * @param props 档位、选中槽位及各类交互回调。
 * @returns 检查器主体。
 */
export const LineupSlotInspector = memo(function LineupSlotInspector({
  variant,
  selectedSlotId,
  inDrawer = false,
  onCloseDrawer,
  onUpdateSlot,
  onUpdateOnmyoji,
  onPickMainHero,
  onPickSubHero,
  onPickSoul,
  onPickHunling,
  onSendSingleCalc,
  onOpenCodeModal,
  onOpenExportModal,
}: LineupSlotInspectorProps) {
  const isOnmyoji = selectedSlotId === 'onmyoji';
  const slotIndex = variant.slots.findIndex((item) => item.id === selectedSlotId);
  const slot = slotIndex >= 0 ? variant.slots[slotIndex] : variant.slots[0];
  const role = resolveRoleDisplay(variant.onmyoji.roleId);
  const hero = resolveHeroDisplay(slot.heroId);
  const headerAvatar = isOnmyoji ? role.avatar : hero.avatar;
  const headerAlt = isOnmyoji ? role.name : hero.name;

  return (
    <>
      <div className="lc-inspector-head">
        <div className="lc-inspector-hero">
          {headerAvatar ? (
            <AssetImage
              src={headerAvatar}
              alt={headerAlt}
              width={40}
              height={40}
              className="lc-inspector-avatar"
            />
          ) : (
            <div className="lc-inspector-avatar" aria-hidden="true" />
          )}
          <div className="lc-slot-hero-info">
            <div className="lc-inspector-title">
              {isOnmyoji
                ? `${role.name}（${role.groupLabel}）`
                : `槽位 #${Math.max(1, slotIndex + 1)} · ${hero.name}`}
            </div>
            <div className="lc-inspector-sub">
              {isOnmyoji
                ? `基准速度 ${variant.onmyoji.speed} · 阴阳师/契灵槽位`
                : `${hero.rarity} · ${slot.star}★ ${slot.level}级`}
            </div>
          </div>
        </div>
        <div className="lc-lib-actions">
          {!isOnmyoji && (
            <Button
              size="xs"
              variant="secondary"
              className="lc-btn lc-btn--sm"
              onClick={() => onPickMainHero(slot.id)}
            >
              更换式神
            </Button>
          )}
          {inDrawer && onCloseDrawer && (
            <IconButton
              size="xs"
              variant="ghost"
              shape="default"
              icon="close"
              className="lc-btn lc-btn--sm lc-btn--ghost"
              label="关闭槽位精调抽屉"
              onClick={onCloseDrawer}
            />
          )}
        </div>
      </div>

      <div className="lc-inspector-body">
        {isOnmyoji ? (
          <LineupOnmyojiInspector
            onmyoji={variant.onmyoji}
            onChange={onUpdateOnmyoji}
            onPickHunling={onPickHunling}
          />
        ) : (
          <LineupShikigamiInspector
            slot={slot}
            onChange={(updater) => onUpdateSlot(slot.id, updater)}
            onPickSoul={(target) => onPickSoul(slot.id, target)}
            onPickSubstitute={() => onPickSubHero(slot.id)}
            onSendSingleCalc={() => onSendSingleCalc(slot.id)}
          />
        )}
      </div>

      <div className="lc-inspector-foot">
        <Button
          size="sm"
          variant="primary"
          className="lc-btn lc-btn--primary"
          onClick={onOpenCodeModal}
        >
          读取 / 生成阵容码
        </Button>
        <Button size="sm" variant="secondary" className="lc-btn" onClick={onOpenExportModal}>
          导出攻略一图流
        </Button>
      </div>
    </>
  );
});
