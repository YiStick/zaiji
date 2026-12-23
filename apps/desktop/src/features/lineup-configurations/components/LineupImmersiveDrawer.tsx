/**
 * @file 沉浸模式右侧滑出精调抽屉，直接承载公共 LineupSlotInspector。
 */
import { memo } from 'react';
import type { LineupVariant, OnmyojiSlotConfig, ShikigamiSlotConfig } from '../model/lineup-types';
import { LineupSlotInspector } from './LineupSlotInspector';

/** 滑出精调抽屉入参。 */
interface LineupImmersiveDrawerProps {
  /** 当前档位与选中槽位。 */
  readonly variant: LineupVariant;
  readonly selectedSlotId: string;
  /** 关闭抽屉及全部槽位精调回调。 */
  readonly onClose: () => void;
  readonly onUpdateSlot: (
    slotId: string,
    updater: (prev: ShikigamiSlotConfig) => ShikigamiSlotConfig,
  ) => void;
  readonly onUpdateOnmyoji: (updater: (prev: OnmyojiSlotConfig) => OnmyojiSlotConfig) => void;
  readonly onPickMainHero: (slotId: string) => void;
  readonly onPickSubHero: (slotId: string) => void;
  readonly onPickSoul: (slotId: string, target: 'mainSet' | 'subSet' | 'thirdSet') => void;
  readonly onPickHunling: () => void;
  readonly onSendSingleCalc: (slotId: string) => void;
  readonly onOpenCodeModal: () => void;
  readonly onOpenExportModal: () => void;
}

/**
 * 渲染模式 B 右侧滑出精调抽屉与遮罩。
 * @param props 档位、选中槽位及回调。
 * @returns 遮罩与右侧抽屉。
 */
export const LineupImmersiveDrawer = memo(function LineupImmersiveDrawer({
  variant,
  selectedSlotId,
  onClose,
  onUpdateSlot,
  onUpdateOnmyoji,
  onPickMainHero,
  onPickSubHero,
  onPickSoul,
  onPickHunling,
  onSendSingleCalc,
  onOpenCodeModal,
  onOpenExportModal,
}: LineupImmersiveDrawerProps) {
  return (
    <>
      <div className="lc-drawer-backdrop" aria-hidden="true" onClick={onClose} />
      <aside className="lc-drawer" aria-label="右侧槽位精调抽屉">
        <LineupSlotInspector
          variant={variant}
          selectedSlotId={selectedSlotId}
          inDrawer
          onCloseDrawer={onClose}
          onUpdateSlot={onUpdateSlot}
          onUpdateOnmyoji={onUpdateOnmyoji}
          onPickMainHero={onPickMainHero}
          onPickSubHero={onPickSubHero}
          onPickSoul={onPickSoul}
          onPickHunling={onPickHunling}
          onSendSingleCalc={onSendSingleCalc}
          onOpenCodeModal={onOpenCodeModal}
          onOpenExportModal={onOpenExportModal}
        />
      </aside>
    </>
  );
});
