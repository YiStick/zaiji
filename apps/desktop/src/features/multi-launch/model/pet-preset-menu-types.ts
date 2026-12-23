/** @file 桌宠右键「一键启停多开」自适应单入口的结构化意图与菜单呈现类型。 */
import type { MultiPreset } from './preset-types';
import type { InstanceStatus } from './window-types';

/** 桌宠多开菜单点击后可执行的结构化意图。 */
export type PetPresetMenuIntent =
  | { readonly kind: 'start'; readonly presetId: string }
  | { readonly kind: 'close'; readonly presetId: string }
  | { readonly kind: 'front'; readonly presetId: string }
  | { readonly kind: 'open-multi-launch' }
  | { readonly kind: 'none' };

/** 子菜单中的单个可执行条目。 */
export interface PetPresetSubmenuAction {
  readonly kind: 'action';
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly danger?: boolean;
  readonly intent: PetPresetMenuIntent;
}

/** 子菜单分组分隔线。 */
export interface PetPresetSubmenuDivider {
  readonly kind: 'divider';
  readonly id: string;
}

/** 子菜单条目联合类型。 */
export type PetPresetSubmenuEntry = PetPresetSubmenuAction | PetPresetSubmenuDivider;

/** 自适应单入口的最终呈现形态：顶层直触动作或按需展开子菜单。 */
export type PetPresetMenuEntry =
  | {
      readonly kind: 'action';
      readonly label: string;
      readonly disabled: boolean;
      readonly danger: boolean;
      readonly intent: PetPresetMenuIntent;
    }
  | {
      readonly kind: 'submenu';
      readonly label: string;
      readonly submenuLabel: string;
      readonly items: readonly PetPresetSubmenuEntry[];
    };

/** 计算自适应单入口所需的完整快照输入。 */
export interface PetPresetUnifiedInput {
  readonly presets: readonly MultiPreset[];
  readonly states: Readonly<Record<string, InstanceStatus>>;
  readonly rootConfigured: boolean;
  readonly loading: boolean;
  readonly isLaunchBusy: boolean;
  readonly pendingAction: '' | 'start' | 'close' | 'front';
}
