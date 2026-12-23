/** @file 管理桌宠多开操作的本地瞬态防连点锁，并联动主窗反馈气泡自动释放。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { runPetPresetAction, type PetPresetAction } from '../services/pet-menu-actions';
import { usePetPresetFeedback } from './usePetPresetMenu';

/** 瞬态防连点兜底释放时长（毫秒），避免主窗未响应时永久锁死入口。 */
const PENDING_TIMEOUT_MS = 12000;

/**
 * 封装桌宠侧多开启停动作派发、本地瞬态互斥锁以及主窗气泡/错误反馈联动。
 * @param onInfo 展示桌宠常规气泡的回调。
 * @param onError 展示桌宠错误条的回调。
 * @returns 当前瞬态锁动作与触发派发函数。
 */
export function usePetPresetActionGuard(
  onInfo: (message: string) => void,
  onError: (message: string) => void,
) {
  const [pendingAction, setPendingAction] = useState<'' | PetPresetAction>('');
  const pendingRef = useRef<'' | PetPresetAction>('');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  /** 立即释放瞬态防连点锁并清理兜底定时器。@returns 无返回值。 */
  const release = useCallback((): void => {
    clearTimeout(timer.current);
    pendingRef.current = '';
    setPendingAction('');
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  usePetPresetFeedback(
    (text) => {
      if (!text.startsWith('正在')) release();
      onInfo(text);
    },
    (reason) => {
      if (reason) release();
      onError(reason);
    },
  );

  /** 静默委托主窗口执行多开方案启停，开启本地瞬态锁防连点。@param action 动作。@param presetId 方案标识。@returns 任务。 */
  const trigger = useCallback(
    async (action: PetPresetAction, presetId: string): Promise<void> => {
      if (pendingRef.current) return;
      onError('');
      pendingRef.current = action;
      setPendingAction(action);
      clearTimeout(timer.current);
      timer.current = setTimeout(release, PENDING_TIMEOUT_MS);
      try {
        await runPetPresetAction(action, presetId);
      } catch (reason) {
        release();
        onError(`多开操作失败：${String(reason)}`);
      }
    },
    [onError, release],
  );

  return { pendingAction, trigger };
}
