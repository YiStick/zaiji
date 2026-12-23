/** @file 管理桌宠开关、启动恢复、异步失败反馈及跨窗口同步。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { readPetEnabled, watchPetEnabled, writePetEnabled } from '../services/pet-bridge';

/** 提供桌宠设置与窗口的共享状态。@returns 开启状态和切换操作。 */
export function useDesktopPet() {
  /** enabled 为实际状态；ready 为初始化结果；busy 防止重复切换；error 显示失败原因。 */
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** changing 立即锁定异步操作，避免同一帧连点创建多个窗口。 */
  const changing = useRef(false);

  useEffect(() => {
    /** active 阻止卸载后更新；changed 标记较新事件，unsubscribe 移除跨窗口监听。 */
    let active = true;
    let changed = false;
    let unsubscribe: (() => void) | undefined;
    void watchPetEnabled((value) => {
      changed = true;
      if (active) {
        setEnabled(value);
        setError('');
      }
    })
      .then((stop) => {
        if (!active) {
          stop();
          return;
        }
        unsubscribe = stop;
        return readPetEnabled().then((value) => {
          if (active && !changed) setEnabled(value);
        });
      })
      .catch((reason) => {
        if (active && !changed) setError(`桌宠初始化失败：${String(reason)}`);
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  /**
   * 在操作完成后更新显示状态；失败时保留原开关并允许重试。
   * @param next 用户要求的开启状态。
   * @returns 操作完成后的任务。
   */
  const changeEnabled = useCallback(
    async (next: boolean): Promise<void> => {
      if (changing.current || !ready) return;
      changing.current = true;
      setBusy(true);
      setError('');
      try {
        setEnabled(await writePetEnabled(next));
      } catch (reason) {
        setError(`桌宠切换失败：${String(reason)}`);
      } finally {
        changing.current = false;
        setBusy(false);
      }
    },
    [ready],
  );

  return { enabled, ready, busy, error, changeEnabled };
}
