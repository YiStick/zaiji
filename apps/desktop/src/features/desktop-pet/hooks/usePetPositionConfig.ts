/** @file 管理桌崽位置设置的加载、实时变更订阅、锚点切换与恢复默认状态（带修订号与重入锁防护）。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  defaultPetPositionConfig,
  type PetPositionAnchor,
  type PetPositionConfig,
} from '../model/pet-position-config';
import {
  readPetPositionConfig,
  resetPetPositionConfig,
  savePetPositionAnchor,
  savePetRememberPosition,
  watchPetPositionConfig,
} from '../services/pet-position-bridge';

/**
 * 提供桌崽位置配置状态及受控读写操作，先订阅跨窗事件再拉取初始快照并通过单调修订号拦截过期回包。
 * @returns 位置配置、加载/保存态、错误提示及操作方法。
 */
export function usePetPositionConfig() {
  const [config, setConfig] = useState<PetPositionConfig>(defaultPetPositionConfig);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const mountedRef = useRef(true);
  const updatingRef = useRef(false);
  const revisionRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    /** disposed 使用每轮 effect 闭包独立布尔值，防止 StrictMode 双挂载覆写共享 ref 导致泄漏监听。 */
    let disposed = false;
    let stop: (() => void) | undefined;
    void watchPetPositionConfig((next) => {
      if (disposed) return;
      revisionRef.current += 1;
      setConfig(next);
      setReady(true);
    })
      .then((unlisten) => {
        if (disposed) unlisten();
        else stop = unlisten;
      })
      .catch(() => undefined);

    const readRev = revisionRef.current;
    void readPetPositionConfig()
      .then((loaded) => {
        if (disposed) return;
        if (revisionRef.current === readRev) {
          setConfig(loaded);
        }
        setReady(true);
      })
      .catch((reason) => {
        if (disposed) return;
        if (revisionRef.current === readRev) {
          setError(`读取位置设置失败：${String(reason)}`);
        }
        setReady(true);
      });

    return () => {
      disposed = true;
      stop?.();
    };
  }, []);

  /** 执行单次受控写入并统一处理同步重入锁、修订号递增与卸载守卫。 */
  const runUpdate = useCallback(
    async (task: () => Promise<PetPositionConfig>): Promise<boolean> => {
      if (updatingRef.current) return false;
      updatingRef.current = true;
      const rev = ++revisionRef.current;
      if (mountedRef.current) {
        setSaving(true);
        setError('');
      }
      try {
        const next = await task();
        if (mountedRef.current && revisionRef.current === rev) {
          setConfig(next);
        }
        return true;
      } catch (reason) {
        if (mountedRef.current) {
          setError(`保存位置设置失败：${String(reason)}`);
        }
        return false;
      } finally {
        updatingRef.current = false;
        if (mountedRef.current) setSaving(false);
      }
    },
    [],
  );

  const selectAnchor = useCallback(
    (anchor: PetPositionAnchor): Promise<boolean> => runUpdate(() => savePetPositionAnchor(anchor)),
    [runUpdate],
  );

  const setRememberLastPosition = useCallback(
    (remember: boolean): Promise<boolean> => runUpdate(() => savePetRememberPosition(remember)),
    [runUpdate],
  );

  const reset = useCallback(
    (): Promise<boolean> => runUpdate(() => resetPetPositionConfig()),
    [runUpdate],
  );

  return {
    config,
    ready,
    saving,
    error,
    selectAnchor,
    setRememberLastPosition,
    reset,
  };
}
