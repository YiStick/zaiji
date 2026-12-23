/** @file 管理本客户端的账号档案、角色核对及进程占用，不接收登录凭据。 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLaunchWorkload } from '../../../shared/hooks/useLaunchWorkload';
import { validateMultiAccounts } from '../model/account-validation';
import { reuseSnapshot } from '../model/snapshot-equality';
import type { MultiAccount } from '../model/multi-account-types';
import { startVisibilityPoller } from '../services/visibility-poller';

/** 维护档案列表和串行的修改操作。
 * @returns 账号列表、错误反馈及管理和角色读取函数。
 * @param enabled 是否在此处监听；父层已提供共享控制器时关闭重复轮询。
 */
export function useMultiAccounts(enabled = true) {
  /** 启动预算暂停普通轮询，代次隔离暂停前的迟到响应。 */
  const launching = useLaunchWorkload();
  const requestGeneration = useRef(0);
  /** 账号列表、请求状态与用户可见反馈。 */
  const [accounts, setAccounts] = useState<MultiAccount[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  /** 防止请求重入或页面卸载后提交结果。 */
  const pending = useRef(false);
  const mounted = useRef(false);
  /** 组件生命周期独立于轮询暂停；用户操作收尾仍能撤下忙碌状态。 */
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  /** 读取真实档案占用，后台查询失败时保留已有列表。
   * @returns 更新完成的异步任务。
   */
  const refresh = useCallback(async (): Promise<void> => {
    const generation = ++requestGeneration.current;
    /** 逐项校验身份、窗口和绑定状态，无效结果不会覆盖已有档案。 */
    const result = validateMultiAccounts(await invoke<unknown>('list_multi_accounts'));
    if (mounted.current && generation === requestGeneration.current) {
      setAccounts((previous) => reuseSnapshot(previous, result));
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    if (!enabled || launching) return;
    /** active只限定本次轮询与监听，不能用组件挂载标记接受旧代次结果。 */
    let active = true;
    /** 每次轮询前检查是否有用户操作，避免修改期间交错更新。
     * @returns 无返回值。
     */
    const poll = (): void => {
      if (!pending.current)
        void refresh().catch((reason) => {
          if (active) setError(String(reason));
        });
    };
    /** 原生绑定状态变化时立即刷新，一分钟提醒不受轮询间隔拖延。 */
    let unlisten: (() => void) | undefined;
    if (Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__')) {
      void listen('multi-account-binding-changed', poll)
        .then((stop) => {
          if (active) unlisten = stop;
          else stop();
        })
        .catch(() => undefined);
    }
    /** 定时器在页面隐藏或离开时停止，恢复可见时立即补查。 */
    const stopPoller = startVisibilityPoller(poll, 3000);
    return () => {
      active = false;
      requestGeneration.current += 1;
      unlisten?.();
      stopPoller();
    };
  }, [refresh, enabled, launching]);
  /** 执行档案命令，失败时保留原来的配置。
   * @param command 后端命令名称。
   * @param args 已由表单收集的命令参数。
   * @param success 操作完成后的反馈。
   * @returns 本次操作是否完成。
   */
  async function execute(
    command: string,
    args: Record<string, unknown>,
    success: string,
  ): Promise<boolean> {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await invoke(command, args);
      await refresh();
      if (mounted.current) setMessage(success);
      return true;
    } catch (reason) {
      if (mounted.current) setError(String(reason));
      return false;
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  /** 新增或重命名账号备注，首次登录仍在游戏内进行。
   * @param label 玩家填写的账号备注。
   * @param id 已有档案标识；缺失时新建。
   * @returns 是否保存完成。
   */
  function save(label: string, id: string = crypto.randomUUID()): Promise<boolean> {
    return execute('save_multi_account', { id, label }, '账号档案已保存，请在窗口卡片中选择绑定。');
  }
  /** 移除档案记录，后端保留登录缓存目录。
   * @param id 目标档案。
   * @returns 是否完成。
   */
  function remove(id: string): Promise<boolean> {
    return execute('remove_multi_account', { id }, '账号档案记录已移除，游戏登录目录仍保留。');
  }
  /** 主动读取当前角色并核对已有身份。
   * @param id 当前窗口标识。
   * @param accountId 绑定的档案标识。
   * @returns 是否核对成功。
   */
  function identify(id: string, accountId: string): Promise<boolean> {
    return execute(
      'identify_multi_account',
      { id, accountId },
      '当前角色已读取并核对，档案已保存。',
    );
  }
  return { accounts, loaded, busy, error, message, save, remove, identify, refresh };
}
