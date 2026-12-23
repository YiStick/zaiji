/** @file 维护运行实例的启动归属方案与权威窗口标题仲裁，防止跨方案轮询互相覆盖标题。 */
import { invoke } from '@tauri-apps/api/core';
import type { MultiAccount } from '../model/multi-account-types';
import { windowTitle } from '../model/window-title';
import type { WindowProfile } from '../model/window-types';
import { readPresetsStore } from './preset-store';

/** 单个运行实例的启动归属记录。 */
export interface LaunchedWindowOwner {
  /** 启动该实例时所属的多开方案标识；未传入时按 profile 快照兜底。 */
  readonly presetId?: string;
  /** 启动瞬间捕获的窗口配置快照，确保方案未落盘或已删除时仍保留原名。 */
  readonly profile: WindowProfile;
  /** 该窗口在启动方案中的序号（用于默认自动命名）。 */
  readonly index: number;
  /** 本轮已核实的进程编号，用于识别旧进程退出后的新代次。 */
  readonly pid?: number | null;
}

/** 窗口标识到其启动归属方案的内存登记表，跨页面（工作台/多开页/桌崽）共享。 */
const launchedOwners = new Map<string, LaunchedWindowOwner>();

/** 登记某窗口由指定方案与配置启动，锁定其权威标题来源。
 * @param owner 启动归属方案、窗口快照、序号与可选 PID。
 * @returns 无返回值。
 */
export function registerLaunchedWindowOwner(owner: LaunchedWindowOwner): void {
  launchedOwners.set(owner.profile.id, owner);
}

/** 查询指定窗口的当前启动归属记录。
 * @param profileId 窗口稳定标识。
 * @returns 已登记的归属信息或未定义。
 */
export function getLaunchedWindowOwner(profileId: string): LaunchedWindowOwner | undefined {
  return launchedOwners.get(profileId);
}

/** 窗口退出或被关闭后清理其启动归属记录。
 * @param profileId 窗口稳定标识。
 * @returns 无返回值。
 */
export function clearLaunchedWindowOwner(profileId: string): void {
  launchedOwners.delete(profileId);
}

/** 清空全部启动归属记录（仅用于单元测试隔离）。@returns 无返回值。 */
export function resetLaunchedWindowTitles(): void {
  launchedOwners.clear();
}

/** 根据启动归属方案解析运行实例的权威窗口配置与序号；未登记或进程已换代时回退调用方配置。
 * @param fallbackProfile 调用方当前持有的窗口配置。
 * @param fallbackIndex 调用方方案中的窗口序号。
 * @param pid 实时探测到的进程编号，用于检测非本路径启动的新代次。
 * @returns 权威窗口配置与序号。
 */
export function resolveAuthoritativeProfile(
  fallbackProfile: WindowProfile,
  fallbackIndex: number,
  pid?: number | null,
): { readonly profile: WindowProfile; readonly index: number } {
  const owner = launchedOwners.get(fallbackProfile.id);
  if (!owner) return { profile: fallbackProfile, index: fallbackIndex };
  if (owner.pid != null && pid != null && owner.pid !== pid) {
    launchedOwners.delete(fallbackProfile.id);
    return { profile: fallbackProfile, index: fallbackIndex };
  }
  if (owner.presetId) {
    const preset = readPresetsStore().presets.find((item) => item.id === owner.presetId);
    if (preset) {
      const liveIndex = preset.profiles.findIndex((item) => item.id === fallbackProfile.id);
      if (liveIndex >= 0) {
        return { profile: preset.profiles[liveIndex], index: liveIndex };
      }
    }
  }
  return { profile: owner.profile, index: owner.index };
}

/** 统一仲裁运行实例应显示的原生窗口标题：归属方案优先，绝不被后台其他活动方案覆盖。
 * @param fallbackProfile 调用方轮询持有的窗口配置。
 * @param fallbackIndex 调用方方案中的窗口序号。
 * @param accounts 已加载的共享账号档案。
 * @param pid 实时探测到的进程编号。
 * @returns 应写入原生窗口的权威标题。
 */
export function resolveRunningWindowTitle(
  fallbackProfile: WindowProfile,
  fallbackIndex: number,
  accounts: readonly MultiAccount[],
  pid?: number | null,
): string {
  const { profile, index } = resolveAuthoritativeProfile(fallbackProfile, fallbackIndex, pid);
  return windowTitle(profile, index, [...accounts]);
}

/** 启动期窗口刚出现时立即登记归属并写入原生窗口标题；失败静默忽略，不阻断启动流程。
 * @param profile 本次启动的窗口配置。
 * @param index 本次启动方案中的序号。
 * @param accounts 已加载的共享账号档案。
 * @param presetId 本次启动所属多开方案标识。
 * @param pid 新建进程编号。
 * @returns 写入原生标题的结果任务。
 */
export async function applyLaunchedWindowTitle(
  profile: WindowProfile,
  index: number,
  accounts: readonly MultiAccount[],
  presetId?: string,
  pid?: number | null,
): Promise<void> {
  registerLaunchedWindowOwner({ presetId, profile, index, pid });
  const title = windowTitle(profile, index, [...accounts]);
  try {
    await invoke<unknown>('set_instance_title', { id: profile.id, title });
  } catch {
    /* 窗口句柄尚未稳定或测试桩未处理时交由后续轮询按同归属方案补写。 */
  }
}
