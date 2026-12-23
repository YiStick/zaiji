/** @file 桌宠右键「一键启停多开」自适应单入口状态机纯模型，覆盖全部运行、前置与异常边界。 */
import { sortedPresets, summarizePresetRun } from './preset-helpers';
import {
  buildOtherRunningSubmenu,
  openConfigIntent,
  splitSubmenu,
  subAction,
  topAction,
} from './pet-preset-submenu-builders';
import type {
  PetPresetMenuEntry,
  PetPresetMenuIntent,
  PetPresetUnifiedInput,
} from './pet-preset-menu-types';
import type { MultiPreset } from './preset-types';

export type {
  PetPresetMenuEntry,
  PetPresetMenuIntent,
  PetPresetSubmenuAction,
  PetPresetSubmenuDivider,
  PetPresetSubmenuEntry,
  PetPresetUnifiedInput,
} from './pet-preset-menu-types';

/** 汇总所有方案中去重后的勾选窗口标识，供桌宠打开菜单时一次性并发探测。
 * @param presets 方案列表。
 * @returns 去重后的窗口标识数组。
 */
export function collectSelectedProfileIds(presets: readonly MultiPreset[]): string[] {
  /** seen 防止跨方案复用同一窗口时重复探测；ids 保持首选排序顺序。 */
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const preset of sortedPresets(presets)) {
    for (const profile of preset.profiles) {
      if (profile.selected && !seen.has(profile.id)) {
        seen.add(profile.id);
        ids.push(profile.id);
      }
    }
  }
  return ids;
}

/** 按状态机规则计算桌宠右键「一键启停多开」自适应单入口。
 * @param input 方案列表、实时窗口状态与忙碌标志快照。
 * @returns 顶层直触动作或分层子菜单结构。
 */
export function buildPetPresetMenuEntry(input: PetPresetUnifiedInput): PetPresetMenuEntry {
  /** 解构状态快照中的方案、实时窗口状态与忙碌锁。 */
  const { presets, states, rootConfigured, loading, isLaunchBusy, pendingAction } = input;
  if (pendingAction === 'front') return topAction('正在前置多开…', { kind: 'none' }, true);
  if (pendingAction === 'close') return topAction('正在关闭多开…', { kind: 'none' }, true);
  if (isLaunchBusy || pendingAction === 'start')
    return topAction('正在启动多开…', { kind: 'none' }, true);
  if (loading) return topAction('多开 · 检查状态中…', { kind: 'none' }, true);

  /** ordered 按置顶优先排序；featured 为首选方案，otherRunning 为首个运行中的其他方案。 */
  const ordered = sortedPresets(presets);
  const featured = ordered[0] ?? null;
  const summary = featured ? summarizePresetRun(featured, states) : null;
  const otherRunning =
    ordered
      .slice(1)
      .map((preset) => ({ preset, summary: summarizePresetRun(preset, states) }))
      .find((item) => item.summary.running > 0) ?? null;

  if (!featured || !summary || summary.selected === 0) {
    if (otherRunning)
      return buildOtherRunningSubmenu(featured, summary, otherRunning, rootConfigured);
    return topAction(
      rootConfigured ? '多开 · 前往勾选窗口' : '多开 · 前往配置目录',
      openConfigIntent,
    );
  }

  /** 首选方案对应的启动与关闭结构化意图。 */
  const startIntent: PetPresetMenuIntent = { kind: 'start', presetId: featured.id };
  const closeIntent: PetPresetMenuIntent = { kind: 'close', presetId: featured.id };

  if (!rootConfigured) {
    if (summary.running > 0 || summary.unknown > 0) {
      /** label 与 closeText 随已知运行态自动切换，防止无目录时锁死关闭入口。 */
      const label =
        summary.running > 0
          ? `多开 · ${featured.name} (${summary.running}/${summary.selected})`
          : `多开 · ${featured.name} (状态未知)`;
      const closeText =
        summary.running > 0 ? `一键关闭运行中 (${summary.running}个)` : '尝试关闭运行中';
      return splitSubmenu(
        label,
        [subAction('preset-open-dir', '前往配置目录', openConfigIntent)],
        subAction('preset-close-running', closeText, closeIntent, true),
      );
    }
    if (otherRunning) return buildOtherRunningSubmenu(featured, summary, otherRunning, false);
    return topAction('多开 · 前往配置目录', openConfigIntent);
  }

  if (summary.unknown > 0) {
    /** 存在状态未知窗口时给出保守补启与尝试关闭子菜单。 */
    const label =
      summary.running === 0 && summary.startable === 0
        ? `多开 · ${featured.name} (状态未知)`
        : `多开 · ${featured.name} (${summary.running}/${summary.selected} · ${summary.unknown}未知)`;
    const closeText =
      summary.running > 0 ? `尝试关闭运行中 (${summary.running}个)` : '尝试关闭运行中';
    return splitSubmenu(
      label,
      [subAction('preset-try-start', '尝试补启未运行', startIntent)],
      subAction('preset-try-close', closeText, closeIntent, true),
    );
  }

  if (summary.status === 'running') {
    return splitSubmenu(
      `多开 · ${featured.name} (${summary.running}/${summary.selected})`,
      [subAction('preset-open-manage', '管理多开方案', openConfigIntent)],
      subAction(
        'preset-close-featured',
        `一键关闭「${featured.name}」(${summary.running}个)`,
        closeIntent,
        true,
      ),
    );
  }

  if (summary.status === 'partial') {
    /** missing 为首选方案尚未运行的勾选窗口数。 */
    const missing = summary.selected - summary.running;
    return splitSubmenu(
      `多开 · ${featured.name} (${summary.running}/${summary.selected})`,
      [subAction('preset-resume-missing', `补启遗漏窗口 (${missing}个)`, startIntent)],
      subAction('preset-close-partial', `一键关闭运行中 (${summary.running}个)`, closeIntent, true),
    );
  }

  if (otherRunning) return buildOtherRunningSubmenu(featured, summary, otherRunning, true);
  return topAction(`一键启动多开 · ${featured.name}`, startIntent);
}

/** 按全部多开方案的实时运行态计算第一层级「前置多开窗口」菜单项。
 * @param input 方案列表、实时窗口状态与忙碌标志快照。
 * @returns 顶层直触前置动作、禁用提示或运行中多方案子菜单。
 */
export function buildPetFrontMenuEntry(input: PetPresetUnifiedInput): PetPresetMenuEntry {
  const { presets, states, loading, isLaunchBusy, pendingAction } = input;
  if (pendingAction === 'front') return topAction('正在前置窗口…', { kind: 'none' }, true);
  if (pendingAction === 'close' || isLaunchBusy || pendingAction === 'start')
    return topAction('前置窗口 · 忙碌中', { kind: 'none' }, true);
  if (loading) return topAction('前置窗口 · 检测中', { kind: 'none' }, true);

  /** runningPresets 收集所有已有游戏窗口运行中的多开方案。 */
  const runningPresets = sortedPresets(presets)
    .map((preset) => ({ preset, summary: summarizePresetRun(preset, states) }))
    .filter((item) => item.summary.running > 0);

  if (runningPresets.length === 0) return topAction('前置窗口（未启动）', { kind: 'none' }, true);

  if (runningPresets.length === 1) {
    const only = runningPresets[0];
    return topAction(
      `前置「${only.preset.name}」(${only.summary.running}个)`,
      { kind: 'front', presetId: only.preset.id },
      false,
    );
  }

  const totalRunning = runningPresets.reduce((sum, item) => sum + item.summary.running, 0);
  return {
    kind: 'submenu',
    label: `前置窗口 (${totalRunning}个)`,
    submenuLabel: '选择要前置的多开方案',
    items: runningPresets.map(({ preset, summary }) =>
      subAction(`preset-front-${preset.id}`, `前置「${preset.name}」(${summary.running}个)`, {
        kind: 'front',
        presetId: preset.id,
      }),
    ),
  };
}
