/** @file 应用增量更新全局状态真源：负责启动静默自动检查（抗 StrictMode 重复）、手动检查与更新进度管理。 */
import { useSyncExternalStore } from 'react';
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
import {
  defaultAppUpdateConfig,
  type AppUpdateApplyResult,
  type AppUpdateCheckResult,
  type AppUpdateConfig,
  type AppUpdateProgress,
} from '../model/update-types';
import {
  fetchAppVersion,
  invokeCancelAppUpdate,
  invokeCheckAppUpdate,
  invokeDownloadAndApplyUpdate,
  invokeRelaunchAfterUpdate,
  isDesktopUpdaterAvailable,
  readAppUpdateConfig,
  saveAppUpdateConfig,
} from '../services/update-bridge';

/** 当前客户端版本号读取四态。 */
export type AppVersionStatus = 'loading' | 'ready' | 'unavailable' | 'failed';

/** 应用更新全局视图状态。 */
export interface AppUpdateStoreState {
  readonly currentVersion: string | null;
  readonly versionStatus: AppVersionStatus;
  readonly config: AppUpdateConfig;
  readonly checking: boolean;
  readonly updating: boolean;
  readonly lastCheckedAt: string | null;
  readonly checkResult: AppUpdateCheckResult | null;
  readonly progress: AppUpdateProgress | null;
  readonly applyResult: AppUpdateApplyResult | null;
  readonly error: string;
}

const STARTUP_CHECK_DELAY_MS = 2500;
const listeners = new Set<() => void>();
let startupCheckExecuted = false;

let state: AppUpdateStoreState = {
  currentVersion: null,
  versionStatus: 'loading',
  config: defaultAppUpdateConfig(),
  checking: false,
  updating: false,
  lastCheckedAt: null,
  checkResult: null,
  progress: null,
  applyResult: null,
  error: '',
};

function setState(patch: Partial<AppUpdateStoreState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 读取当前更新状态快照。 */
export function getAppUpdateSnapshot(): AppUpdateStoreState {
  return state;
}

/** 订阅应用更新全局状态。 */
export function useAppUpdateStore(): AppUpdateStoreState {
  return useSyncExternalStore(subscribe, getAppUpdateSnapshot, getAppUpdateSnapshot);
}

/** 从原生设置同步配置与当前版本号（幂等，诚实区分加载中、就绪、Web 预览未启用与读取失败四态）。 */
export async function hydrateAppUpdateState(): Promise<void> {
  const config = readAppUpdateConfig();
  if (!isDesktopUpdaterAvailable()) {
    setState({ config, currentVersion: null, versionStatus: 'unavailable' });
    return;
  }
  setState({ config });
  try {
    const version = await fetchAppVersion();
    if (version && version.trim()) {
      setState({ currentVersion: version.trim(), versionStatus: 'ready' });
    } else {
      setState({ versionStatus: 'failed' });
    }
  } catch {
    setState({ versionStatus: 'failed' });
  }
}

/**
 * 触发一次更新检查；`source === 'startup'` 时静默记录失败日志，不向界面弹出干扰报错。
 * @param source 检查来源：`startup`（启动静默）或 `manual`（帮助页手动点击）。
 * @returns 检查结果或失败时返回 `null`。
 */
export async function checkForAppUpdate(
  source: 'startup' | 'manual',
): Promise<AppUpdateCheckResult | null> {
  if (state.checking || state.updating) return state.checkResult;
  const config = readAppUpdateConfig();
  setState({ config, checking: true, error: '' });
  try {
    const result = await invokeCheckAppUpdate(config.mirrorPrefix);
    setState({
      currentVersion: result.currentVersion,
      versionStatus: isDesktopUpdaterAvailable() ? 'ready' : 'unavailable',
      checking: false,
      lastCheckedAt: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      checkResult: result,
      error: '',
    });
    return result;
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : String(reason);
    getClientCategoryLogger('ui').warn('检查应用更新失败', {
      context: { source, reason: message },
    });
    setState({
      checking: false,
      error: source === 'manual' ? message : '',
    });
    return null;
  }
}

/**
 * 在应用外壳挂载后注册一次性启动静默检查（延迟执行以避开冷启动首屏，兼容 React StrictMode 双挂载）。
 * @returns 卸载清理函数。
 */
export function startStartupUpdateCheck(): () => void {
  void hydrateAppUpdateState();
  if (startupCheckExecuted || !isDesktopUpdaterAvailable()) return () => {};
  const config = readAppUpdateConfig();
  if (!config.autoCheckOnStartup) return () => {};

  const timer = window.setTimeout(() => {
    if (startupCheckExecuted) return;
    startupCheckExecuted = true;
    void checkForAppUpdate('startup');
  }, STARTUP_CHECK_DELAY_MS);
  return () => window.clearTimeout(timer);
}

/** 保存用户的自动检查开关或镜像加速前缀。 */
export async function updateAppUpdaterConfig(next: AppUpdateConfig): Promise<boolean> {
  setState({ error: '' });
  try {
    const saved = await saveAppUpdateConfig(next);
    setState({ config: saved });
    return true;
  } catch (reason) {
    setState({ error: reason instanceof Error ? reason.message : String(reason) });
    return false;
  }
}

/** 开始下载并应用更新（默认增量优先，支持显式强制完整覆盖安装包）。 */
export async function startAppUpdateInstall(preferFull = false): Promise<boolean> {
  if (state.checking || state.updating) return false;
  setState({ updating: true, error: '', progress: null, applyResult: null });
  try {
    const applied = await invokeDownloadAndApplyUpdate(
      state.config.mirrorPrefix,
      preferFull,
      (progress) => setState({ progress }),
    );
    setState({ updating: false, applyResult: applied });
    return true;
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : String(reason);
    getClientCategoryLogger('ui').warn('下载或应用更新失败', { context: { reason: message } });
    setState({ updating: false, error: message });
    return false;
  }
}

/** 取消进行中的更新下载（捕获底层异常写入错误态，禁止未处理拒绝外泄）。 */
export async function cancelAppUpdateInstall(): Promise<void> {
  try {
    await invokeCancelAppUpdate();
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : String(reason);
    getClientCategoryLogger('ui').warn('取消应用更新失败', { context: { reason: message } });
    setState({ error: message });
  }
}

/** 增量更新落盘完成后一键重启新版客户端。 */
export async function confirmRelaunchAfterUpdate(): Promise<void> {
  try {
    await invokeRelaunchAfterUpdate();
  } catch (reason) {
    setState({ error: reason instanceof Error ? reason.message : String(reason) });
  }
}

/** 仅用于单元测试重置模块单例状态。 */
export function resetAppUpdateStoreForTest(): void {
  startupCheckExecuted = false;
  state = {
    currentVersion: null,
    versionStatus: 'loading',
    config: defaultAppUpdateConfig(),
    checking: false,
    updating: false,
    lastCheckedAt: null,
    checkResult: null,
    progress: null,
    applyResult: null,
    error: '',
  };
  for (const listener of listeners) listener();
}
