/** @file 工作台多开方案控制器 Hook，整合订阅方案列表、排序与原地启动运行状态。 */
import { useMemo } from 'react';
import {
  sortedPresets,
  useMultiPresets,
  usePresetRuntime,
  usePureMode,
} from '../../multi-launch/presets';

/** 与多开公共入口对齐的账号列表只读类型，避免跨功能引用内部类型路径。 */
export type WorkbenchMultiAccounts = NonNullable<Parameters<typeof usePresetRuntime>[1]>;

/** 空账号列表常量，保证未传账号时依赖引用稳定。 */
const EMPTY_ACCOUNTS: WorkbenchMultiAccounts = [];

/**
 * 为工作台提供排序后的多开方案、首选方案及原地一键启动控制器。
 * @param accounts 应用层共享的多开账号档案列表。
 * @returns 方案列表、首选方案、目录就绪状态与运行控制器。
 */
export function useWorkbenchPresets(accounts: WorkbenchMultiAccounts = EMPTY_ACCOUNTS) {
  /** presetsStore 与多开页实时同步；runtime 跨方案查询进程运行态与显示器。 */
  const { presets, root } = useMultiPresets();
  /** 订阅游戏纯享模式，保证切换无边框时工作台迷你预览即时重算。 */
  usePureMode();
  const runtime = usePresetRuntime(presets, accounts);
  /** ordered 按置顶优先、更新时间倒序排列，首项作为标题栏默认展示方案。 */
  const ordered = useMemo(() => sortedPresets(presets), [presets]);
  const featured = ordered[0] ?? null;
  const rootConfigured = Boolean(root.trim());
  return {
    accounts,
    ordered,
    featured,
    rootConfigured,
    runtime,
  };
}

/** 工作台多开方案控制器的返回契约。 */
export type WorkbenchPresetController = ReturnType<typeof useWorkbenchPresets>;
