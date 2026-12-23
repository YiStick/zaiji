/** @file 桌崽和风扇形右键菜单：接入 @zaiji/ui FanMenu，圆心展示当前式神本地头像并动态呈现多开与形象子扇面。 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { GameNavIcon } from '@zaiji/game-assets';
import { FanMenu } from '@zaiji/ui';
import { AssetImage } from '../../../shared/components/AssetImage';
import { syncAppearanceFromStorage } from '../../../shared/stores/appearance-store';
import type { PetPresetMenuIntent } from '../../multi-launch/presets';
import { usePetMenuConfig } from '../hooks/usePetMenuConfig';
import { usePetPresetMenus } from '../hooks/usePetPresetMenu';
import { getPetCharacter, type PetCharacterId } from '../model/pet-catalog';
import { resolvePetCharacterAvatar } from '../model/pet-shikigami-catalog';
import type { PetMenuAction, PetPresetAction } from '../services/pet-menu-actions';
import { listInstalledPetModels, type InstalledPetModel } from '../services/pet-model-bridge';
import { buildPetFanMenuItems } from './build-pet-fan-items';

/** PetContextMenu 的输入与交互契约。 */
interface PetContextMenuProps {
  /** 点击点在视口中的横纵坐标（CSS 像素）。 */
  readonly x: number;
  readonly y: number;
  /** 当前已确认激活的形象标识。 */
  readonly character: PetCharacterId;
  /** 正在保存切换时暂缓再次触发。 */
  readonly isSwitching: boolean;
  /** 桌宠侧瞬态多开动作锁，防止快速重复点击。 */
  readonly pendingPresetAction?: '' | PetPresetAction;
  /** 执行工作台、逢魔答题、图鉴、多开页、隐藏或退出等动作。 */
  readonly onSelectAction: (action: PetMenuAction) => void;
  /** 静默委托执行指定多开方案的一键启动/补启、前置或关闭。 */
  readonly onSelectPresetAction: (action: PetPresetAction, presetId: string) => void;
  /** 选择新的已下载形象。 */
  readonly onSelectCharacter: (character: PetCharacterId) => void;
  /** 关闭菜单并恢复角色焦点。 */
  readonly onClose: () => void;
}

/**
 * 显示桌崽和风扇形右键菜单：按用户配置控制显隐与顺序，支持已下载形象与多开二级子扇面钻取。
 * @param props 视口锚点、当前形象与操作回调。
 * @returns 复用 @zaiji/ui FanMenu 的径向快捷菜单浮层。
 */
export function PetContextMenu({
  x,
  y,
  character,
  isSwitching,
  pendingPresetAction = '',
  onSelectAction,
  onSelectPresetAction,
  onSelectCharacter,
  onClose,
}: PetContextMenuProps) {
  /** menuConfig 提供跨窗同步的可见菜单项与顺序；launchMenu/frontMenu 按需探测全部方案实时运行态。 */
  const { visibleItems } = usePetMenuConfig();
  const { launchMenu, frontMenu } = usePetPresetMenus(pendingPresetAction);
  const [installed, setInstalled] = useState<InstalledPetModel[]>([]);
  const activeHeroName = getPetCharacter(character).hero;
  const avatarSrc = resolvePetCharacterAvatar(character);

  useEffect(() => {
    syncAppearanceFromStorage();
    let active = true;
    void listInstalledPetModels()
      .then((list) => {
        if (active) setInstalled(list);
      })
      .catch(() => {
        if (active) setInstalled([]);
      });
    return () => {
      active = false;
    };
  }, []);

  /** 执行自适应多开入口触发的结构化意图。@param intent 点击意图。@returns 无返回值。 */
  const runPresetIntent = useCallback(
    (intent: PetPresetMenuIntent): void => {
      if (intent.kind === 'open-multi-launch') {
        onSelectAction('multiLaunchPage');
      } else if (intent.kind === 'start' || intent.kind === 'close' || intent.kind === 'front') {
        onSelectPresetAction(intent.kind, intent.presetId);
      }
    },
    [onSelectAction, onSelectPresetAction],
  );

  /** items 按用户配置组装主扇面与二级子扇面；全部隐藏时保留图鉴与退出兜底扇叶。 */
  const items = useMemo(
    () =>
      buildPetFanMenuItems({
        visibleItems,
        installed,
        character,
        isSwitching,
        presetMenu: launchMenu,
        frontMenu,
        onSelectAction,
        onSelectCharacter,
        onPresetIntent: runPresetIntent,
      }),
    [
      character,
      frontMenu,
      installed,
      isSwitching,
      launchMenu,
      onSelectAction,
      onSelectCharacter,
      runPresetIntent,
      visibleItems,
    ],
  );

  return (
    <FanMenu
      open
      anchorPoint={{ x, y }}
      items={items}
      spread={items.length >= 5 ? 'ring' : 'fan'}
      radiusPx={128}
      centerLabel={activeHeroName}
      centerIcon={<GameNavIcon name="desktop-pet" size="sm" />}
      centerAvatar={avatarSrc ? <AssetImage src={avatarSrc} alt="" /> : undefined}
      ariaLabel="崽记右键菜单"
      onClose={onClose}
    />
  );
}
