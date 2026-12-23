/** @file 使用桌面原生命令读取网易官网，主窗口运行期间按北京时间检查。 */
import { invoke } from '@tauri-apps/api/core';
import type { OfficialNotice } from '../model/official-notice';
import { createOfficialNoticeStore } from './official-notice-store';

/** 公开公告的版本化缓存键；后台每分钟计算是否到点，实际请求由周次控制。 */
const CACHE_KEY = 'zaiji.workbench.official-notices.v1';
const TICK_MS = 60_000;

/** 获取一篇最新官方维护公告。@returns 原生命令和解析均成功时的完整公告。 */
async function loadOfficialNotice(): Promise<OfficialNotice> {
  /** 仅实际检查时加载解析器，与获取公告目录并行。 */
  const [indexHtml, { latestOfficialNotice, parseOfficialNotice }] = await Promise.all([
    invoke<unknown>('fetch_workbench_notice', { articlePath: null }),
    import('../model/official-notice-parser'),
  ]);
  /** entry 只接受目录中校验通过的正式服公告地址。 */
  const entry = typeof indexHtml === 'string' ? latestOfficialNotice(indexHtml) : null;
  if (!entry) throw new Error('官网目录未找到正式服维护公告');
  /** articlePath 只传相对路径，由原生命令再次校验。 */
  const articlePath = new URL(entry.url).pathname;
  const articleHtml = await invoke<unknown>('fetch_workbench_notice', { articlePath });
  /** notice 用目录和详情交叉校验，格式不一致时不替换已有缓存。 */
  const notice = typeof articleHtml === 'string' ? parseOfficialNotice(articleHtml, entry) : null;
  if (!notice) throw new Error('官网公告正文格式不完整');
  return notice;
}

/** 公告是所有角色共享的公开资料，不依赖账号档案。 */
export const officialNoticeStore = createOfficialNoticeStore(loadOfficialNotice, CACHE_KEY);

/** 检查当前环境。@returns 主窗口已接入原生桥时可访问官网。 */
export function canFetchOfficialNotices(): boolean {
  return Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__');
}

/** 开始检查公告。@returns 主窗口卸载时的清理函数；普通浏览器不会调用桌面命令。 */
export function startOfficialNoticeSync(): (() => void) | undefined {
  if (!canFetchOfficialNotices()) return undefined;
  /** timer 对齐北京时间的整分钟，应用恢复显示后重新计算下一次检查。 */
  let timer: number | undefined;
  /** 定时、显示恢复和网络恢复使用同一调度，避免多处重复请求。 */
  function check(): void {
    window.clearTimeout(timer);
    void officialNoticeStore.refresh();
    timer = window.setTimeout(check, TICK_MS - (Date.now() % TICK_MS));
  }
  check();
  window.addEventListener('focus', check);
  window.addEventListener('online', check);
  document.addEventListener('visibilitychange', check);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener('focus', check);
    window.removeEventListener('online', check);
    document.removeEventListener('visibilitychange', check);
  };
}
