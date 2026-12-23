/** @file 桌宠右键多开子菜单与动作条目构造辅助函数。 */
import type {
  PetPresetMenuEntry,
  PetPresetMenuIntent,
  PetPresetSubmenuAction,
} from './pet-preset-menu-types';
import type { MultiPreset, PresetRunSummary } from './preset-types';

/** 打开多开窗口配置页的共用菜单意图。 */
export const openConfigIntent: PetPresetMenuIntent = { kind: 'open-multi-launch' };

/** 构造顶层直触动作条目。
 * @param label 展示文案。
 * @param intent 点击意图。
 * @param disabled 是否禁用。
 * @param danger 是否为危险操作。
 * @returns 顶层条目。
 */
export function topAction(
  label: string,
  intent: PetPresetMenuIntent,
  disabled = false,
  danger = false,
): PetPresetMenuEntry {
  return { kind: 'action', label, disabled, danger, intent };
}

/** 构造子菜单动作条目。
 * @param id 稳定菜单项标识。
 * @param label 展示文案。
 * @param intent 点击意图。
 * @param danger 是否为危险操作。
 * @returns 子菜单动作条目。
 */
export function subAction(
  id: string,
  label: string,
  intent: PetPresetMenuIntent,
  danger = false,
): PetPresetSubmenuAction {
  return { kind: 'action', id, label, danger, intent };
}

/** 构造含分隔线的两段式子菜单，顶部为常规操作，底部为危险关闭。
 * @param label 顶层子菜单文案。
 * @param topItems 分隔线上方的常规操作列表。
 * @param closeItem 分隔线下方的关闭操作。
 * @returns 子菜单条目。
 */
export function splitSubmenu(
  label: string,
  topItems: readonly PetPresetSubmenuAction[],
  closeItem: PetPresetSubmenuAction,
): PetPresetMenuEntry {
  return {
    kind: 'submenu',
    label,
    submenuLabel: '多开方案控制',
    items: [...topItems, { kind: 'divider', id: 'preset-submenu-divider' }, closeItem],
  };
}

/** 构造跨方案运行态子菜单：兼顾启动首选、补启与一键关闭（窗口前置已独立升至第一层级）。
 * @param featured 当前首选方案，可能为空。
 * @param featuredSummary 首选方案的运行态摘要。
 * @param running 其他正在运行的方案及其运行态摘要。
 * @param rootConfigured 是否已配置游戏安装目录。
 * @returns 跨方案子菜单条目。
 */
export function buildOtherRunningSubmenu(
  featured: MultiPreset | null,
  featuredSummary: PresetRunSummary | null,
  running: { readonly preset: MultiPreset; readonly summary: PresetRunSummary },
  rootConfigured: boolean,
): PetPresetMenuEntry {
  /** other 为运行中的非首选方案，otherSummary 为其运行态统计。 */
  const { preset: other, summary: otherSummary } = running;
  /** topItems 依次放入启动首选/前往配置以及补启遗漏窗口。 */
  const topItems: PetPresetSubmenuAction[] = [];
  if (rootConfigured && featured && featuredSummary && featuredSummary.selected > 0) {
    topItems.push(
      subAction(
        'preset-start-featured',
        `启动「${featured.name}」(${featuredSummary.selected}个)`,
        {
          kind: 'start',
          presetId: featured.id,
        },
      ),
    );
  } else {
    topItems.push(
      subAction(
        'preset-open-config',
        rootConfigured ? '前往勾选窗口' : '前往配置目录',
        openConfigIntent,
      ),
    );
  }
  /** otherMissing 记录该运行中方案尚未启动的勾选窗口数。 */
  const otherMissing = otherSummary.selected - otherSummary.running;
  if (rootConfigured && otherMissing > 0) {
    topItems.push(
      subAction('preset-resume-other', `补启「${other.name}」(${otherMissing}个)`, {
        kind: 'start',
        presetId: other.id,
      }),
    );
  }
  return splitSubmenu(
    `多开 · ${other.name} 运行中 (${otherSummary.running}/${otherSummary.selected})`,
    topItems,
    subAction(
      'preset-close-other',
      `一键关闭「${other.name}」(${otherSummary.running}个)`,
      { kind: 'close', presetId: other.id },
      true,
    ),
  );
}
