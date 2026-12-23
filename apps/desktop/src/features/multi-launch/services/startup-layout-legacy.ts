/** @file 保留显式回退的前端两次IPC收尾，仅用于独立对照新原生排列。 */
import type { WindowProfile } from '../model/window-types';
import { rememberWindowFrames } from '../model/window-frames';
import { queryInstanceReadiness } from './instance-readiness';
import { loadWindowFrames, saveWindowFrames } from './window-frame-cache';

/** 旧路径按快照筛选并调用同一手动排列函数。
 * @param profiles 当前完整配置。
 * @param arrange 现有手动排列执行器，返回是否真实完成。
 * @returns 原排列结果；未找到窗口时保留明确错误。
 */
export async function completeStartupLayoutLegacy(
  profiles: WindowProfile[],
  arrange: (windows: WindowProfile[], planned: WindowProfile[]) => Promise<boolean>,
): Promise<boolean> {
  /** snapshots为本轮原生快照，ready按配置顺序筛选，measured仅用于装饰缓存。 */
  const snapshots = await queryInstanceReadiness(profiles.map((profile) => profile.id));
  const ready = profiles.filter((profile, index) => snapshots[index].ready);
  const measured = snapshots.flatMap((item) => (item.geometry ? [item.geometry] : []));
  saveWindowFrames(rememberWindowFrames(loadWindowFrames(), measured));
  if (!ready.length) throw new Error('启动后未找到可排列的游戏窗口。');
  /** ids复用一次查找表，保留所有已勾选占位并加入已运行的未勾选窗口。 */
  const ids = new Set(ready.map((profile) => profile.id));
  return arrange(
    ready,
    profiles.map((profile) => (ids.has(profile.id) ? { ...profile, selected: true } : profile)),
  );
}
