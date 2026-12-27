/** @file 单独启动扫码绑定窗口，并在用户进入庭院后核对身份、保存绑定且无损保留游戏窗口。 */
import { invoke } from '@tauri-apps/api/core';
import { useRef, useState } from 'react';
import { roleIdentityLabel } from '../../../shared/identity/role-identity';
import type { AccountRole, MultiAccount } from '../model/multi-account-types';

/** 专用窗口启动结果，不表示已经登录。 */
interface BindingStarted {
  /** 所属账号、临时窗口及游戏进程编号。 */
  account_id: string;
  window_id: string;
  pid: number;
}

/** 执行用户发起的扫码绑定，不操作游戏内的登录界面。
 * @param root 玩家选择的游戏安装目录。
 * @param highDpi 本次新窗口的 DPI 偏好。
 * @param refresh 完成操作后刷新档案列表。
 * @returns 绑定窗口操作与用户可见反馈。
 */
export function useAccountBinding(root: string, highDpi: boolean, refresh: () => Promise<void>) {
  /** busy 与 pending 防止重复提交；消息只描述实际完成的阶段。 */
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const pending = useRef(false);
  /** 打开独立绑定窗口；档案恢复时保留原有登录缓存。
   * @param label 可选账号备注。
   * @param expected 已读取的预期角色；缺失时扫码后自动识别。
   * @param existing 需要继续绑定的已有档案。
   * @returns 是否已打开窗口。
   */
  async function start(
    label: string,
    expected: AccountRole | null,
    existing?: MultiAccount,
  ): Promise<boolean> {
    if (pending.current) return false;
    if (!root.trim()) {
      setError('请先选择游戏安装目录。');
      return false;
    }
    pending.current = true;
    setBusy(true);
    setError('');
    setMessage('正在打开独立绑定窗口…');
    try {
      /** 专用窗口与常规多开配置各自使用独立标识。 */
      await invoke<BindingStarted>('begin_multi_account_binding', {
        input: {
          root: root.trim(),
          high_dpi: highDpi,
          account_id: existing?.id ?? crypto.randomUUID(),
          window_id: crypto.randomUUID(),
          label:
            existing?.label ??
            (label.trim() || (expected ? roleIdentityLabel(expected) : '新账号')),
          expected_role: expected,
          auto_label: !existing && !label.trim(),
        },
      });
      await refresh();
      setMessage(
        '独立绑定窗口正在打开。扫码并进入庭院后，程序会自动识别账号并保存绑定，游戏窗口将无损保留继续运行。',
      );
      return true;
    } catch (reason) {
      setError(String(reason));
      setMessage('');
      await refresh().catch(() => undefined);
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { busy, error, message, start };
}
