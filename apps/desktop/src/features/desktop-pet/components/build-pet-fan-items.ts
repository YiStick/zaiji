/** @file 桌崽扇形右键菜单条目组装器：全员统一精修和风图标、式神小头像形象子扇面及多开自适应扇叶。 */
import { createElement, type ReactNode } from 'react';
import { PetCharacterAvatarIcon, PetMenuIcon, type PetMenuIconName } from '@zaiji/game-assets';
import type { FanMenuItem } from '@zaiji/ui';
import type { PetPresetMenuEntry, PetPresetMenuIntent } from '../../multi-launch/presets';
import type { usePetMenuConfig } from '../hooks/usePetMenuConfig';
import { getPetCharacter, type PetCharacterId } from '../model/pet-catalog';
import type { PetMenuItemId } from '../model/pet-menu-config';
import { resolvePetCharacterAvatar } from '../model/pet-shikigami-catalog';
import type { PetMenuAction } from '../services/pet-menu-actions';
import type { InstalledPetModel } from '../services/pet-model-bridge';

/** 「形象与模型」子扇面最多直接展示的已下载形象数量。 */
const MAX_SWITCH_ITEMS = 7;

/** 桌崽主菜单项标识到精修和风图标名称的静态映射表。 */
const PET_MENU_ACTION_ICON_MAP: Readonly<Record<PetMenuItemId | 'gallery', PetMenuIconName>> = {
  workbench: 'workbench',
  fengmo: 'fengmo',
  switch: 'switch',
  gallery: 'gallery',
  multiLaunch: 'multi-launch',
  multiFront: 'multi-front',
  hide: 'hide',
  quit: 'quit',
};

/** 桌崽扇形菜单构建入参。 */
export interface BuildPetFanItemsInput {
  /** 用户启用并排序后的主菜单配置。 */
  readonly visibleItems: ReturnType<typeof usePetMenuConfig>['visibleItems'];
  /** 已安装的本地 3D 桌崽列表。 */
  readonly installed: readonly InstalledPetModel[];
  /** 当前激活形象标识与切换锁定态。 */
  readonly character: PetCharacterId;
  readonly isSwitching: boolean;
  /** 动态探测所得的多开启停与窗口前置菜单状态。 */
  readonly presetMenu: PetPresetMenuEntry;
  readonly frontMenu: PetPresetMenuEntry;
  /** 标准动作、角色切换与多开意图回调。 */
  readonly onSelectAction: (action: PetMenuAction) => void;
  readonly onSelectCharacter: (character: PetCharacterId) => void;
  readonly onPresetIntent: (intent: PetPresetMenuIntent) => void;
}

/** 映射桌崽右键菜单各动作对应的精修彩色和风图标。@param id 菜单项标识。@returns 和风图标节点。 */
function actionIcon(id: PetMenuItemId | 'gallery'): ReactNode {
  return createElement(PetMenuIcon, { name: PET_MENU_ACTION_ICON_MAP[id] });
}

/** 依据多开子菜单项的结构化意图选择对应的和风图标。@param intent 动作意图。@param danger 危险标记。@returns 和风图标节点。 */
function presetSubmenuIcon(intent: PetPresetMenuIntent, danger?: boolean): ReactNode {
  const name: PetMenuIconName =
    danger || intent.kind === 'close'
      ? 'preset-close'
      : intent.kind === 'front'
        ? 'multi-front'
        : intent.kind === 'start'
          ? 'preset-start'
          : 'multi-launch';
  return createElement(PetMenuIcon, { name });
}

/** 将多开状态机条目转换为 FanMenu 扇叶（直触动作或二级子扇面）。
 * @param id 扇叶稳定标识。
 * @param menu 状态机输出条目。
 * @param icon 扇叶图标。
 * @param onPresetIntent 多开意图回调。
 * @returns FanMenu 扇叶定义。
 */
function toPresetFanItem(
  id: 'multiLaunch' | 'multiFront',
  menu: PetPresetMenuEntry,
  icon: ReactNode,
  onPresetIntent: (intent: PetPresetMenuIntent) => void,
): FanMenuItem {
  if (menu.kind === 'submenu') {
    const children: FanMenuItem[] = menu.items.flatMap((sub) =>
      sub.kind === 'divider'
        ? []
        : [
            {
              id: sub.id,
              label: sub.label,
              disabled: sub.disabled,
              danger: sub.danger,
              icon: presetSubmenuIcon(sub.intent, sub.danger),
              onSelect: () => onPresetIntent(sub.intent),
            },
          ],
    );
    return { id, label: menu.label, icon, children };
  }
  return {
    id,
    label: menu.label,
    icon,
    disabled: menu.disabled,
    danger: menu.danger,
    onSelect: () => onPresetIntent(menu.intent),
  };
}

/**
 * 按用户配置、已下载形象与多开实时状态组装 FanMenu 扇叶数组。
 * @param input 菜单配置、模型清单、多开状态与动作回调。
 * @returns 可直接传给 @zaiji/ui FanMenu 的扇叶集合。
 */
export function buildPetFanMenuItems({
  visibleItems,
  installed,
  character,
  isSwitching,
  presetMenu,
  frontMenu,
  onSelectAction,
  onSelectCharacter,
  onPresetIntent,
}: BuildPetFanItemsInput): FanMenuItem[] {
  const switchChildren: FanMenuItem[] = installed.length
    ? installed.slice(0, MAX_SWITCH_ITEMS).map((model) => {
        const info = getPetCharacter(model.id);
        return {
          id: `char-${model.id}`,
          label: `${info.hero} · ${info.skin}`,
          role: 'menuitemradio',
          checked: model.id === character,
          disabled: isSwitching,
          icon: createElement(PetCharacterAvatarIcon, {
            avatarSrc: resolvePetCharacterAvatar(model.id),
          }),
          onSelect: () => onSelectCharacter(model.id),
        };
      })
    : [{ id: 'char-empty', label: '暂无已下载桌崽', disabled: true, icon: actionIcon('gallery') }];
  switchChildren.push({
    id: 'switch-gallery',
    label: '模型管理 / 图鉴',
    icon: actionIcon('gallery'),
    onSelect: () => onSelectAction('gallery'),
  });

  if (visibleItems.length === 0) {
    return [
      {
        id: 'gallery',
        label: '打开桌崽图鉴…',
        icon: actionIcon('gallery'),
        onSelect: () => onSelectAction('gallery'),
      },
      {
        id: 'quit',
        label: '退出崽记',
        danger: true,
        icon: actionIcon('quit'),
        onSelect: () => onSelectAction('quit'),
      },
    ];
  }

  const result: FanMenuItem[] = [];
  for (const entry of visibleItems) {
    if (entry.id === 'switch') {
      result.push({
        id: 'switch',
        label: entry.label,
        icon: actionIcon('switch'),
        disabled: isSwitching,
        children: switchChildren,
      });
      continue;
    }
    if (entry.id === 'multiLaunch') {
      result.push(
        toPresetFanItem('multiLaunch', presetMenu, actionIcon('multiLaunch'), onPresetIntent),
      );
      continue;
    }
    if (entry.id === 'multiFront') {
      result.push(
        toPresetFanItem('multiFront', frontMenu, actionIcon('multiFront'), onPresetIntent),
      );
      continue;
    }
    const action: PetMenuAction = entry.id;
    result.push({
      id: entry.id,
      label: entry.label,
      icon: actionIcon(action),
      danger: entry.id === 'quit',
      onSelect: () => onSelectAction(action),
    });
  }
  return result;
}
