/** @file 管理桌崽位置设置的加载、实时变更订阅、锚点切换与恢复默认状态。 */
import { useCallback, useEffect, useState } from 'react';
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

/** 提供桌崽位置配置状态及受控读写操作，保证弹框与实时拖动位置保持同步。
 * @returns 位置配置、加载/保存态、错误提示及操作方法。
 */
export function usePetPositionConfig() {
  const [config, setConfig] = useState<PetPositionConfig>(defaultPetPositionConfig);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    void readPetPositionConfig()
      .then((loaded) => {
        if (!active) return;
        setConfig(loaded);
        setReady(true);
      })
      .catch((reason) => {
        if (!active) return;
        setError(`读取位置设置失败：${String(reason)}`);
        setReady(true);
      });
    void watchPetPositionConfig((next) => {
      if (active) setConfig(next);
    })
      .then((unlisten) => {
        if (active) stop = unlisten;
        else unlisten();
      })
      .catch(() => undefined);
    return () => {
      active = false;
      stop?.();
    };
  }, []);

  /** 执行单次受控写入并统一处理加载锁与错误提示。@param task 异步写入任务。@returns 是否成功。 */
  const runUpdate = useCallback(
    async (task: () => Promise<PetPositionConfig>): Promise<boolean> => {
      setSaving(true);
      setError('');
      try {
        const next = await task();
        setConfig(next);
        return true;
      } catch (reason) {
        setError(`保存位置设置失败：${String(reason)}`);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [],
  );

  /** 切换 5 点快捷位置锚点，桌宠已开启时立即定位。@param anchor 目标锚点。@returns 是否成功。 */
  const selectAnchor = useCallback(
    (anchor: PetPositionAnchor): Promise<boolean> => runUpdate(() => savePetPositionAnchor(anchor)),
    [runUpdate],
  );

  /** 切换是否记忆上次关闭的位置。@param remember 是否开启记忆。@returns 是否成功。 */
  const setRememberLastPosition = useCallback(
    (remember: boolean): Promise<boolean> => runUpdate(() => savePetRememberPosition(remember)),
    [runUpdate],
  );

  /** 恢复默认（右下角 + 开启记忆上次关闭位置）。@returns 是否成功。 */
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
