/** @file 维护运行实例的启动归属方案与权威窗口标题单一仲裁源，防止跨页面轮询互相覆盖标题。 */
import { invoke } from '@tauri-apps/api/core';
import type { MultiAccount } from '../model/multi-account-types';
import type { MultiPreset } from '../model/preset-types';
import { windowTitle } from '../model/window-title';
import type { WindowProfile } from '../model/window-types';
import { readPresetsStore } from './preset-store';

/** 去重后的窗口轮询目标项。 */
export interface PolledPresetProfile {
  /** 窗口配置对象。 */
  readonly profile: WindowProfile;
  /** 窗口在其所属方案中的展示序号。 */
  readonly index: number;
}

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

/**
 * 登记某窗口由指定方案与配置启动，锁定其权威标题来源。
 * @param owner 启动归属方案、窗口快照、序号与可选 PID。
 */
export function registerLaunchedWindowOwner(owner: LaunchedWindowOwner): void {
  launchedOwners.set(owner.profile.id, owner);
}

/**
 * 查询指定窗口的当前启动归属记录。
 * @param profileId 窗口稳定标识。
 * @returns 已登记的归属信息或未定义。
 */
export function getLaunchedWindowOwner(profileId: string): LaunchedWindowOwner | undefined {
  return launchedOwners.get(profileId);
}

/**
 * 窗口退出或被关闭后清理其启动归属记录。
 * @param profileId 窗口稳定标识。
 */
export function clearLaunchedWindowOwner(profileId: string): void {
  launchedOwners.delete(profileId);
}

/** 清空全部启动归属记录（仅用于单元测试隔离）。 */
export function resetLaunchedWindowTitles(): void {
  launchedOwners.clear();
}

/**
 * 按当前激活方案优先去重汇总全部方案的窗口配置，确保跨页轮询与后台标题对恢复实例采用同一基线。
 * @param presets 全部多开方案列表。
 * @param activeId 当前激活方案标识，缺省从方案仓库读取。
 * @returns 按激活方案优先去重后的窗口与序号列表。
 */
export function collectAuthoritativePresetProfiles(
  presets: readonly MultiPreset[],
  activeId: string = readPresetsStore().activeId,
): PolledPresetProfile[] {
  const ordered = [...presets].sort((a, b) => (a.id === activeId ? -1 : b.id === activeId ? 1 : 0));
  const map = new Map<string, PolledPresetProfile>();
  for (const preset of ordered) {
    preset.profiles.forEach((profile, index) => {
      if (!map.has(profile.id)) map.set(profile.id, { profile, index });
    });
  }
  return [...map.values()];
}

/**
 * 根据启动归属方案解析运行实例的权威窗口配置与序号；未登记或进程已换代时回退调用方配置。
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

/**
 * 统一仲裁运行实例应显示的原生窗口标题：归属方案优先，绝不被后台其他活动方案覆盖。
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

/**
 * 供多开页与工作台轮询共用的单一窗口标题同步函数：仅在 `pid\0title` 变化时写入原生标题，已取消代次不回写缓存。
 * @param syncedTitles 调用方持有的已同步令牌表。
 * @param fallbackProfile 轮询窗口配置。
 * @param fallbackIndex 窗口序号。
 * @param accounts 共享账号档案。
 * @param pid 实时进程编号。
 * @param isCurrent 可选代次有效守卫，返回 false 时跳过发送与令牌缓存写入。
 */
export async function syncPolledWindowTitle(
  syncedTitles: Map<string, string>,
  fallbackProfile: WindowProfile,
  fallbackIndex: number,
  accounts: readonly MultiAccount[],
  pid: number | null,
  isCurrent?: () => boolean,
): Promise<void> {
  if (isCurrent && !isCurrent()) return;
  const title = resolveRunningWindowTitle(fallbackProfile, fallbackIndex, accounts, pid);
  const token = `${pid ?? ''}\0${title}`;
  if (syncedTitles.get(fallbackProfile.id) === token) return;
  const applied = await invoke<unknown>('set_instance_title', { id: fallbackProfile.id, title });
  if ((!isCurrent || isCurrent()) && applied !== false) {
    syncedTitles.set(fallbackProfile.id, token);
  }
}

/**
 * 启动期窗口刚出现时立即登记归属并写入原生窗口标题；失败静默忽略，不阻断启动流程。
 * @param profile 本次启动的窗口配置。
 * @param index 本次启动方案中的序号。
 * @param accounts 已加载的共享账号档案。
 * @param presetId 本次启动所属多开方案标识。
 * @param pid 新建进程编号。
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
