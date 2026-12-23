/** @file 读写托管窗口的原生固定尺寸偏好，并展示部分窗口应用失败的反馈。 */
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { Button } from '@zaiji/ui';
import { settingHelpCopy } from '../model/setting-help-copy';
import { SettingOptionLabel } from './SettingOptionLabel';

/** 原生已保存的偏好及对运行窗口的应用反馈。 */
interface SizeLockStatus {
  /** 是否禁用系统提供的手动缩放入口。 */
  readonly locked: boolean;
  /** 有窗口暂未应用时返回错误；保留已保存的开关值。 */
  readonly error: string | null;
}

/** 读取或提交锁定设置。@param locked 为空表示读取；否则提交该状态。@returns 验证后的原生结果。 */
async function requestSizeLock(locked: boolean | null): Promise<SizeLockStatus> {
  /** result 是不受信任的命令回执，校验后使用。 */
  const result = await invoke<unknown>('configure_window_size_lock', { locked });
  if (
    typeof result !== 'object' ||
    result === null ||
    !('locked' in result) ||
    typeof result.locked !== 'boolean' ||
    !('error' in result) ||
    (result.error !== null && typeof result.error !== 'string')
  )
    throw new Error('固定窗口尺寸设置未能读取。');
  return { locked: result.locked, error: result.error };
}

/** 显示固定尺寸设置。@returns 只在原生确认后改变已保存开关的设置项。 */
export function WindowSizeLock() {
  /** locked 为空表示还没有有效的偏好，error 区分读取、保存和应用反馈。 */
  const [locked, setLocked] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  /** pending 在一次操作期间禁止重复提交。 */
  const [pending, setPending] = useState(false);
  /** available 普通网页没有原生桥，工作台联调入口可以使用模拟设置。 */
  const available = Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__');
  useEffect(() => {
    if (!available) return;
    /** mounted 避免初次读取完成时更新已卸载的设置页。 */
    let mounted = true;
    void requestSizeLock(null)
      .then((result) => {
        if (mounted) setLocked(result.locked);
      })
      .catch((reason: unknown) => {
        if (mounted) setError(String(reason));
      });
    return () => {
      mounted = false;
    };
  }, [available]);

  /** 更新设置或重试应用。@param next 保存目标，或为空时重新读取。@returns 操作任务。 */
  async function apply(next: boolean | null): Promise<void> {
    setPending(true);
    setError('');
    try {
      /** result 已保存用户偏好，部分窗口应用失败的说明仍应呈现。 */
      const result = await requestSizeLock(next);
      setLocked(result.locked);
      setError(result.error ?? '');
    } catch (reason) {
      setError(String(reason));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <SettingOptionLabel
        text="固定窗口尺寸"
        checked={locked === true}
        disabled={locked === null || pending}
        onChange={(checked) => void apply(checked)}
        help={settingHelpCopy.windowSizeLock}
      />
      <p className="multi-size-lock-feedback">
        {available
          ? '开启后，拖动窗口边缘时尺寸保持固定。宽高可在每个窗口的「窗口设置」中调整。'
          : '打开崽记桌面端可设置固定窗口尺寸。'}
      </p>
      {error && (
        <div className="multi-size-lock-feedback multi-actions">
          <span role="alert">{error}</span>
          <Button
            variant="secondary"
            size="sm"
            disabled={pending}
            onClick={() => void apply(locked)}
          >
            重试
          </Button>
        </div>
      )}
    </>
  );
}
