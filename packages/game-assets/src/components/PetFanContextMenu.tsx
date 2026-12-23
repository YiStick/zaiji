/** @file 桌崽专属和风扇形右键菜单 PetFanContextMenu（含多开方案与形象切换二级扇面）。 */
import { useMemo } from "react";
import {
  FanMenu,
  UiIcon,
  type FanMenuItem,
  type FanMenuSpread,
} from "@zaiji/ui";
import { GameNavIcon } from "../icons/GameNavIcon.tsx";

/** 桌崽扇形菜单标准动作标识。 */
export type PetFanActionId =
  "workbench" | "fengmo" | "gallery" | "multiLaunch" | "hide" | "quit";

/** 已安装桌崽形象简项。 */
export interface PetFanCharacterOption {
  readonly id: string;
  readonly label: string;
  readonly active?: boolean;
}

/** 多开快捷方案简项。 */
export interface PetFanPresetOption {
  readonly id: string;
  readonly label: string;
}

/** PetFanContextMenu 组件属性。 */
export interface PetFanContextMenuProps {
  readonly open: boolean;
  readonly anchorPoint: { readonly x: number; readonly y: number };
  readonly onClose: () => void;
  readonly onSelectAction: (action: PetFanActionId) => void;
  readonly characters?: readonly PetFanCharacterOption[];
  readonly activeCharacterName?: string;
  readonly onSelectCharacter?: (id: string) => void;
  readonly presets?: readonly PetFanPresetOption[];
  readonly onSelectPreset?: (presetId: string) => void;
  readonly spread?: FanMenuSpread;
  readonly inline?: boolean;
}

/** 渲染专用于三维桌崽右键呼出的和风扇形菜单（支持切换形象与多开二级子扇面）。 */
export function PetFanContextMenu({
  open,
  anchorPoint,
  onClose,
  onSelectAction,
  characters = [],
  activeCharacterName = "桌崽",
  onSelectCharacter,
  presets = [],
  onSelectPreset,
  spread = "fan",
  inline = false,
}: PetFanContextMenuProps) {
  const items = useMemo<readonly FanMenuItem[]>(() => {
    const switchChildren: FanMenuItem[] = characters.length
      ? characters.slice(0, 6).map((c) => ({
          id: `char-${c.id}`,
          label: c.label,
          role: "menuitemradio" as const,
          checked: Boolean(c.active),
          icon: <GameNavIcon name="desktop-pet" size="sm" />,
          onSelect: () => onSelectCharacter?.(c.id),
        }))
      : [
          {
            id: "char-gallery",
            label: "前往图鉴下载",
            icon: <GameNavIcon name="desktop-pet" size="sm" />,
            onSelect: () => onSelectAction("gallery"),
          },
        ];

    const presetChildren: FanMenuItem[] | undefined = presets.length
      ? presets.slice(0, 6).map((p) => ({
          id: `preset-${p.id}`,
          label: p.label,
          icon: <UiIcon name="window-grid" size="sm" />,
          onSelect: () => onSelectPreset?.(p.id),
        }))
      : undefined;

    return [
      {
        id: "workbench",
        label: "打开工作台",
        icon: <GameNavIcon name="workbench" size="sm" />,
        onSelect: () => onSelectAction("workbench"),
      },
      {
        id: "fengmo",
        label: "逢魔密信",
        icon: <GameNavIcon name="fengmo" size="sm" />,
        onSelect: () => onSelectAction("fengmo"),
      },
      {
        id: "multiLaunch",
        label: "一键多开",
        icon: <GameNavIcon name="multi-launch" size="sm" />,
        children: presetChildren,
        onSelect: () => onSelectAction("multiLaunch"),
      },
      {
        id: "switch",
        label: "切换形象",
        icon: <UiIcon name="user-switch" size="sm" />,
        children: switchChildren,
      },
      {
        id: "gallery",
        label: "模型图鉴",
        icon: <GameNavIcon name="desktop-pet" size="sm" />,
        onSelect: () => onSelectAction("gallery"),
      },
      {
        id: "hide",
        label: "暂时收起",
        icon: <UiIcon name="pointer-through" size="sm" />,
        onSelect: () => onSelectAction("hide"),
      },
      {
        id: "quit",
        label: "退出崽记",
        danger: true,
        icon: <UiIcon name="close" size="sm" />,
        onSelect: () => onSelectAction("quit"),
      },
    ];
  }, [characters, presets, onSelectAction, onSelectCharacter, onSelectPreset]);

  return (
    <FanMenu
      open={open}
      anchorPoint={anchorPoint}
      onClose={onClose}
      items={items}
      spread={spread}
      inline={inline}
      centerLabel={activeCharacterName}
      centerIcon={<GameNavIcon name="desktop-pet" size="sm" />}
      ariaLabel="桌崽扇形快捷菜单"
    />
  );
}
